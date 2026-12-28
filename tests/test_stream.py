"""Exercise the actual PowerShell control flow using a test double for the .NET recognizer."""
from pathlib import Path
import sys, json, base64, subprocess, unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from engine import ROOT, pcm_wav
SOURCE=(ROOT/'speech.ps1').read_text('utf-8')
FAKE=r'''
Add-Type -AssemblyName System.Speech
Add-Type -TypeDefinition @"
using System;
using System.IO;
public class Hit : EventArgs {
    public Hit Result {get {return this;}}
    public string Text;
    public double Confidence = 0.90;
    public Exception Error = null;
    public Hit(string text) { Text=text; }
}
public class Finite {
    public event EventHandler<Hit> SpeechRecognized;
    public event EventHandler<Hit> RecognizeCompleted;
    private int calls=0;
    public void SetInputToWaveStream(Stream stream) { if (stream.Length<44) throw new Exception(); }
    public Hit Recognize() {
        if (++calls>1) throw new InvalidOperationException("reader detached");
        return new Hit("card");
    }
    public void RecognizeAsync(object mode) {
        if (++calls>1) throw new InvalidOperationException("reader detached");
        SpeechRecognized(this,new Hit("I have"));
        SpeechRecognized(this,new Hit("a card"));
        RecognizeCompleted(this,new Hit(""));
    }
    public void Dispose() {}
}
"@
$rec=[Finite]::new()
$req=[Console]::In.ReadToEnd() | ConvertFrom-Json
'''
@unittest.skipUnless(sys.platform=='win32','Windows PowerShell test')
class Stream(unittest.TestCase):
    def run_script(self,seconds,word=False,probe=False,fail=False):
        script=SOURCE[:SOURCE.index('    Add-Type -AssemblyName')]+FAKE+SOURCE[SOURCE.index("    $stage='WAVE'"):]
        if fail: script=script.replace('$result=$rec.Recognize()',"""throw [InvalidOperationException]::new('private example')""")
        data={'wave':base64.b64encode(pcm_wav(bytes(32000*seconds))).decode(),'bank':['card'] if word else [],'probe':probe}
        return subprocess.run(['powershell.exe','-NonInteractive','-NoProfile','-Command',script],
            input=json.dumps(data).encode(),capture_output=True,timeout=24,creationflags=subprocess.CREATE_NO_WINDOW)
    def test_one_word(self):
        r=self.run_script(6,True)
        self.assertEqual(r.stdout,b'card',r.stderr)
    def test_short_test(self):
        r=self.run_script(3)
        self.assertEqual(r.stdout,b'card',r.stderr)
    def test_multiple(self):
        r=self.run_script(6)
        self.assertEqual(r.stdout,b'I have a card',r.stderr)
    def test_probe(self):
        r=self.run_script(1,probe=True)
        self.assertEqual(r.stdout,b'READY',r.stderr)
    def test_no_text_in_errors(self):
        r=self.run_script(1,fail=True)
        self.assertNotEqual(r.returncode,0)
        self.assertIn(b'SF_ONCE InvalidOperationException 0x',r.stderr)
        self.assertNotIn(b'private example',r.stderr)
if __name__=='__main__':unittest.main(verbosity=2)
