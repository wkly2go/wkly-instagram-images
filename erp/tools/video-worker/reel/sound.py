"""소리: 직접 만든 효과음 · 목소리 섞기 (배경음악 · 외부 음원 없음)"""
import numpy as np
from scipy import signal
from scipy.io import wavfile

RATE = 48000
SAMPLE = RATE // 30
TAU = 2 * np.pi
CHIME = 17.4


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


def tick(note, sec=.045):
    """마우스 단추 소리 하나: 딱 하는 잡음에 짧은 통 울림"""
    t = clock(sec)
    x = hiss(sec, 1800, 9000) * np.exp(-190 * t) + .55 * np.sin(TAU * hz(note) * t) * np.exp(-130 * t)
    return x / np.abs(x).max() * np.minimum(1, (sec - t) * 200)


def wood(note, sec=.5):
    """통통 튀는 나무 실로폰"""
    t, f = clock(sec), hz(note)
    x = np.sin(TAU * f * t) * np.exp(-9 * t) + .38 * np.sin(TAU * 3.93 * f * t) * np.exp(-34 * t) + .12 * np.sin(TAU * 9.2 * f * t) * np.exp(-80 * t)
    return x * (1 - np.exp(-2500 * t)) * np.minimum(1, (sec - t) * 20)


def bell(note, sec=1.1):
    """맑은 종"""
    t, f = clock(sec), hz(note)
    x = np.sin(TAU * f * t) * np.exp(-4.5 * t) + .4 * np.sin(TAU * 2.756 * f * t) * np.exp(-9 * t) + .18 * np.sin(TAU * 5.4 * f * t) * np.exp(-20 * t)
    return x * (1 - np.exp(-2500 * t)) * np.minimum(1, (sec - t) * 8)


def chime(desk, at, gain=.35):
    """로고 소리: 또르르 올라가 딩. at 에서 시작해 17프레임 뒤에 큰 음이 난다"""
    for i, note in enumerate((76, 81, 85, 88)):
        desk.put(at + 3 + i * 3.3, wood(note), .5 * gain, (i - 1.5) * .25)
    for note, g in ((69, .3), (81, .3), (85, .24), (93, .3)):
        desk.put(at + CHIME, wood(note, .7), g * gain)
    desk.put(at + CHIME, bell(93), .2 * gain, .2)
    desk.put(at + CHIME + 3, bell(100, .8), .09 * gain, -.3)


def effects(frames, cues):
    """움직이는 그림에 붙는 효과음. cues: [(프레임, 'letter0'~'letter4' | 'move' | 'title' | 'label' | 'click' | 'end' | 'chime' | 'finish')]"""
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
        elif kind == 'click':
            # 누르고 떼는 두 소리. 말하는 가운데 묻히지 않게 다른 효과음보다 크게
            desk.put(at, tick(88), 1.9)
            desk.put(at + 2.6, tick(93), 1.2)
        elif kind in ('chime', 'finish'):
            chime(desk, at)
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


def mix(path, frames, voices, hits):
    """voices: [(시작 프레임, 파형)]. 말하는 동안 효과음(hits)은 조금 낮춘다"""
    out = np.zeros((frames * SAMPLE, 2), np.float32)
    words, duck = np.zeros(len(out), np.float32), np.ones(len(out), np.float32)
    for start, wave in voices:
        a = round(start * SAMPLE)
        n = min(len(wave), len(words) - a)
        words[a:a + n] += wave[:n]
        lo, hi = max(0, a - 7000), min(len(words), a + n + 20000)
        duck[lo:hi] = np.minimum(duck[lo:hi], np.interp(np.arange(lo, hi), [lo, a, a + n, hi], [1, .3, .3, 1]))
    out += hits * (.35 + .65 * duck[:, None])
    out += words[:, None] * 1.4
    fade = RATE // 2
    out[-fade:] *= np.linspace(1, 0, fade)[:, None]
    wavfile.write(path, RATE, (np.clip(np.tanh(out * 1.1), -.999, .999) * 32767).astype(np.int16))
