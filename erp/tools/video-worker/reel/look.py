"""기존 인스타그램 릴스 모양 (@theweekly_magazine 팝업 아이템 · 2026-12).
노란 WKLY 로고 · 작은 머리글 · 굵은 노란 제목 · 고정폭 본문 · 아래 체크 띠. 글은 타자 치듯 나온다.
새 디자인이 확정되면 이 파일만 바꾼다 (움직임 · 소리 · 컷은 다른 파일)."""
import re
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H, FPS = 1080, 1920, 30
YELLOW = (255, 255, 0)
LEFT = 82
MAX_TEXT = 900
KICKER_Y, TITLE_Y, BODY_Y, BODY_STEP = 1168, 1212, 1342, 66
HERE = Path(__file__).resolve().parent
FONTS = [HERE / 'fonts', HERE.parents[2] / 'public/fonts/board', HERE]


@lru_cache(maxsize=32)
def font(name, size):
    for folder in FONTS:
        if (folder / name).exists():
            return ImageFont.truetype(str(folder / name), size)
    raise FileNotFoundError(f'글꼴이 없습니다: {name}')


def title_font(size=80):
    return font('Pretendard-ExtraBold.woff2', size)


def body_font(size=44):
    return font('D2Coding-Bold.woff2', size)


def fit(text, make, size, limit, low):
    while size > low and make(size).getlength(text) > limit:
        size -= 2
    return make(size)


def wrap(text, face, limit=MAX_TEXT):
    """낱말 사이에서만 줄을 나눈다 (낱말 · 숫자 중간에서 끊지 않음)"""
    lines, line = [], ''
    for word in text.split():
        trial = f'{line} {word}'.strip()
        if line and face.getlength(trial) > limit:
            lines.append(line)
            line = word
        else:
            line = trial
    lines = lines + [line] if line else lines
    if len(lines) == 2:
        # 둘째 줄에 낱말 하나만 남지 않게 두 줄 길이를 비슷하게
        words = text.split()
        cuts = [(' '.join(words[:i]), ' '.join(words[i:])) for i in range(1, len(words))]
        lines = list(min(cuts, key=lambda c: max(face.getlength(c[0]), face.getlength(c[1]))))
    return lines


def phrases(say):
    """말을 숨 쉬는 곳에서 나눈다: 문장 끝, 그리고 긴 문장은 쉼표"""
    out = []
    for sentence in re.findall(r'[^.!?…]+[.!?…]*', say):
        sentence = sentence.strip()
        if not sentence:
            continue
        parts = [p.strip() for p in re.split(r'(?<=,)\s', sentence)] if len(sentence) > 26 else [sentence]
        for part in parts:
            if out and len(re.sub(r'\W', '', part)) < 4:
                out[-1] = f'{out[-1]} {part}'
            else:
                out.append(part)
    return out


def syllables(text):
    return max(1, len(re.sub(r'[^가-힣A-Za-z0-9]', '', text)))


class Layer:
    """글 한 줄. 한 번만 그려 두고 글자 수만큼 잘라서 보여 준다"""

    def __init__(self, text, face, x, y, color=YELLOW):
        self.text, self.x, self.y = text, x - 20, y - 20
        self.ends = [round(face.getlength(text[:i + 1])) + 20 for i in range(len(text))]
        width, height = self.ends[-1] + 24, int(face.size * 1.5) + 40
        ink = Image.new('L', (width, height))
        ImageDraw.Draw(ink).text((20, 20), text, font=face, fill=255)
        alpha = np.asarray(ink)
        # 밝은 바탕에서도 읽히게 글자 뒤만 부드럽게 어둡게
        soft = cv2.GaussianBlur(cv2.dilate(alpha, np.ones((5, 5), np.uint8)), (0, 0), 6)
        hard = cv2.warpAffine(alpha, np.float32([[1, 0, 2], [0, 1, 3]]), (width, height))
        dark = np.maximum(soft * .72, hard * .8).astype(np.uint8)
        self.alpha, self.dark, self.color = alpha, dark, color

    def draw(self, frame, shown, opacity=1.0):
        shown = min(int(shown), len(self.ends))
        if shown <= 0 or opacity <= 0:
            return
        right = min(self.ends[shown - 1] + (24 if shown == len(self.ends) else 2), self.alpha.shape[1], W - self.x)
        bottom = min(self.alpha.shape[0], H - self.y)
        box = frame[self.y:self.y + bottom, self.x:self.x + right].astype(np.float32)
        dark = self.dark[:bottom, :right, None] * (opacity / 255)
        ink = self.alpha[:bottom, :right, None] * (opacity / 255)
        box *= 1 - dark
        box += (np.float32(self.color) - box) * ink
        frame[self.y:self.y + bottom, self.x:self.x + right] = box.astype(np.uint8)


@lru_cache(maxsize=1)
def logo():
    scale, width = 4, 205
    k = width * scale / 320
    im = Image.new('L', (width * scale, round(101.03 * k)))
    pen = ImageDraw.Draw(im)
    for shape in ([(301.5, 0), (320, 0), (320, 18.5), (301.5, 18.5)],
                  [(280.9, 21.9), (280.9, 49.9), (276.5, 49.9), (276.5, 21.9), (237.4, 21.9), (258.8, 73.8), (258.8, 99.5), (298.5, 99.5), (298.5, 74.7), (320, 21.9)],
                  [(226.6, 21.9), (226.6, 60.7), (248.5, 60.7), (248.5, 99.5), (188.2, 99.5), (188.2, 21.9)],
                  [(183.3, 21.9), (154.6, 60.4), (183.3, 99.5), (107.8, 99.5), (107.8, 21.9)],
                  [(0, 21.9), (0, 66.8), (30.9, 101), (53, 76.7), (42, 60.4), (44, 59), (72.3, 101), (102.8, 67.8), (102.8, 21.9)]):
        pen.polygon([(x * k, y * k) for x, y in shape], fill=255)
    return np.asarray(im.resize((width, round(101.03 * width / 320)), Image.Resampling.LANCZOS))


@lru_cache(maxsize=1)
def logo_shadow():
    return cv2.GaussianBlur(cv2.dilate(logo(), np.ones((5, 5), np.uint8)), (0, 0), 5).astype(np.float32) / 255 * .45


@lru_cache(maxsize=1)
def shade():
    """아래 글자리 어둡게 · 맨 아래 체크 띠"""
    y = np.arange(H, dtype=np.float32)
    k = 1 - .16 * np.clip((420 - y) / 420, 0, 1) - .56 * np.clip((y - 960) / 420, 0, 1) ** 1.2
    mul = np.repeat((k * 256).astype(np.uint16)[:, None, None], W, axis=1)
    cell = 27
    yy, xx = np.mgrid[H - 2 * cell:H, 0:W]
    return mul, ((yy - (H - 2 * cell)) // cell + xx // cell) % 2 == 0


def base(frame):
    mul, check = shade()
    frame[:] = (frame * mul >> 8).astype(np.uint8)
    strip = frame[-check.shape[0]:]
    strip[check] = (0, 0, 0)
    strip[~check] = (strip[~check] * .5 + 40).astype(np.uint8)
    mark = logo()
    y, x = 340, 84
    box = frame[y:y + mark.shape[0], x:x + mark.shape[1]].astype(np.float32)
    a = mark[..., None] / 255
    box *= 1 - logo_shadow()[..., None]
    frame[y:y + mark.shape[0], x:x + mark.shape[1]] = (box * (1 - a) + np.float32(YELLOW) * a).astype(np.uint8)
