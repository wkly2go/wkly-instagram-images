"""두세 문장을 한 번에 읽은 녹음을 고르고, 문장마다 잘라 낸다.
한 문장씩 따로 읽히면 말이 끊겨 기계처럼 들려서, 이어서 읽힌 뒤 쉬는 자리에서 자른다.
음높이는 손대지 않고, 문장마다 가장 밝게 읽은 녹음을 고른다(한 문장만 처져도 우울하게 들린다). 빠르기는 목표에 모자란 만큼만, 티 나지 않는 데까지 올린다(quicken)."""
import re
import subprocess as sp
from difflib import SequenceMatcher

import numpy as np

SPEAKER = 'sohee'
# 같은 뜻의 한국어 지시보다 이 영어 지시가 문장마다 더 높고 밝게 읽는다 (2026-12-23 같은 멘트로 견줌: 가운데 높이 255 → 290Hz 안팎)
STYLE = ('A very bright, cheerful young woman beaming with joy. High, sparkling voice, bouncy and energetic, slightly fast. '
         'Every sentence stays lively from the first word to the last.')
TEMPERATURE = .8
# 시리즈 이름은 예능처럼 과장해서 따로 읽는다 (2026-12-23 대표 '개그맨이 강조하는 듯한 어투로 재미있게')
HELLO, SHOUT = '더위클리 왓츠 아이템!', '더위클리이~ 왓츠! 아이템~!'
SHOUT_STYLE = ('A hilarious comedy show host shouting the show title. Wildly exaggerated, playful, dramatic emphasis on every word, '
               'big pitch swings, stretching the last word upward with a grin.')
SHOUT_TEMPERATURE, BREATH = .95, .14   # 외친 뒤 다음 말까지 쉬는 시간(초)
SPEED, PITCH, DULL, SHRILL = 6.2, 280, 245, 320   # 바라는 빠르기(1초에 글자 수) · 목소리 높이(Hz) · 이보다 낮으면 처지게 들려 다시 읽는다 · 이보다 높으면 혼자 튄다
LONG, SHORT = .3, .22   # 이보다 긴 쉼은 이만큼으로 줄인다(초)


DIGITS, LETTERS = '영일이삼사오육칠팔구', dict(zip('abcdefghijklmnopqrstuvwxyz', '에이 비 씨 디 이 에프 지 에이치 아이 제이 케이 엘 엠 엔 오 피 큐 알 에스 티 유 브이 더블유 엑스 와이 제트'.split()))


def number(text):
    """27 → 이십칠. 받아쓰기는 숫자로, 원고는 한글로 적혀 있어 맞춰 본다"""
    n = int(text)
    if n >= 10000:
        return ''.join(DIGITS[int(c)] for c in text)
    out = ''
    for unit, name in ((1000, '천'), (100, '백'), (10, '십'), (1, '')):
        d, n = divmod(n, unit)
        out += (DIGITS[d] if d > 1 or unit == 1 else '') + name if d else ''
    return out or '영'


def plain(text):
    """소리 나는 글자만. 숫자와 영문도 읽는 소리로"""
    text = re.sub(r'\d+', lambda m: number(m[0]), text.lower())
    text = re.sub(r'\b[a-z]{2,4}\b', lambda m: ''.join(LETTERS[c] for c in m[0]), text, flags=re.A)
    return re.sub('[^가-힣a-z]', '', text)


def groups(lines):
    """[[0,1],[2,3],...] 두 문장씩 묶는다"""
    return [list(range(i, min(i + 2, len(lines)))) for i in range(0, len(lines), 2)]


def match(text, words):
    return SequenceMatcher(None, plain(text), ''.join(plain(w[0]) for w in words), autojunk=False).ratio()


