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
# 여는 멘트는 꾸미지 않고 사람이 말하듯 한 번에 이어 읽는다 (2026-12-23 대표 '인트로 멘트 억양이 이상해 사람처럼 멘트하고 웃기게 하지마')
HELLO = '더위클리 왓츠 아이템!'
OPEN_STYLE = ("A friendly young woman warmly greeting a friend and introducing today's place. Natural everyday conversation, light smile, "
              'relaxed and even intonation, clear pronunciation, not acting, not exaggerated.')
OPEN_TEMPERATURE = .7
# 질문으로 여는 릴스(form 'two' · 2026-12-24): 뉴스를 풀어 주는 진행자. 견본에서 고른 말투
STORY_STYLE = ('이십 대 후반 여자 진행자. 밝고 또렷한 목소리로 재미있는 뉴스를 친구에게 풀어 설명하듯 조금 빠르게 말한다. '
               '처음부터 끝까지 같은 높이와 같은 음색, 같은 빠르기를 지킨다. 문장 사이를 길게 쉬지 않고, 과장하거나 처지지 않는다.')
STORY_TEMPERATURE = .6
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


UNITS = {'mm': '밀리미터', 'cm': '센티미터', 'km': '킬로미터', 'kg': '킬로그램', 'm': '미터', '%': '퍼센트'}


def plain(text):
    """소리 나는 글자만. 숫자와 단위, 영문도 읽는 소리로 (17.5m → 십칠점오미터)"""
    text = re.sub(r'(?<=\d)\s*(mm|cm|km|kg|m|%)(?![a-z])', lambda m: UNITS[m[1]], text.lower())
    text = re.sub(r'(\d+)\.(\d+)', lambda m: number(m[1]) + '점' + ''.join(DIGITS[int(c)] for c in m[2]), text.replace(',', ''))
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
    """문장마다 자른 소리. 자리를 못 찾으면 None"""
    marks = seams(x, rate, lines, words)
    return None if marks is None else [tidy(x[round(a * rate):round(b * rate)], rate) for a, b in zip(marks, marks[1:])]


def seams(x, rate, lines, words):
    """받아쓴 낱말 시각으로 문장 경계를 짐작하고, 가장 가까운 쉬는 자리에서 자른다. 처음과 끝을 더한 때들(초). 자리를 못 찾으면 None"""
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
        # 길게 쉰 자리는 가운데가 첫 글자에서 멀 수 있어, 쉬는 구간까지의 거리로 견준다
        spots = [(max(0, a - at, at - b) - .8 * min(b - a, .5), (a + b) / 2) for a, b in gaps if a > after + .3 and max(0, a - at, at - b) < .5]
        if not spots:
            return None
        marks.append(min(spots)[1])
    return [0, *marks, len(x) / rate]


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


def jump(x, rate, line, words):
    """시리즈 이름과 이어지는 소개의 높이 차(반음). 작을수록 한 사람이 이어 말한 것처럼 들린다"""
    parts = cut(x, rate, [HELLO, line[len(HELLO):]], words)
    tone = [pitch(p, rate) for p in parts or []]
    return abs(12 * np.log2(tone[0] / tone[1])) if parts and all(tone) else 3.0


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


# ── 처음부터 끝까지 한 목소리로 (form 'two' · 2026-12-24 대표 '목소리가 갑자기 변하는데 일정하게 만들어')
#  문장마다 가장 밝은 녹음을 골랐더니 이어지는 자리에서 높이와 음색이 달라졌다. 전체를 한 번에 이어 읽어도 문장마다 229~316Hz 로 흔들렸다.
#  그래서 여러 벌을 읽어 기준 목소리(높이와 음색)를 정하고, 문장마다 거기에 가장 가까운 것을 고른 뒤, 남은 차이만 음색을 둔 채 조금 옮긴다(settle).
STORY_SPEED = 6.6   # 1초에 글자 수. 같은 날 대표 '아주 조금 빠르게 진행해' (6.2 → 6.6)
GOOD = .86          # 이보다 발음이 안 맞는 녹음은 쓰지 않는다
FAR = 3.5           # 기준 목소리와 이보다 다르면 다시 읽는다
BRIGHT = (255, 285)  # 기준 목소리의 높이(Hz). 처지지도 튀지도 않는 데


