"""소리: 직접 만든 배경음 · 컷 소리 · 타자 소리 · 목소리 섞기 (외부 음원 없음)"""
import numpy as np
from scipy import signal
from scipy.io import wavfile

RATE = 48000
SAMPLE = RATE // 30
TAU = 2 * np.pi


def clock(sec):
    return np.arange(round(sec * RATE)) / RATE


def hz(note):
    return 440 * 2 ** ((note - 69) / 12)


class Desk:
    def __init__(self, frames, seed=2612):
        self.out = np.zeros((frames * SAMPLE, 2), np.float32)
        self.rng = np.random.default_rng(seed)

    def noise(self, t, lo, hi):
        return signal.sosfilt(signal.butter(2, (lo, hi), btype='bandpass', fs=RATE, output='sos'), self.rng.normal(size=len(t)))

    def put(self, frame, wave, gain, pan=0.0):
        a = round(frame * SAMPLE)
        cut = max(0, -a)
        a, wave = max(0, a), wave[cut:]
        n = min(len(wave), len(self.out) - a)
        if n > 0:
            self.out[a:a + n] += (wave[:n, None] * gain * np.sqrt([1 - pan, 1 + pan])).astype(np.float32)


# 네 마디씩 도는 밝은 진행
CHORDS = [(33, (57, 61, 64, 68)), (30, (57, 61, 64, 66)), (38, (57, 61, 66, 69)), (40, (56, 59, 64, 66))]
LEAD = [(.5, 73), (1.5, 76), (2, 81), (3.5, 76), (4, 78), (5, 73), (6.5, 69), (8, 71), (9.5, 74), (11, 78), (12.5, 76), (14, 73), (15.5, 71)]


