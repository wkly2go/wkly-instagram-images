"""V44 편집실에 깔린 목소리(맥 안에서만 도는 무료 모델)로 문장마다 읽어 wav 로 저장한다.
편집실의 .venv 파이썬으로 실행: python voice_bridge.py <편집실 W_Automation 폴더>  < {"lines":[...],"out":"폴더"}
문장마다 세 번 읽고, 받아쓰기로 발음을 확인해 가장 잘 맞는 것을 고르는 일은 편집실 코드가 한다."""
import json
import sys
from pathlib import Path

home = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(home))
import numpy as np  # noqa: E402
from scipy.io import wavfile  # noqa: E402
from studio.diary import perform  # noqa: E402
from studio.voice import RATE, VoiceMismatch  # noqa: E402

req = json.load(sys.stdin)
slots = [dict(cue=i % 4, text=text) for i, text in enumerate(req['lines'])]


def say(group):
    """발음이 안 맞는 문장이 있으면 그 문장만 빼고 나머지는 살린다"""
    try:
        perform(group, lambda pct, text: print(text, file=sys.stderr, flush=True), friendly=True)
    except VoiceMismatch:
        if len(group) > 1:
            for slot in group:
                say([slot])


for at in range(0, len(slots), 4):
    say(slots[at:at + 4])
rows = []
for i, slot in enumerate(slots):
    if 'audio' not in slot:
        rows.append(None)
        continue
    wave, meta = slot['audio']
    path = Path(req['out']) / f'voice{i:02}.wav'
    wavfile.write(path, RATE, (np.clip(wave, -.999, .999) * 32767).astype(np.int16))
    rows.append(dict(path=str(path), match=meta['match'], seconds=round(len(wave) / RATE, 2)))
print('WKLY_VOICE ' + json.dumps(rows, ensure_ascii=False))