def rests(x, rate):
    """조용한 구간 [(시작, 끝)] (초). 0.12초 넘는 것만"""
    hop = rate // 100
    level = np.sqrt(np.mean(x[:len(x) // hop * hop].reshape(-1, hop) ** 2, axis=1) + 1e-12)
    quiet = np.r_[False, level < max(.0015, np.percentile(level, 92) * .05), False]
    edge = np.flatnonzero(np.diff(quiet.astype(int)))
    return [(a / 100, b / 100) for a, b in zip(edge[::2], edge[1::2]) if b - a > 12]


def cut(x, rate, lines, words):
    """받아쓴 낱말 시각으로 문장 경계를 짐작하고, 가장 가까운 쉬는 자리에서 자른다. 자리를 못 찾으면 None"""
    gaps, marks, heard = rests(x, rate), [], ''.join(plain(w[0]) for w in words)
    pairs = SequenceMatcher(None, plain(''.join(lines)), heard, autojunk=False).get_matching_blocks()
    times = []
    for w in words:
        n = len(plain(w[0]))
        times += [w[1] + (w[2] - w[1]) * k / max(1, n) for k in range(n)]
    size = 0
    for line in lines[:-1]:
        size += len(plain(line))
        # 다음 문장의 첫 글자를 받아쓰기에서 찾는다
        near = [b.b + max(0, size - b.a) for b in pairs if b.size and b.a + b.size > size]
        if not near or near[0] >= len(times):
            return None
        at = times[near[0]]
        after = marks[-1] if marks else 0
        spots = [(abs((a + b) / 2 - at) - .8 * min(b - a, .5), (a + b) / 2) for a, b in gaps if a > after + .3 and abs((a + b) / 2 - at) < .7]
        if not spots:
            return None
        marks.append(min(spots)[1])
    edges = [0, *marks, len(x) / rate]
    return [tidy(x[round(a * rate):round(b * rate)], rate) for a, b in zip(edges, edges[1:])]


def tidy(x, rate):
    """앞뒤 빈 곳을 떼고, 문장 안의 긴 쉼만 줄인다"""
    gaps, parts, at, end = rests(x, rate), [], 0, len(x) / rate
    if gaps and gaps[0][0] < .02:
        at = max(0, gaps.pop(0)[1] - .05)
    if gaps and gaps[-1][1] > end - .03:
        end = min(end, gaps.pop()[0] + .12)
    for a, b in gaps:
        if b - a > LONG:
            parts.append(x[round(at * rate):round((a + SHORT / 2) * rate)])
            at = b - SHORT / 2
    parts.append(x[round(at * rate):round(end * rate)])
    fade = rate // 200
    out = []
    for p in parts:
        p = np.array(p, np.float32)
        n = min(fade, len(p) // 2)
        if n:
            p[:n] *= np.linspace(0, 1, n)
            p[-n:] *= np.linspace(1, 0, n)
        out.append(p)
    return np.concatenate(out)


def score(text, fit, x, rate, tone):
    """문장 하나의 점수. 작을수록 좋다: 발음이 맞고(fit), 처지지 않고 밝게 읽은 것(tone = pitch)"""
    speed = len(plain(text)) / (len(x) / rate)
    return 5 * (1 - fit) + .25 * abs(speed - SPEED) + .012 * max(0, PITCH - tone) + .008 * max(0, tone - SHRILL)


def swing(x, rate):
    """목소리가 오르내리는 폭(반음). 시리즈 이름은 폭이 큰 것이 재미있게 들린다"""
    low, high = np.percentile(tones(x, rate) or [1], [10, 90])
    return float(12 * np.log2(high / low))


def join(shout, rest, rate):
    """시리즈 이름을 외친 소리와 이어지는 소개를 한 문장으로. 외친 소리가 묻히거나 튀지 않게 크기를 맞춘다"""
    level = lambda x: np.sqrt(np.mean(np.square(x)) + 1e-12)
    shout = shout * min(1.15 * level(rest) / level(shout), .97 / (np.abs(shout).max() + 1e-9))
    return np.concatenate([shout, np.zeros(round(BREATH * rate), np.float32), rest]).astype(np.float32)


def pitch(x, rate):
    """목소리 높이(Hz)의 가운데 값. 처진 목소리는 낮다"""
    return float(np.median(tones(x, rate) or [0]))


def tones(x, rate):
    """0.02초마다 잰 목소리 높이(Hz)"""
    step, size, found = rate // 50, rate // 20, []
    low, high = rate // 420, rate // 130
    loud = .3 * np.sqrt(np.mean(np.square(x)) + 1e-12)
    for a in range(0, len(x) - size - high, step):
        part = x[a:a + size + high]
        if np.sqrt(np.mean(part ** 2)) < loud:
            continue
        head = part[:size]
        like = np.array([head @ part[k:k + size] / np.sqrt((head @ head) * (part[k:k + size] @ part[k:k + size]) + 1e-9) for k in range(low, high)])
        if like.max() > .75:
            # 한 옥타브 낮게 잡지 않게, 비슷하게 맞는 것 가운데 가장 높은 소리를 고른다
            found.append(rate / (low + int(np.argmax(like > like.max() - .04))))
    return found


def quicken(x, rate, text):
    """목표보다 느리면 그만큼만 빠르게(많아야 10%). 음높이는 그대로"""
    k = min(1.1, SPEED * len(x) / rate / max(1, len(plain(text))))
    if k < 1.02:
        return x
    raw = sp.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(rate), '-ac', '1', '-i', '-', '-af', f'atempo={k:.3f}', '-f', 'f32le', '-'],
                 input=np.asarray(x, np.float32).tobytes(), stdout=sp.PIPE, check=True, timeout=60).stdout
    return np.frombuffer(raw, np.float32)
