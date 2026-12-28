"""Offline test. No microphone, saved progress, network or model API."""
import base64, binascii, json, os, re, subprocess, sys
from pathlib import Path
from engine import ROOT, VERSION, listen, speech_status, lock_network, Problem, pcm_wav, windows_listen
from storage import unpack

# SetOutputToWaveStream accepts only one argument. Request raw 16-bit PCM
# with SetOutputToAudioStream and add the WAV header in Python.
SYNTH = r"""
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$stage='LOAD'
$t=$null
try {
    Add-Type -AssemblyName System.Speech
    $stage='VOICE'
    $t=[System.Speech.Synthesis.SpeechSynthesizer]::new()
    $voices=@($t.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like 'en-*' } | Sort-Object { $_.VoiceInfo.Culture.Name -ne 'en-US' })
    if ($voices.Count -eq 0) { [Console]::Error.Write('SF_NO_EN'); exit 2 }
    $t.SelectVoice($voices[0].VoiceInfo.Name)
    $info=[System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
    $stage='SYNTH'
    $lines=[Console]::In.ReadToEnd() | ConvertFrom-Json
    foreach ($line in $lines) {
        $mem=[IO.MemoryStream]::new()
        try {
            $t.SetOutputToAudioStream($mem,$info)
            $t.Speak([string]$line)
            $t.SetOutputToNull()
            [Console]::WriteLine([Convert]::ToBase64String($mem.ToArray()))
        } finally { $mem.Dispose() }
    }
} catch {
    [Console]::Error.Write('SF_'+$stage+' '+$_.Exception.GetBaseException().GetType().Name)
    exit 3
} finally { if ($t) { $t.Dispose() } }
"""

def synthesize(samples):
    exe=Path(os.environ.get('SystemRoot',r'C:\Windows'))/'System32/WindowsPowerShell/v1.0/powershell.exe'
    try:
        p=subprocess.run([str(exe),'-NonInteractive','-NoProfile','-Command',SYNTH],
                         input=json.dumps(samples).encode('ascii'),capture_output=True,timeout=90,
                         creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    except (OSError,subprocess.TimeoutExpired):
        raise Problem('无法按时启动或完成本机朗读。') from None
    if p.returncode:
        if b'SF_NO_EN' in p.stderr: raise Problem('没有可用的英语朗读声音。可在 Windows 语音设置中添加美国英语声音。')
        if b'SF_VOICE' in p.stderr: raise Problem('当前会话无法打开 Windows 桌面朗读声音。请在浏览器中单独试听。')
        if b'SF_SYNTH' in p.stderr: raise Problem('朗读组件未能生成测试音。')
        raise Problem('无法加载 Windows PowerShell 语音组件。')
    try:
        pcm=[base64.b64decode(line,validate=True) for line in p.stdout.splitlines() if line.strip()]
    except binascii.Error:
        raise Problem('测试音返回格式错误。') from None
    if len(pcm)!=len(samples) or any(len(b)<6400 or len(b)%2 or not any(b) for b in pcm):
        raise Problem('测试音缺失、静音或过短。')
    return [pcm_wav(b) for b in pcm]

def clean(x):
    return re.sub(r'[^a-z0-9 ]','',x.lower()).strip()

def main():
    lock_network()
    print(f'SpeakFlow {VERSION}  本地语音自检\n不打开麦克风、不读取个人进度、不调用模型 API。',flush=True)
    if os.name!='nt':
        print('此自检需要 Windows。')
        return 1
    st=speech_status()
    print('Whisper 文件',', '.join(st['models']) or '未安装（可选）')
    ready={}
    for lang,label in [('en','英文'),('zh','中文')]:
        try:
            windows_listen(pcm_wav(bytes(32000)),lang,[],probe=True)
            ready[lang]=True
            print('Windows '+label+'识别器可启动，已读入静音样本。',flush=True)
        except Problem as e:
            ready[lang]=False
            print('Windows '+label+'识别器未通过。',e,flush=True)
    data=unpack((ROOT/'courses'/'coffee.zip').read_bytes(),'course')['items']
    words=[v['en'] for v in data if v['kind']=='word'][:20]
    samples=words+[v['example'] for v in data[:10]]
    bank=[v['en'] for v in data if v['kind']!='pattern']
    engine=next(iter(st['models']),'windows')
    print('正在检查英文朗读…',flush=True)
    try:
        wavs=synthesize(samples)
        print('英文合成成功，生成',len(wavs),'段测试音。')
    except Problem as e:
        print('英文合成未通过。',e)
        wavs=[]
    success=0
    if not wavs or (engine=='windows' and not ready['en']):
        print('缺少可用的测试音或英文识别器，跳过词句匹配。')
    else:
        print('用',engine,'核对词句，可能需要约一分钟。',flush=True)
        hits=[0,0]
        for i,buf in enumerate(wavs):
            try:
                text=listen(buf,'en',engine,bank if i<len(words) else [])['text']
            except Problem as e:
                print(i+1,'未通过',str(e),flush=True)
                if not any(w in str(e) for w in ('未可靠','没有听清','录音太短')):break
                continue
            success+=1
            ok=clean(text)==clean(samples[i])
            hits[int(i>=len(words))]+=int(ok)
            print('✓' if ok else '×',samples[i],'→',text,flush=True)
        print('严格文字匹配统计 · 单词',hits[0],'/',len(words),'，例句',hits[1],'/',len(samples)-len(words))
        if not success: print('没有得到转写结果。可在麦克风测试中试用 Chrome 离线英文。')
    print('\n真人录音请双击「启动练习.cmd」，进入右上角设置 → 麦克风测试。')
    print('可以先录音回放，再单独测试转文字，无需 API Key。')
    return 0 if success else 1

if __name__=='__main__':
    sys.exit(main())