def music(frames, fpb, opening, ending):
    desk = Desk(frames)
    beats = frames // fpb
    for beat in range(beats):
        at = beat * fpb
        quiet = beat >= ending
        bar = beat // 4
        root, chord = CHORDS[bar % 4]
        if beat % 4 == 0:
            for offset, vel in ((0, 1), (1.5, .55), (2.75, .6)):
                if beat + offset >= beats:
                    continue
                t = clock(1.3 if not offset else .7)
                for j, note in enumerate(chord):
                    x = TAU * hz(note) * t
                    tone = np.sin(x + (np.exp(-8 * t) + .12) * np.sin(2.005 * x)) * np.exp(-2.4 * t) * (1 - np.exp(-200 * t)) * np.minimum(1, (t[-1] - t) * 15)
                    desk.put(at + (offset + j * .014) * fpb, tone, .06 * vel, (j - 1.5) * .3)
            for offset, length, up in ((0, .6, 0), (1.5, .2, 12), (2.5, .36, 0), (3.5, .2, 7)):
                t = clock(length)
                x = TAU * hz(root + up) * t
                desk.put(at + offset * fpb, (np.sin(x) + .28 * np.sin(2 * x)) * (1 - np.exp(-90 * t)) * np.exp(-2 * t) * np.minimum(1, (length - t) * 24), .2)
        if beat < opening or quiet:
            continue
        if beat % 2 == 0:
            t = clock(.34)
            desk.put(at, np.sin(TAU * (50 * t + 110 * (1 - np.exp(-33 * t)) / 33)) * np.exp(-12 * t), .5)
        else:
            t = clock(.2)
            desk.put(at, desk.noise(t, 1000, 7000) * np.exp(-24 * t) + .4 * np.sin(TAU * 190 * t) * np.exp(-36 * t), .12)
        for offset, vel in ((0, .022), (.5, .055)):
            t = clock(.09)
            desk.put(at + offset * fpb, desk.noise(t, 7000, 14000) * np.exp(-50 * t), vel, .25)
    for beat, note in ((b + 16 * k, n) for k in range(beats // 16 + 1) for b, n in LEAD):
        if beat < ending:
            t = clock(1.2)
            x = TAU * hz(note) * t
            desk.put(beat * fpb, (np.sin(x + .7 * np.exp(-9 * t) * np.sin(2.02 * x)) + .3 * np.sin(2.005 * x) * np.exp(-3 * t)) * np.exp(-4 * t) * (1 - np.exp(-900 * t)), .05, .2)
    return desk.out


def whoosh(desk, frame, side):
    t = clock(.36)
    env = np.exp(-.5 * ((t - .2) / .07) ** 2)
    low, high = desk.noise(t, 300, 1400), desk.noise(t, 1800, 7000)
    desk.put(frame - 6, (low * (1 - t / .36) + high * t / .36) * env, .55, side * .5)


def knock(desk, frame, note, strong):
    t = clock(.24)
    body = np.sin(TAU * (hz(note) / 4 * t + 2.1 * (1 - np.exp(-90 * t)))) * np.exp(-26 * t)
    click = desk.noise(t, 1500, 8000) * np.exp(-260 * t)
    tone = np.sin(TAU * hz(note) * t) * np.exp(-24 * t) * (1 - np.exp(-1500 * t))
    desk.put(frame, .8 * body + .5 * click + .4 * tone, .34 if strong else .15)


def stamp(desk, frame):
    """도장: 낮고 짧은 쿵"""
    t = clock(.4)
    desk.put(frame, np.sin(TAU * (48 * t + 100 * (1 - np.exp(-30 * t)) / 30)) * np.exp(-9 * t) + .35 * desk.noise(t, 600, 5000) * np.exp(-60 * t), .5)


def pop(desk, frame, i):
    """큰 글자가 튀어나오는 소리: 위로 휘는 짧은 뽁"""
    t = clock(.13)
    desk.put(frame - 1, np.sin(TAU * (420 + 60 * (i % 4)) * (t + 2.6 * t * t)) * np.exp(-30 * t) * (1 - np.exp(-900 * t)), .2, (i % 3 - 1) * .2)


def master_voice(x):
    """목소리 다듬기: 낮은 울림 없애기 · 또렷함 · 크기 고르게"""
    x = signal.sosfiltfilt(signal.butter(2, 85, 'highpass', fs=RATE, output='sos'), x)
    x = x + .14 * signal.sosfilt(signal.butter(2, (1800, 4600), 'bandpass', fs=RATE, output='sos'), x)
    env = np.sqrt(np.maximum(signal.sosfiltfilt(signal.butter(1, 9, fs=RATE, output='sos'), x * x), 1e-9))
    x = x / np.maximum(env / np.percentile(env, 90), .25) ** .4
    env = np.sqrt(np.maximum(signal.sosfiltfilt(signal.butter(1, 9, fs=RATE, output='sos'), x * x), 1e-9))
    x = np.tanh(x * .17 / max(.002, np.percentile(env, 88)))
    edge = min(400, len(x) // 4)
    x[:edge] *= np.linspace(0, 1, edge)
    x[-edge:] *= np.linspace(1, 0, edge)
    return x.astype(np.float32)


def load(path, ready=False):
    """ready: 편집실에서 이미 다듬은 목소리"""
    rate, x = wavfile.read(path)
    x = x.astype(np.float32) / (32768 if x.dtype == np.int16 else 1)
    if x.ndim > 1:
        x = x.mean(axis=1)
    if rate != RATE:
        g = np.gcd(rate, RATE)
        x = signal.resample_poly(x, RATE // g, rate // g)
    loud = np.flatnonzero(np.abs(x) > .012 * max(1e-6, np.abs(x).max()) + .002)
    if not len(loud):
        raise ValueError('목소리 파일이 비어 있습니다.')
    x = x[max(0, loud[0] - 900):loud[-1] + 2600]
    return x.astype(np.float32) if ready else master_voice(x)


def mix(path, frames, bed, effects, voices):
    """voices: [(시작 프레임, 파형)]. 말하는 동안 배경음과 효과음을 낮춘다"""
    words = np.zeros(frames * SAMPLE, np.float32)
    duck = np.ones(frames * SAMPLE, np.float32)
    for start, wave in voices:
        a = start * SAMPLE
        n = min(len(wave), len(words) - a)
        words[a:a + n] += wave[:n]
        lo, hi = max(0, a - 7000), min(len(words), a + n + 14000)
        duck[lo:hi] = np.minimum(duck[lo:hi], np.interp(np.arange(lo, hi), [lo, a, a + n, hi], [1, .3, .3, 1]))
    out = effects * (.55 + .45 * duck[:, None])
    if bed is not None:
        out = out + bed * duck[:, None] * (.85 if voices else 1.1)
    out = out + words[:, None] * 1.4
    fade = RATE // 3
    out[-fade:] *= np.linspace(1, 0, fade)[:, None]
    out = np.tanh(out * 1.1)
    wavfile.write(path, RATE, (np.clip(out, -.999, .999) * 32767).astype(np.int16))
