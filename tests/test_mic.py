"""Deterministic tests for audio boundaries, PowerShell protocol and split diagnostics."""
import sys, io, base64, json, wave, subprocess, unittest
from pathlib import Path
from unittest.mock import patch
from contextlib import redirect_stdout
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import engine as e, voice_check as v


class Mic(unittest.TestCase):
    pcm = b'\x00\x04\x00\xfc' * 8000

    def test_synthesis_pcm(self):
        with patch('subprocess.run', return_value=subprocess.CompletedProcess([], 0, base64.b64encode(self.pcm) + b'\r\n', b'')) as runner:
            audio = v.synthesize(['coffee'])[0]
            self.assertIn('.SetOutputToAudioStream($mem,$info)', runner.call_args.args[0][-1])
            self.assertNotIn('.SetOutputToWaveStream($mem,$info)', runner.call_args.args[0][-1])
            with wave.open(io.BytesIO(audio)) as f:
                self.assertEqual(f.getparams()[:4], (1, 2, 16000, 16000))
                self.assertEqual(f.readframes(16000), self.pcm)

    def test_bad_synthesis(self):
        for out in [b'', b'%.', base64.b64encode(bytes(32000))]:
            with patch('subprocess.run', return_value=subprocess.CompletedProcess([], 0, out, b'')):
                with self.assertRaises(e.Problem):
                    v.synthesize(['coffee'])

    def test_windows_recognition(self):
        wav = e.pcm_wav(self.pcm)
        with patch('subprocess.run', return_value=subprocess.CompletedProcess([], 0, b'coffee', b'')) as runner:
            self.assertEqual(e.windows_listen(wav, 'en', ['coffee']), 'coffee')
            data = json.loads(runner.call_args.kwargs['input'])
            self.assertEqual(base64.b64decode(data['wave']), wav)
            self.assertEqual(data['bank'], ['coffee'])
            self.assertFalse(data['probe'])
            with self.assertRaises(e.Problem):
                e.windows_listen(wav, 'en', [], True)
            if sys.platform == 'win32':
                with patch.object(e, 'speech_status', return_value={'models': [], 'windows': []}):
                    self.assertEqual(e.listen(wav, 'en', 'auto', [])['text'], 'coffee')

    def test_engine_errors(self):
        for tag, expected in [(b'SF_MISSING', 'en-US'), (b'SF_GRAMMAR', '词库'), (b'SF_WAVE', '读取录音')]:
            with patch('subprocess.run', return_value=subprocess.CompletedProcess([], 2, b'', tag)):
                with self.assertRaisesRegex(e.Problem, expected):
                    e.windows_listen(e.pcm_wav(self.pcm), 'en', [])

    def test_short_or_silent(self):
        for buf, msg in [(self.pcm[:1400], '太短'), (bytes(32000), '音量过低')]:
            with self.assertRaisesRegex(e.Problem, msg):
                e.listen(e.pcm_wav(buf), 'en', 'auto', [])

    @unittest.skipUnless(sys.platform == 'win32', 'Windows self test')
    def test_checks_are_independent(self):
        log = io.StringIO()
        with redirect_stdout(log), patch.object(v, 'lock_network'), patch.object(v, 'speech_status', return_value={'models': []}), patch.object(v, 'windows_listen', side_effect=[e.Problem('en-US'), 'READY']), patch.object(v, 'synthesize', side_effect=e.Problem('合成不可用')):
            self.assertEqual(v.main(), 1)
        for s in ['英文识别器未通过', '中文识别器可启动', '合成不可用', '麦克风测试']:
            self.assertIn(s, log.getvalue())
if __name__ == '__main__':
    unittest.main(verbosity=2)
