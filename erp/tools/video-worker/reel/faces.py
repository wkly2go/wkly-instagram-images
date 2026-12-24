"""컷과 커버 사진에서 얼굴처럼 보이는 곳을 잘라 모은다. 실제 방문객인지 인쇄된 얼굴인지는 서버의 AI 가 이 조각을 보고 정한다
  python -m reel.faces spec.json 폴더     spec: {shots: [{clip: 영상 경로, start, seconds}]}
나오는 것: [{shot, file, count, spots}] — 얼굴 같은 곳이 있던 컷만. file 은 조각 여덟까지를 4×2 로 이은 한 장, spots 는 조각마다 [[때, x1, y1, x2, y2]]"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from .look import FPS, H, W
from .shots import FaceBlur, decode, near

STEP, CELL, MOST = 12, 260, 8      # 0.4초마다 · 조각 한 변 · 컷마다 조각 수


def patch(frame, box):
    """얼굴 둘레를 넉넉히(머리와 어깨까지) 잘라 네모 한 칸으로"""
    x1, y1, x2, y2 = box
    half = int(np.clip(max(x2 - x1, y2 - y1) * 1.6, 60, 420))
    cx, cy = int(np.clip((x1 + x2) / 2, half, W - half)), int(np.clip((y1 + y2) / 2, half, H - half))
    part = frame[cy - half:cy + half, cx - half:cx + half]
    return cv2.resize(part, (CELL, CELL), interpolation=cv2.INTER_AREA if half * 2 > CELL else cv2.INTER_CUBIC)


def patches(net, shot):
    """시각마다 얼굴 같은 곳. 같은 자리에 이어 나오는 것은 한 조각으로 묶되, 1.2초가 지나면 다시 담는다"""
    out = []
    frames = max(1, round(shot['seconds'] * FPS))
    for i, frame in enumerate(decode(shot['clip'], shot['start'], frames, 1, W, H)):
        if i % STEP:
            continue
        for box in net.find(frame):
            spot = [round(shot['start'] + i / FPS, 1), *(int(v) for v in box)]
            old = next((o for o in reversed(out) if i - o['at'] < 36 and near(box, o['box'])), None)
            if old:
                old['box'] = box
                old['spots'].append(spot)
            else:
                out.append(dict(at=i, box=box, size=max(box[2] - box[0], box[3] - box[1]), patch=patch(frame, box), spots=[spot]))
    # 큰 포스터만 담기고 멀리 작은 사람이 빠지지 않게, 큰 것부터 작은 것까지 고르게
    out.sort(key=lambda v: -v['size'])
    return [out[i] for i in sorted({round(k) for k in np.linspace(0, len(out) - 1, min(MOST, len(out)))})] if out else []


def main(spec, folder):
    net, out = FaceBlur(), []
    for n, shot in enumerate(json.loads(Path(spec).read_text(encoding='utf-8'))['shots']):
        got = patches(net, shot)
        if not got:
            continue
        sheet = np.full((CELL * 2, CELL * 4, 3), 128, np.uint8)
        for i, p in enumerate(got):
            y, x = i // 4 * CELL, i % 4 * CELL
            sheet[y:y + CELL, x:x + CELL] = p['patch']
        file = Path(folder) / f'face{n:02d}.jpg'
        Image.fromarray(sheet).save(file, quality=82)
        out.append(dict(shot=n, file=str(file), count=len(got), spots=[p['spots'] for p in got]))
    print(json.dumps(out))


if __name__ == '__main__':
    main(*sys.argv[1:3])
