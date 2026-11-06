import contextlib
import importlib.metadata
import importlib.util
import io
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest import mock


ROOT = Path(__file__).resolve().parents[2]
CASES = (
    ('设备、消息、数据、脚本、声明、调度', '設備、消息、數據、腳本、聲明、調度'),
    ('记忆体、软体、资料中心', '記憶體、軟體、資料中心'),
)


def load_engine(relative, name):
    spec = importlib.util.spec_from_file_location(name, ROOT / relative)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class TranscriptionConversionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Run with the deployed lock's converter; recognition is stubbed, conversion is real.
        try:
            from opencc import OpenCC
        except ImportError:
            raise unittest.SkipTest('install lock-pinned OpenCC; CI installs 0.1.7 explicitly')
        cls.converter = OpenCC
        if importlib.metadata.version('opencc-python-reimplemented') != '0.1.7':
            raise RuntimeError('requires lock-pinned opencc-python-reimplemented==0.1.7')

    def test_faster_whisper_outputs_preserve_words(self):
        engine = load_engine('podcast/vendor/transcription/transcribe.py', 'conversion_vendor')

        class Model:
            def __init__(self, *args, **kwargs):
                pass

            def transcribe(self, *args, **kwargs):
                segments = [types.SimpleNamespace(start=i, end=i+1, text=source)
                            for i, (source, _) in enumerate(CASES)]
                return iter(segments), types.SimpleNamespace(
                    language='zh', language_probability=1.0, duration=2)

        with tempfile.TemporaryDirectory() as directory:
            args = engine.parse_args([str(Path(directory) / 'sample.wav')])
            with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                engine.transcribe(args, model_class=Model, opencc_class=self.converter)
            for output in engine.output_paths(args.audio):
                content = output.read_text(encoding='utf-8')
                for _, expected in CASES:
                    self.assertIn(expected, content)

    def test_mlx_outputs_preserve_words(self):
        recognizer = types.SimpleNamespace(transcribe=lambda *args, **kwargs: {
            'segments': [{'start': i, 'end': i+1, 'text': source}
                         for i, (source, _) in enumerate(CASES)]})
        with mock.patch.dict(sys.modules, {'mlx_whisper': recognizer}):
            engine = load_engine('podcast/tools/transcribe-mlx.py', 'conversion_mlx')
        with tempfile.TemporaryDirectory() as directory:
            audio = Path(directory) / 'sample.wav'
            audio.write_bytes(b'fixture audio; recognizer is stubbed')
            with mock.patch.object(sys, 'argv', ['transcribe-mlx.py', str(audio)]), \
                    mock.patch.dict('os.environ'), contextlib.redirect_stdout(io.StringIO()):
                engine.main()
            for suffix in ('.srt', '.txt'):
                content = Path(directory, f'sample.mlx-turbo{suffix}').read_text(encoding='utf-8')
                for _, expected in CASES:
                    self.assertIn(expected, content)
            manifest = json.loads(Path(directory, 'sample.mlx-turbo.json').read_text())
            self.assertEqual(manifest['segments'], len(CASES))


if __name__ == '__main__':
    unittest.main()
