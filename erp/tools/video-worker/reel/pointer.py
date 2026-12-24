"""마우스 포인터: 이야기하는 물건 위로 다가가 한 번 누르고, 카메라가 움직여도 그 물건에 붙어 있다.
누를 자리는 plan 의 blocks[].point = {shot: 몇째 컷, x, y (0..1), hand: 사람이 찍었는지} — 누르는 순간의 완성 화면 (snaps) 을 보고 정한 것이다.
물건을 못 찾은 멘트에는 point 가 없고, 포인터도 나오지 않는다."""
from functools import lru_cache

import cv2
import numpy as np
from PIL import Image, ImageDraw

from . import look
from .look import H, W

CLICK = 20             # 컷이 시작되고 누를 때까지
GLIDE = 15             # 다가오는 프레임
FROM = 300, 380        # 물건의 오른쪽 아래에서 다가온다
TALL = 128             # 화살표 높이
# 제목 · 자막을 가리지 않는 자리
LEFT, RIGHT, TOP, BOTTOM = .05, .9, .33, .625


def usable(point, shots):
    if not point or not 0 <= point['shot'] < len(shots):
        return False
    # 사람이 편집 화면에서 찍은 자리는 글을 비켜 놓았을 수 있으니 그대로 따른다
    return (point.get('hand') or LEFT <= point['x'] <= RIGHT and TOP <= point['y'] <= BOTTOM) and shots[point['shot']]['frames'] > CLICK + 8


@lru_cache(maxsize=1)
def arrow():
    """흰 화살표 · 검은 테. 그림의 한가운데가 화살표 끝(가리키는 점)이라 어디서 줄여도 끝이 물건에 남는다"""
    k, side = 4, TALL * 2 + 40
    shape = [(0, 0), (0, 17), (3.9, 13.4), (6.6, 19.6), (9.3, 18.4), (6.7, 12.4), (12.2, 12.4)]
    pts = [((side / 2 + x * TALL / 19.6) * k, (side / 2 + y * TALL / 19.6) * k) for x, y in shape]
    edge, body = (Image.new('L', (side * k, side * k)) for _ in range(2))
    pen = ImageDraw.Draw(edge)
    pen.polygon(pts, fill=255)
    pen.line([*pts, pts[0], pts[1]], fill=255, width=13 * k, joint='curve')
    ImageDraw.Draw(body).polygon(pts, fill=255)
    edge, body = (np.asarray(i.resize((side, side), Image.LANCZOS)) for i in (edge, body))
    soft = cv2.GaussianBlur(np.roll(edge, 6, axis=0), (0, 0), 8) * .45
    return np.dstack([body, body, body, np.maximum(edge, soft).astype(np.uint8)])


class Trail:
    """누른 자리를 화면마다 따라간다"""

    def __init__(self, frame, spot):
        self.gray, self.spot = self.small(frame), np.float32(spot) / 2

    @staticmethod
    def small(frame):
        return cv2.cvtColor(cv2.resize(frame, (W // 2, H // 2), interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2GRAY)

    def step(self, frame):
        """다음(또는 앞) 화면에서 그 자리 (1080×1920)"""
        gray = self.small(frame)
        for reach in (130, 960):
            mask = np.zeros_like(self.gray)
            cv2.circle(mask, tuple(int(v) for v in self.spot), reach, 255, -1)
            pts = cv2.goodFeaturesToTrack(self.gray, 120, .01, 6, mask=mask)
            if pts is None or len(pts) < 10:
                continue
            moved, ok, _ = cv2.calcOpticalFlowPyrLK(self.gray, gray, pts, None)
            back, ok2, _ = cv2.calcOpticalFlowPyrLK(gray, self.gray, moved, None)
            good = (ok.ravel() == 1) & (ok2.ravel() == 1) & (np.abs(back - pts).reshape(-1, 2).max(axis=1) < 1)
            if good.sum() < 8:
                continue
            m, inside = cv2.estimateAffinePartial2D(pts[good], moved[good], ransacReprojThreshold=1.5)
            if m is not None and inside.sum() >= 8:
                self.spot = (m[:, :2] @ self.spot + m[:, 2]).astype(np.float32)
                break
        self.gray = gray
        return self.spot * 2


def follow(frames, point):
    """frames(한 컷의 화면들)를 그대로 내보내며 물건의 자리를 붙인다: (화면, 몇째, 자리 또는 None)"""
    held, trail = [], None
    for k, frame in enumerate(frames):
        if trail:
            yield frame, k, trail.step(frame)
            continue
        held.append(frame)
        if k < CLICK:
            continue
        # 누르는 화면까지 모았다가, 거꾸로 따라가 다가오는 동안의 자리를 안다
        spot = point['x'] * W, point['y'] * H
        back, spots = Trail(frame, spot), [np.float32(spot)]
        for f in reversed(held[CLICK - GLIDE:-1]):
            spots.append(back.step(f))
        trail, spots = Trail(frame, spot), [None] * (CLICK - GLIDE) + spots[::-1]
        yield from zip(held, range(len(held)), spots)


def draw(frame, k, spot, frames):
    """k: 컷이 시작되고 몇째 화면인지"""
    if spot is None:
        return
    go = look.ease((k - CLICK + GLIDE) / (GLIDE - 3))
    away = (1 - go) * FROM[0], (1 - go) ** 1.5 * FROM[1]
    x, y = float(spot[0]), float(spot[1])
    out = max(-x, x - W, -y, y - H, 0)  # 카메라가 지나가 물건이 화면 밖으로 나가면 포인터도 함께 나가며 사라진다
    show = min(1, (k - CLICK + GLIDE + 1) / 5, (frames - k) / 5) * max(0, 1 - out / 60)
    after = k - CLICK
    if 0 <= after < 12:
        t = look.ease(after / 12)
        ring = np.zeros((220, 220), np.uint8)
        cv2.circle(ring, (110, 110), round(24 + 70 * t), 255, max(2, round(9 * (1 - t))), cv2.LINE_AA)
        look.paste(frame, look.white(ring), x, y, 1, 0, (1 - t) * .95 * max(0, 1 - out / 60))
    press = .82 if -2 <= after < 2 else .92 if after in (-3, 2) else 1
    look.paste(frame, arrow(), x + away[0], y + away[1], press, 0, show)
