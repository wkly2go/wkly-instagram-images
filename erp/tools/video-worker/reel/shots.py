"""촬영 원본 한 컷 → 흔들림을 잡고 색을 맞춘 1080×1920 화면들. 원본은 읽기만 한다."""
import json
import os
import subprocess as sp

import cv2
import numpy as np

from .look import FPS, H, W

FFMPEG = os.environ.get('WKLY_FFMPEG', 'ffmpeg')
FFPROBE = os.environ.get('WKLY_FFPROBE', 'ffprobe')
# 흔들림을 잡고 남는 가장자리를 가릴 여유 (8%)
PW, PH = 1168, 2076
SW, SH = 216, 384


def probe(path):
    out = sp.run([FFPROBE, '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', str(path)],
                 capture_output=True, text=True, timeout=120, check=True).stdout
    info = json.loads(out)
    return float(info['format']['duration'])


def decode(path, start, frames, speed, w, h, focus=.5, gray=False):
    pix = 'gray' if gray else 'rgb24'
    vf = (f'setpts=(PTS-STARTPTS)/{speed:.5f},fps={FPS},scale={w}:{h}:force_original_aspect_ratio=increase:flags=bicubic,'
          f'crop={w}:{h}:(iw-{w})*{focus:.3f}:(ih-{h})/2,tpad=stop_mode=clone:stop_duration={frames / FPS + 1:.2f}')
    cmd = [FFMPEG, '-v', 'error', '-hwaccel', 'auto', '-ss', f'{start:.3f}', '-i', str(path), '-an', '-vf', vf, '-frames:v', str(frames), '-f', 'rawvideo', '-pix_fmt', pix, '-']
    size = w * h * (1 if gray else 3)
    with sp.Popen(cmd, stdout=sp.PIPE, stderr=sp.PIPE) as proc:
        for _ in range(frames):
            data = proc.stdout.read(size)
            if len(data) != size:
                raise ValueError(f'{os.path.basename(str(path))} 을 끝까지 읽지 못했습니다. {proc.stderr.read(300).decode("utf-8", "replace")}')
            yield np.frombuffer(data, np.uint8).reshape((h, w) if gray else (h, w, 3))


def still(path, at, size):
    """표지에 쓸 한 장 (색만 맞춘다)"""
    photo = next(decode(path, at, 1, 1, *size))
    return vivid(cv2.LUT(photo, grade(photo[::32, ::32].reshape(-1, 3).astype(np.float32))))


def path_of(gray):
    """화면 사이의 움직임 (가로 · 세로 · 기울기)을 더한 길"""
    track = [np.zeros(3)]
    for a, b in zip(gray, gray[1:]):
        step = np.zeros(3)
        pts = cv2.goodFeaturesToTrack(a, 160, .01, 7)
        if pts is not None and len(pts) >= 12:
            moved, ok, _ = cv2.calcOpticalFlowPyrLK(a, b, pts, None)
            good = ok.ravel() == 1
            if good.sum() >= 12:
                m, inside = cv2.estimateAffinePartial2D(pts[good], moved[good], ransacReprojThreshold=1.5)
                if m is not None and inside.mean() > .4:
                    # 화면 가운데 기준으로 움직인 양
                    c = np.array([SW / 2, SH / 2])
                    step = np.append(m[:, :2] @ c + m[:, 2] - c, np.arctan2(m[1, 0], m[0, 0]))
        track.append(track[-1] + step)
    return np.array(track)