def timbre(x, rate):
    """음색: 소리 나는 동안의 대역별 세기(dB)에서 전체 크기를 뺀 것"""
    size = rate // 25
    rows = x[:len(x) // size * size].reshape(-1, size)
    level = np.sqrt((rows ** 2).mean(1))
    rows = rows[level > .25 * np.percentile(level, 95)] * np.hanning(size)
    power = (np.abs(np.fft.rfft(rows)) ** 2).mean(0)
    edge = np.unique(np.geomspace(150, 7500, 19) * size / rate // 1).astype(int)
    band = np.array([10 * np.log10(power[a:max(a + 1, b)].mean() + 1e-12) for a, b in zip(edge, edge[1:])])
    return band - band.mean()


def voiceprint(parts, rate):
    """견줄 목소리: (가운데 높이 Hz, 음색)"""
    x = np.concatenate(parts)
    return pitch(x, rate), timbre(x, rate)


def apart(x, rate, near):
    """견줄 목소리와 얼마나 다른지. 높이 1반음 = 음색 1.5dB = 1"""
    tone = pitch(x, rate)
    if not tone or not near[0]:
        return 9.0
    return abs(12 * np.log2(tone / near[0])) + float(np.sqrt(np.mean((timbre(x, rate) - near[1]) ** 2))) / 1.5


def common(takes):
    """여러 녹음의 기준 목소리: 높이는 가운데(BRIGHT 안에서), 음색은 고른 평균. takes: [(rate, 소리, 높이)]"""
    if not takes:
        return 0, 0
    tone = float(np.clip(np.median([t[2] for t in takes if t[2]] or [0]), *BRIGHT))
    return tone, np.median([timbre(x, rate) for rate, x, _ in takes], axis=0)


def strange(text, fit, rate, x, near):
    """고를 때의 점수. 작을수록 좋다: 기준 목소리와 가깝고, 발음이 맞고, 빠르기가 고른 것"""
    return apart(x, rate, near) + 6 * (1 - fit) + .5 * max(0, STORY_SPEED / 1.15 - len(plain(text)) / (len(x) / rate))


def split_take(x, rate, lines, words):
    """이어 읽은 녹음을 문장마다 [(소리, 발음이 맞는 정도)]. 못 나누면 None"""
    marks = seams(x, rate, lines, words)
    if marks is None:
        return None
    out = []
    for line, a, b in zip(lines, marks, marks[1:]):
        part = tidy(x[round(a * rate):round(b * rate)], rate)
        if len(part) < rate // 3:
            return None
        out.append((part, match(line, [w for w in words if a <= (w[1] + w[2]) / 2 < b])))
    return out


def quicken(x, rate, text, speed=SPEED, most=1.1):
    """목표보다 느리면 그만큼만 빠르게(많아야 most 배). 음높이는 그대로"""
    k = min(most, speed * len(x) / rate / max(1, len(plain(text))))
    if k < 1.02:
        return x
    raw = sp.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(rate), '-ac', '1', '-i', '-', '-af', f'atempo={k:.3f}', '-f', 'f32le', '-'],
                 input=np.asarray(x, np.float32).tobytes(), stdout=sp.PIPE, check=True, timeout=60).stdout
    return np.frombuffer(raw, np.float32)


