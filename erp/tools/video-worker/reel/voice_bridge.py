"""V44 편집실에 깔린 목소리(맥 안에서만 도는 무료 모델)로 멘트를 읽어 문장마다 wav 로 저장한다.
편집실의 .venv 파이썬으로 실행: python voice_bridge.py <편집실 W_Automation 폴더>  < {"lines":[...],"out":"폴더"}
두 문장씩 이어서 세 번 읽고, 받아쓰기로 발음을 확인해 문장마다 가장 밝게 읽은 것을 고른다(voice_cut.py).
그래도 처진 문장은 다시 읽고, 첫머리의 시리즈 이름은 과장된 말투로 따로 외쳐 앞에 붙인다."""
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
show = bool(lines) and lines[0].startswith(vc.HELLO) and len(lines[0]) > len(vc.HELLO) + 5
if show:
    lines[0] = lines[0][len(vc.HELLO):].strip()
found = [[] for _ in lines]   # 문장마다 [(점수, 목소리 높이, 발음, 빠르기 Hz, 소리)]


def listen(jobs):
    """녹음하고 받아쓴다. 녹음마다 [(낱말들, rate, 소리)]"""
    engine('perform_worker.py', ROOT / '.voice/bin/python', dict(model=str(MODELS / MODEL), jobs=jobs), 1200)
    paths = [f"{job['prefix']}{k}.wav" for job in jobs for k in range(len(job['prompts']))]
    heard = json.loads(engine('transcribe.py', sys.executable, dict(model=str(MODELS / 'asr'), paths=paths), 600))
    out = []
    for path, words in zip(paths, heard):
        try:
            rate, x = read_wav(path)
        except ValueError:
            words, rate, x = [], 1, np.zeros(1)
        out.append((words, rate, x.astype(np.float32) / (32768 if x.dtype == np.int16 else 1)))
    return out


def job(text, seed, name, style=vc.STYLE, temp=vc.TEMPERATURE):
    return dict(script=text, solo=True, speaker=vc.SPEAKER, seed=seed, temp=temp, prompts=[style] * 3, tokens=700, prefix=str(out / f'{name}-'))


def record(todo, seed, first=()):
    """묶음마다 세 번 읽어 문장마다 후보를 모은다. first 는 함께 녹음할 것이고, 그 녹음을 돌려준다"""
    jobs = [*first, *(job(' '.join(lines[i] for i in g), seed + 31 * n, f'take{seed}-{n}') for n, g in enumerate(todo))]
    takes = listen(jobs)
    skip = 3 * len(first)
    for n, group in enumerate(todo):
        said = [lines[i] for i in group]
        for words, rate, x in takes[skip + n * 3:skip + n * 3 + 3]:
            fit = vc.match(' '.join(said), words) if words else 0
            parts = vc.cut(x, rate, said, words) if fit >= .8 else None
            for i, part in zip(group, parts or []):
                tone = vc.pitch(part, rate)
                found[i].append((vc.score(lines[i], fit, part, rate, tone), tone, fit, rate, part))
    return takes[:skip]


def dull(i):
    return not found[i] or min(found[i], key=lambda t: t[0])[1] < vc.DULL


print('목소리를 이어서 녹음하는 중', file=sys.stderr, flush=True)
shouts = record(vc.groups(lines), 11, [job(vc.SHOUT, 101, 'shout', vc.SHOUT_STYLE, vc.SHOUT_TEMPERATURE)] if show else [])
for seed in (512, 907):
    # 이어 읽기가 안 맞았거나 처지게 읽은 문장만 한 문장씩 다시 읽는다
    again = [[i] for i in range(len(lines)) if dull(i)]
    if again:
        print(f'처진 문장 {len(again)}개를 다시 녹음하는 중', file=sys.stderr, flush=True)
        record(again, seed)

rows = [None] * len(lines)
for i, pool in enumerate(found):
    if not pool:
        continue
    _, tone, fit, rate, part = min(pool, key=lambda t: t[0])
    part = vc.quicken(part, rate, lines[i])
    if not i and show:
        # 이름이 또렷한 것(받아쓰기는 '왓츠'를 '와츠'로도 적어 .85) 가운데 가장 크게 오르내리게 외친 것. 없으면 가장 또렷한 것
        fits = [(vc.match(vc.HELLO, w), vc.swing(x, r), x) for w, r, x in shouts if w and r == rate]
        if not fits:
            continue
        best = max(fits, key=lambda t: (min(t[0], .85), t[1]))
        part = vc.join(vc.tidy(best[2], rate), part, rate)
    path = out / f'voice{i:02}.wav'
    wavfile.write(path, rate, (np.clip(part, -.999, .999) * 32767).astype(np.int16))
    rows[i] = dict(path=str(path), match=round(fit, 3), tone=round(tone), seconds=round(len(part) / rate, 2))
print('WKLY_VOICE ' + json.dumps(rows, ensure_ascii=False))