def smooth(track, sigma=11):
    n = len(track)
    if n < 4:
        return np.zeros_like(track)
    pad = min(3 * sigma, n - 1)
    ext = np.pad(track, ((pad, pad), (0, 0)), mode='reflect', reflect_type='odd')
    k = np.exp(-.5 * (np.arange(-3 * sigma, 3 * sigma + 1) / sigma) ** 2)
    k /= k.sum()
    soft = np.column_stack([np.convolve(np.pad(ext[:, i], len(k) // 2, mode='edge'), k, mode='valid') for i in range(3)])[pad:pad + n]
    off = soft - track
    lim = np.array([(PW - W) / 2 / PW * SW * .92, (PH - H) / 2 / PH * SH * .92, .02])
    # 한계에 닿으면 자르지 않고 전체를 줄인다 (갑자기 튀지 않게)
    return off / np.maximum(1, np.abs(off).max(axis=0) / lim)


def grade(sample):
    """컷마다 밝기 · 대비를 맞춘다. 조명 색은 살리고 흰색 치우침만 조금 고친다"""
    lum = sample @ np.float32([.299, .587, .114])
    lo, mid, hi = np.percentile(lum, [2, 50, 98])
    x = np.arange(256, dtype=np.float32)
    gain = np.clip(244 / max(hi, 120), .97, 1.2)
    y = np.clip((x - min(lo, 18) * .7) * gain, 0, 255) / 255
    gamma = np.clip(np.log(.5) / np.log(np.clip(mid * gain / 255, .12, .9)), .68, 1.05)
    y = y ** gamma
    y = y + .12 * (y - .5) * (1 - (2 * y - 1) ** 2) * 2
    near = sample[(lum > 150) & (np.ptp(sample, axis=-1) < 40)]
    wb = np.ones(3)
    if len(near) > 200:
        m = near.mean(axis=0)
        wb = 1 + np.clip(m.mean() / m - 1, -.05, .05) * .6
    return np.clip(np.stack([y * 255 * w for w in wb], axis=-1), 0, 255).astype(np.uint8).reshape(1, 256, 3)


def vivid(frame, amount=1.2):
    gray = cv2.cvtColor(cv2.cvtColor(frame, cv2.COLOR_RGB2GRAY), cv2.COLOR_GRAY2RGB)
    return cv2.addWeighted(frame, amount, gray, 1 - amount, 0)


def lift(frame, flat=.3, aim=.64, most=1.6):
    """화면의 가운데 밝기를 재서 밝히는 곡선을 정한다 (2026-12-24 대표 '영상을 밝게 보정해'). 어두운 곳과 중간만 올리고 밝은 곳의 결은 남긴다"""
    light = cv2.cvtColor(frame[::8, ::8], cv2.COLOR_RGB2LAB)[..., 0]
    lo, hi = np.percentile(light, (1, 99.7)) / 255
    lo, hi = lo * flat, min(1, max(hi * 1.01, .72))
    x = np.clip((np.arange(256) / 255 - lo) / (hi - lo), 0, 1)
    mid = min(max((float(np.median(light)) / 255 - lo) / (hi - lo), .08), .9)
    up = float(np.clip((aim - mid) / (mid * (1 - mid) ** 1.5), .3, most))
    return (np.clip(x + up * x * (1 - x) ** 1.5, 0, 1) * 255).round().astype(np.uint8)


def brighten(frame, curve, color=1.05):
    """밝기만 곡선대로. color: 색의 진하기"""
    tone = np.clip((np.arange(256) - 128) * color + 128, 0, 255).astype(np.uint8)
    light, a, b = cv2.split(cv2.cvtColor(frame, cv2.COLOR_RGB2LAB))
    return cv2.cvtColor(cv2.merge([cv2.LUT(light, curve), cv2.LUT(a, tone), cv2.LUT(b, tone)]), cv2.COLOR_LAB2RGB)


class FaceBlur:
    """방문객 얼굴 가리기. 사람 얼굴이 보인다고 표시된 컷에만 쓴다 (포스터 · 포토카드는 그대로).
    멀리 작게 보이는 사람은 사람 높이의 띠를 두 배로 키워 한 번 더 찾는다. 모든 화면에서 찾고(하나 걸러 찾으면 카메라가 빨리 움직일 때 얼굴이 드러남 · 2026-12-24),
    잠깐 놓친 얼굴은 그 둘레가 움직인 만큼 자리를 옮겨 이어서 가린다"""
    BANDS, TILES, HOLD, BACK = (520, 960), (0, 270, 540), 36, 16

    def __init__(self):
        from deface.centerface import CenterFace
        self.net = CenterFace(in_shape=(540, 960), backend='opencv')
        self.reset()

    def reset(self):
        """다른 컷으로 넘어갈 때 앞 컷에서 찾은 자리를 비운다"""
        self.last, self.before = [], None

    def look(self, frame, at=0, clear=()):
        """이 화면에서 가릴 자리. clear: 방문객이 아닌 것으로 확인된 자리 [(영상의 때, x1, y1, x2, y2)]. at 은 이 화면의 때. 나오는 것: (흑백 화면, 가릴 자리 모두, 그중 처음 보는 얼굴)"""
        view = frame if frame.shape[1] == W else cv2.resize(frame, (W, H), interpolation=cv2.INTER_AREA)
        gray = cv2.cvtColor(view, cv2.COLOR_RGB2GRAY)
        held = [(self.follow(self.before, gray, b), n - 1) for b, n in self.last if n > 1]
        known = [c[1:] for c in clear or () if abs(c[0] - at) <= .35]
        found = [b for b in self.find(view) if not any(near(k, b) for k in known)]
        new = [f for f in found if not any(same(b, f) for b, _ in held)]
        self.last = [(b, self.HOLD) for b in found] + [(b, n) for b, n in held if not any(same(b, f) for f in found)]
        self.before = gray
        return gray, [b for b, _ in self.last], new

    def __call__(self, frame, at=0, clear=()):
        """사진 한 장"""
        self.reset()
        self.cover(frame, self.look(frame, at, clear)[1], frame.shape[1] / W)

    def film(self, frames, clear=()):
        """frames: (화면, 때)를 차례로. 처음 찾은 얼굴은 앞 화면들까지 거슬러 가며 가린다 — 얼굴이 막 나타날 때는 한두 화면 늦게 찾힌다"""
        self.reset()
        wait = []
        for frame, at in frames:
            gray, boxes, new = self.look(frame, at, clear)
            for box in new:
                after = gray
                for _, before, had in reversed(wait):
                    box, after = self.follow(after, before, box), before
                    if any(same(box, b) for b in had):
                        break
                    had.append(box)
            wait.append((frame, gray, boxes))
            if len(wait) > self.BACK:
                yield self.done(*wait.pop(0))
        for item in wait:
            yield self.done(*item)

    def done(self, frame, _, boxes):
        self.cover(frame, boxes, frame.shape[1] / W)
        return frame

    def follow(self, one, two, box):
        """화면 one 의 자리를 그 둘레가 화면 two 까지 움직인 만큼 옮긴다"""
        x1, y1, x2, y2 = box
        px, py = (x2 - x1) * .3, (y2 - y1) * .3
        spots = np.float32([[x, y] for x in np.linspace(x1 - px, x2 + px, 5) for y in np.linspace(y1 - py, y2 + py, 5)]).reshape(-1, 1, 2)
        moved, ok, _ = cv2.calcOpticalFlowPyrLK(one, two, spots, None, winSize=(31, 31), maxLevel=3)
        good = ok.ravel() == 1
        if good.sum() < 5:
            return box
        dx, dy = np.median((moved - spots)[good].reshape(-1, 2), axis=0)
        return np.array([x1 + dx, y1 + dy, x2 + dx, y2 + dy])

    def find(self, view):
        found = [d[:4] for d in self.net(view, threshold=.3)[0]]
        for box in self.small(view):
            if not any(same(box, f) for f in found):
                found.append(box)
        return [b for b in found if not tinted(view, b)]

    def small(self, frame):
        for y in self.BANDS:
            for x in self.TILES:
                tile = np.zeros((H, W, 3), np.uint8)
                tile[:960] = cv2.resize(frame[y:y + 480, x:x + 540], (W, 960), interpolation=cv2.INTER_LINEAR)
                for d in self.net(tile, threshold=.22)[0]:
                    if d[3] < 960 and d[3] - d[1] < 400:
                        yield d[:4] / 2 + np.array([x, y, x, y])

    def cover(self, frame, boxes, size=1):
        for box in boxes:
            x1, y1, x2, y2 = box * size
            cx, cy, rx, ry = (x1 + x2) / 2, (y1 + y2) / 2, (x2 - x1) * .75 + 6, (y2 - y1) * .75 + 6
            a, b, c, d = max(0, int(cy - ry)), min(frame.shape[0], int(cy + ry)), max(0, int(cx - rx)), min(frame.shape[1], int(cx + rx))
            if b - a < 4 or d - c < 4:
                continue
            box = frame[a:b, c:d]
            soft = cv2.GaussianBlur(box, (0, 0), max(6, rx * .35))
            mask = np.zeros(box.shape[:2], np.float32)
            cv2.ellipse(mask, (int(cx) - c, int(cy) - a), (int(rx * .92), int(ry * .92)), 0, 0, 360, 1, -1)
            mask = cv2.GaussianBlur(mask, (0, 0), 5)[..., None]
            frame[a:b, c:d] = (box * (1 - mask) + soft * mask).astype(np.uint8)


def tinted(frame, box):
    """초록 인형 · 식물, 파란 꽃을 얼굴로 잘못 본 것. 사람 얼굴이면 얼굴 자리에 진한 초록이나 파랑이 이만큼 섞이지 않는다"""
    x1, y1, x2, y2 = (max(0, int(v)) for v in box)
    part = frame[y1:y2, x1:x2]
    if not part.size:
        return False
    hue, sat, val = cv2.split(cv2.cvtColor(part, cv2.COLOR_RGB2HSV))
    green, blue = (hue > 32) & (hue < 85) & (sat > 95) & (val > 40), (hue > 100) & (hue < 135) & (sat > 110) & (val > 70)
    return float(max(green.mean(), blue.mean())) > .25


def same(a, b):
    """같은 얼굴인지: 작은 쪽의 절반 넘게 겹칠 때만. 가까이 붙은 두 사람을 하나로 치면 한 사람이 드러난다"""
    w, h = min(a[2], b[2]) - max(a[0], b[0]), min(a[3], b[3]) - max(a[1], b[1])
    return w > 0 and h > 0 and w * h > .5 * min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1]))


def near(a, b):
    return abs((a[0] + a[2]) - (b[0] + b[2])) < (b[2] - b[0]) * 2 and abs((a[1] + a[3]) - (b[1] + b[3])) < (b[3] - b[1]) * 2


def frames_of(path, shot, faces=None):
    """shot: start · frames · speed · focus · push(양수면 다가감, 음수면 물러남) · people · clear(가리지 않을 자리) · bright(밝게)"""
    args = (path, shot['start'], shot['frames'], shot['speed'])
    small = list(decode(*args, SW, SH, shot['focus'], True))
    off = smooth(path_of(small))
    lut = None
    n = max(1, shot['frames'] - 1)
    push = shot['push']

    def steady():
        nonlocal lut
        for i, src in enumerate(decode(*args, PW, PH, shot['focus'])):
            if lut is None:
                lut = grade(src[::16, ::16].reshape(-1, 3).astype(np.float32))
            t = i / n
            t = t * t * (3 - 2 * t)
            zoom = 1 + abs(push) * (t if push > 0 else 1 - t)
            dx, dy, da = off[i]
            m = cv2.getRotationMatrix2D((PW / 2, PH / 2), -np.degrees(da), zoom)
            m[:, 2] += (W - PW) / 2 + dx * PW / SW, (H - PH) / 2 + dy * PH / SH
            frame = cv2.warpAffine(src, m, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
            frame = vivid(cv2.LUT(frame, lut))
            soft = cv2.GaussianBlur(frame, (0, 0), 1.6)
            yield cv2.addWeighted(frame, 1.25, soft, -.25, 0), shot['start'] + i / FPS * shot['speed']

    # 얼굴은 밝히기 전 화면에서 찾는다
    shown = faces.film(steady(), shot.get('clear')) if faces and shot.get('people') else (frame for frame, _ in steady())
    curve = None
    for frame in shown:
        if shot.get('bright'):
            curve = lift(frame) if curve is None else curve
            frame = brighten(frame, curve)
        yield frame
