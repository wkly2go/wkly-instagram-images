"""소리: 직접 만든 배경음과 효과음 · 목소리 섞기 (외부 음원 없음)"""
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
    def __init__(self, frames):
        self.out = np.zeros((frames * SAMPLE, 2), np.float32)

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


def music(frames, fpb=13):
    """말 뒤에 깔리는 밝은 배경음. 북 없이 가벼운 셰이커로만 박자를 준다"""
    desk = Desk(frames)
    shaker = hiss(.07, 5200, 11000) * np.exp(-60 * clock(.07))
    beats = frames // fpb
    for beat in range(beats):
        at = beat * fpb
        bar = beat // 4
        root, chord = CHORDS[bar % 4]
        desk.put(at + fpb / 2, shaker, .05, .25)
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
    for beat, note in ((b + 16 * k, n) for k in range(beats // 16 + 1) for b, n in LEAD):
        if beat < beats:
            t = clock(1.2)
            x = TAU * hz(note) * t
            desk.put(beat * fpb, (np.sin(x + .7 * np.exp(-9 * t) * np.sin(2.02 * x)) + .3 * np.sin(2.005 * x) * np.exp(-3 * t)) * np.exp(-4 * t) * (1 - np.exp(-900 * t)), .06, .2)
    return desk.out


def hiss(sec, low, high):
    """바람 같은 잡음 (늘 같은 소리)"""
    x = np.random.default_rng(7).standard_normal(round(sec * RATE))
    x = signal.sosfilt(signal.butter(2, (low, high), 'bandpass', fs=RATE, output='sos'), x)
    return x / np.abs(x).max()


def pluck(note, sec=.35):
    """맑은 실로폰 같은 한 음"""
    t = clock(sec)
    x = TAU * hz(note) * t
    return (np.sin(x) * np.exp(-11 * t) + .35 * np.sin(3.01 * x) * np.exp(-26 * t)) * (1 - np.exp(-1500 * t)) * np.minimum(1, (sec - t) * 40)


def swish(sec):
    """휙 지나가는 소리: 가운데에서 가장 크다"""
    t = np.linspace(0, 1, round(sec * RATE))
    return hiss(sec, 700, 5200) * np.sin(np.pi * t ** .7) ** 2


def effects(frames, cues):
    """움직이는 그림에 붙는 효과음. cues: [(프레임, 'letter0'~'letter4' | 'move' | 'title' | 'label' | 'end')]"""
    desk = Desk(frames)
    for at, kind in cues:
        if kind.startswith('letter'):
            i = int(kind[6:])
            desk.put(at, pluck((69, 73, 76, 81, 88)[i]), .2, (i - 2) * .2)
        elif kind == 'move':
            desk.put(at, swish(.45), .32, -.2)
        elif kind == 'title':
            for k, note in enumerate((76, 81)):
                desk.put(at + k * 2.5, pluck(note), .23, -.3)
        elif kind == 'label':
            for k, note in enumerate((81, 85)):
                desk.put(at + k * 2, pluck(note, .25), .25, -.3)
        elif kind == 'end':
            desk.put(at - 4, swish(.5), .28)
            for k, note in enumerate((69, 73, 76, 81)):
                desk.put(at + 5 + k * 2.5, pluck(note, .9), .17, (k - 1.5) * .25)
    return desk.out


def master_voice(x):
    """목소리 다듬기: 낮은 울림 없애기 · 또렷함 · 크기 고르게"""
    x = signal.sosfiltfilt(signal.butter(2, 85, 'highpass', fs=RATE, output='sos'), x)
    x = x + .22 * signal.sosfilt(signal.butter(2, (2000, 7000), 'bandpass', fs=RATE, output='sos'), x)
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


def mix(path, frames, bed, voices, hits=None):
    """voices: [(시작 프레임, 파형)]. 말하는 동안 배경음은 많이, 효과음(hits)은 조금 낮춘다"""
    out = np.zeros((frames * SAMPLE, 2), np.float32)
    words, duck = np.zeros(len(out), np.float32), np.ones(len(out), np.float32)
    for start, wave in voices:
        a = round(start * SAMPLE)
        n = min(len(wave), len(words) - a)
        words[a:a + n] += wave[:n]
        lo, hi = max(0, a - 7000), min(len(words), a + n + 20000)
        duck[lo:hi] = np.minimum(duck[lo:hi], np.interp(np.arange(lo, hi), [lo, a, a + n, hi], [1, .3, .3, 1]))
    if bed is not None:
        out += bed * duck[:, None] * (.6 if voices else 1.1)
    if hits is not None:
        out += hits * (.35 + .65 * duck[:, None])
    out += words[:, None] * 1.4
    fade = RATE // 2
    out[-fade:] *= np.linspace(1, 0, fade)[:, None]
    wavfile.write(path, RATE, (np.clip(np.tanh(out * 1.1), -.999, .999) * 32767).astype(np.int16))