def periods(x, rate):
    """0.01초마다 목청이 한 번 떨리는 길이(표본 수). 목청이 울리지 않는 데(ㅅ · ㅎ · 쉼)는 0"""
    step, size, low, high = rate // 100, rate // 40, rate // 450, rate // 120
    loud, n = .12 * np.percentile(np.abs(x), 98), len(x) // step
    y, raw = np.concatenate([np.zeros(size), x, np.zeros(size + high)]), np.zeros(n)
    for i in range(n):
        part = y[i * step + size // 2:][:size + high]   # 가운데가 i * step 근처
        if np.sqrt(np.mean(part[:size] ** 2)) < loud:
            continue
        dot = np.correlate(part, part[:size], 'valid')
        power = np.concatenate([[0], np.cumsum(part ** 2)])
        like = dot[low:high] / np.sqrt(dot[0] * (power[size + low:size + high] - power[low:high]) + 1e-9)
        if like.max() > .7:
            k = int(np.argmax(like > like.max() - .04))   # 비슷하게 맞는 것 가운데 가장 짧은 떨림, 거기서 봉우리까지
            while k + 1 < len(like) and like[k + 1] > like[k]:
                k += 1
            raw[i] = low + k
    out = raw.copy()
    for i in range(n):   # 혼자 튀는 값(한 옥타브 틀린 것)은 둘레의 가운데 값으로, 한두 칸짜리 울림은 버린다
        near = raw[max(0, i - 3):i + 4]
        near = near[near > 0]
        if raw[i]:
            out[i] = 0 if len(near) < 3 else np.median(near) if abs(np.log2(raw[i] / np.median(near))) > .2 else raw[i]
    return out


def shift_pitch(x, rate, semis):
    """높이만 semis 반음 옮긴다. 길이와 음색(포먼트)은 그대로(PSOLA — 떨림 한 번씩을 잘라 간격만 바꿔 다시 놓는다). 따로 깔 프로그램이 없다"""
    x = np.asarray(x, np.float64)
    step, flat, ratio = rate // 100, rate // 200, 2 ** (semis / 12)
    track = periods(x, rate)
    if abs(semis) < .05 or not track.any():
        return x.astype(np.float32)
    at = lambda t: track[min(len(track) - 1, int(t) // step)]
    marks, t = [], 0   # (자리, 떨림 길이, 울리는지)
    while t < len(x):
        p = int(at(t))
        if not p:
            marks.append((t, flat, False))
            t += flat
            continue
        if not marks or not marks[-1][2]:   # 울림이 시작되는 데: 첫 떨림의 가장 큰 자리
            t += int(np.argmax(x[t:t + p]))
        else:                               # 앞 떨림과 가장 닮은 자리
            back, r = marks[-1][0], p // 2
            shape, best = x[max(0, back - r):back + r], None
            for k in range(-p // 6, p // 6 + 1):
                part = x[max(0, t + k - r):t + k + r]
                if len(part) == len(shape):
                    v = float(part @ shape) / np.sqrt(float(part @ part) + 1e-9)
                    best = max(best or (v, k), (v, k))
            t += best[1] if best else 0
        marks.append((t, p, True))
        t += p
    out, weight, i = np.zeros(len(x)), np.zeros(len(x)), 0

    def put(to, mark, reach):
        w = np.hanning(2 * reach + 1)
        a = max(0, reach - mark, reach - to)
        b = min(2 * reach + 1, len(x) - mark + reach, len(x) - to + reach)
        if b > a:
            out[to - reach + a:to - reach + b] += x[mark - reach + a:mark - reach + b] * w[a:b]
            weight[to - reach + a:to - reach + b] += w[a:b]
    while i < len(marks):
        t, p, ring = marks[i]
        if not ring:
            put(t, t, p)
            i += 1
            continue
        j = i
        while j < len(marks) and marks[j][2]:
            j += 1
        spots, to = np.array([m[0] for m in marks[i:j]]), float(t)
        while to <= spots[-1] + 1:
            _, p, _ = marks[i + (k := int(np.argmin(np.abs(spots - to))))]
            put(int(round(to)), int(spots[k]), p)
            to += p / ratio
        i = j
    done = np.where(weight > .05, out / np.maximum(weight, .5), 0)
    return (done * np.sqrt(np.mean(x ** 2) / (np.mean(done ** 2) + 1e-12))).astype(np.float32)


def settle(x, rate, text, tone):
    """고른 문장을 기준 높이 쪽으로 차이의 70%만(많아야 1.5반음) 옮기고 빠르기를 맞춘다. 음색은 그대로"""
    own = pitch(x, rate)
    shift = float(np.clip(.7 * 12 * np.log2(tone / own), -1.5, 1.5)) if tone and own else 0
    return quicken(shift_pitch(x, rate, shift), rate, text, STORY_SPEED, 1.15)
