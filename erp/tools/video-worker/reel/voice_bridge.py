"""V44 편집실에 깔린 목소리(맥 안에서만 도는 무료 모델)로 멘트를 읽어 문장마다 wav 로 저장한다.
편집실의 .venv 파이썬으로 실행: python voice_bridge.py <편집실 W_Automation 폴더>  < {"lines":[...],"out":"폴더"}
두 문장씩 이어서 세 번 읽고, 받아쓰기로 발음을 확인해 가장 잘 맞는 것을 고른다(voice_cut.py)."""
import json
import sys
from pathlib import Path

home = Path(sys.argv[1]).resolve()
sys.path[:0] = [str(home), str(Path(__file__).resolve().parent)]
import numpy as np  # noqa: E402
import voice_cut as vc  # noqa: E402
from scipy.io import wavfile  # noqa: E402
from studio.recording import MODEL, engine  # noqa: E402
from studio.transcribe import read_wav  # noqa: E402
from studio.voice import MODELS, ROOT  # noqa: E402

req = json.load(sys.stdin)
lines, out = req['lines'], Path(req['out'])
rows = [None] * len(lines)


def record(todo, seed):
    """묶음마다 세 번 읽는다. 잘 맞는 것이 없거나 문장 사이를 못 찾은 묶음을 돌려준다"""
    jobs = [dict(script=' '.join(lines[i] for i in g), solo=True, speaker=vc.SPEAKER, seed=seed + 31 * n, temp=vc.TEMPERATURE,
                 prompts=[vc.STYLE] * 3, tokens=700, prefix=str(out / f'take{seed}-{n}-')) for n, g in enumerate(todo)]
    engine('perform_worker.py', ROOT / '.voice/bin/python', dict(model=str(MODELS / MODEL), jobs=jobs), 1200)
    paths = [f"{job['prefix']}{k}.wav" for job in jobs for k in range(3)]
    heard = json.loads(engine('transcribe.py', sys.executable, dict(model=str(MODELS / 'asr'), paths=paths), 600))
    left = []
    for n, group in enumerate(todo):
        said, pool = [lines[i] for i in group], []
        for path, words in list(zip(paths, heard))[n * 3:n * 3 + 3]:
            if not words or vc.match(' '.join(said), words) < .8:
                continue
            try:
                rate, x = read_wav(path)
            except ValueError:
                continue
            x = x.astype(np.float32) / (32768 if x.dtype == np.int16 else 1)
            parts = vc.cut(x, rate, said, words)
            if parts:
                pool.append((vc.score(' '.join(said), words, x, rate), vc.match(' '.join(said), words), rate, parts))
        if not pool:
            left.append(group)
            continue
        _, fit, rate, parts = min(pool, key=lambda row: row[0])
        for i, part in zip(group, parts):
            path = out / f'voice{i:02}.wav'
            part = vc.quicken(part, rate, lines[i])
            wavfile.write(path, rate, (np.clip(part, -.999, .999) * 32767).astype(np.int16))
            rows[i] = dict(path=str(path), match=round(fit, 3), seconds=round(len(part) / rate, 2))
    return left


print('목소리를 이어서 녹음하는 중', file=sys.stderr, flush=True)
again = record(vc.groups(lines), 11)
if again:
    # 이어 읽기가 안 맞은 묶음만 한 문장씩 다시 읽는다
    record([[i] for g in again for i in g], 512)
print('WKLY_VOICE ' + json.dumps(rows, ensure_ascii=False))
