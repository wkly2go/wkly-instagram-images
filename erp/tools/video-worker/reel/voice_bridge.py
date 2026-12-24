"""V44 편집실에 깔린 목소리(맥 안에서만 도는 무료 모델)로 멘트를 읽어 문장마다 wav 로 저장한다.
편집실의 .venv 파이썬으로 실행: python voice_bridge.py <편집실 W_Automation 폴더>  < {"lines":[...],"out":"폴더","form":"two"}
두 문장씩 이어서 세 번 읽고, 받아쓰기로 발음을 확인해 문장마다 가장 밝게 읽은 것을 고른다(voice_cut.py).
그래도 처진 문장은 다시 읽는다. 여는 멘트는 말하듯 차분한 말투로 따로, 한 번에 이어 읽는다.
form 이 two 면 질문으로 여는 릴스의 말투로 여러 벌을 읽어 한 목소리로 맞춘다(story_parts). near 는 앞서 녹음해 그대로 쓰는 멘트들 — 다시 녹음하는 문장을 그 목소리에 맞춘다."""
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
story = req.get('form') == 'two'
hello = not story and bool(lines) and lines[0].startswith(vc.HELLO)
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


def job(group, name, seed):
    style, temp = (vc.OPEN_STYLE, vc.OPEN_TEMPERATURE) if hello and group == [0] else (vc.STORY_STYLE, vc.STORY_TEMPERATURE) if story else (vc.STYLE, vc.TEMPERATURE)
    return dict(script=' '.join(lines[i] for i in group), solo=True, speaker=vc.SPEAKER, seed=seed, temp=temp, prompts=[style] * 3, tokens=700, prefix=str(out / f'{name}-'))


def record(todo, seed):
    """묶음마다 세 번 읽어 문장마다 후보를 모은다"""
    takes = listen([job(g, f'take{seed}-{n}', seed + 31 * n) for n, g in enumerate(todo)])
    for n, group in enumerate(todo):
        said = [lines[i] for i in group]
        for words, rate, x in takes[n * 3:n * 3 + 3]:
            fit = vc.match(' '.join(said), words) if words else 0
            parts = vc.cut(x, rate, said, words) if fit >= .8 else None
            for i, part in zip(group, parts or []):
                tone = vc.pitch(part, rate)
                step = .15 * vc.jump(x, rate, lines[0], words) if hello and group == [0] else 0
                found[i].append((vc.score(lines[i], fit, part, rate, tone) + step, tone, fit, rate, part))


story_tone = 0   # 기준 목소리의 높이


def story_parts():
    """처음부터 끝까지 한 목소리로: 여러 벌을 읽어 기준 목소리를 정하고, 문장마다 그 목소리에 가장 가까운 녹음을 고른다"""
    global story_tone
    pool, near = [[] for _ in lines], [read_wav(p) for p in req.get('near') or []]   # pool: 문장마다 [(발음, rate, 소리, 높이)]

    def read(groups, seed):
        takes = listen([job(g, f'story{seed}-{n}', seed + 31 * n) for n, g in enumerate(groups)])
        for n, g in enumerate(groups):
            for words, rate, x in takes[n * 3:n * 3 + 3]:
                for i, (part, fit) in zip(g, (vc.split_take(x, rate, [lines[i] for i in g], words) if words else None) or []):
                    if fit >= vc.GOOD:
                        pool[i].append((fit, rate, part, vc.pitch(part, rate)))

    print('멘트를 여러 벌 녹음하는 중', file=sys.stderr, flush=True)
    for seed in (11, 512):
        read(vc.groups(lines), seed)
    for seed in (907, 1301, 1709):
        if near:
            base = vc.voiceprint([x.astype(np.float32) / (32768 if x.dtype == np.int16 else 1) for _, x in near], near[0][0])
        else:
            base = vc.common([t[1:] for p in pool for t in p])
        best = [min(p, key=lambda t: vc.strange(lines[i], *t[:3], base), default=None) for i, p in enumerate(pool)]
        again = [[i] for i, t in enumerate(best) if not t or vc.apart(t[2], t[1], base) > vc.FAR]
        if not again or seed == 1709:
            break
        print(f'문장 {len(again)}개를 다시 녹음하는 중', file=sys.stderr, flush=True)
        read(again, seed)
    story_tone = float(base[0])
    return [t and (vc.apart(t[2], t[1], base), t[3], *t[:3]) for t in best]


def dull(i):
    return not found[i] or min(found[i], key=lambda t: t[0])[1] < vc.DULL


if story:
    found = [[b] if b else [] for b in story_parts()]
else:
    print('목소리를 이어서 녹음하는 중', file=sys.stderr, flush=True)
    record([[0], *([i + 1 for i in g] for g in vc.groups(lines[1:]))] if hello else vc.groups(lines), 11)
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
    part = vc.settle(part, rate, lines[i], story_tone) if story else vc.quicken(part, rate, lines[i])
    path = out / f'voice{i:02}.wav'
    wavfile.write(path, rate, (np.clip(part, -.999, .999) * 32767).astype(np.int16))
    rows[i] = dict(path=str(path), match=round(fit, 3), tone=round(tone), seconds=round(len(part) / rate, 2))
print('WKLY_VOICE ' + json.dumps(rows, ensure_ascii=False))
