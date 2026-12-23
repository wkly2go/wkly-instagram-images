"""편집 화면(src/lib/studio/reelEdit.ts)의 시간표가 완성본(tools/video-worker/reel/make.py)과 같은지 견줄 본보기를 만든다.
make.py 의 시간 계산을 바꿨으면 다시 만들 것:  cd erp/tools/video-worker && python3 ../../tests/fixtures/reel-timeline.py"""
import copy
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, '.')
from reel import make, sound, words  # noqa: E402



class Subtitle(words.Subtitle):
    def __init__(self, text, *rest):
        super().__init__(text, *rest)
        self.text = text[:-1] if text[-1] in '.,' else text


words.Subtitle = Subtitle
LENGTHS = [9.0, 3.2, 12.5, 1.4, 7.0, 6.1]


def shot(clip, start, seconds, **more):
    return dict(clip=clip, start=start, seconds=seconds, people=True, **more)


BASE = dict(place='시험 브랜드 · 시험 건물 1층', title='시험 팝업', outro=True, blocks=[
    dict(role='open', label='', say='더위클리 왓츠 아이템! 오늘은 시험 건물에 새로 열린 시험 브랜드 팝업에 왔어요.', shots=[shot(1, 0.5, 2), shot(2, 0.2, 2.5), shot(3, 1, 2)]),
    dict(role='brand', label='시험 브랜드', say='시험 브랜드는 2019년에 시작했고, 굿즈를 직접 만들어요.', shots=[shot(3, 6, 2), shot(5, 1, 2)], point=dict(shot=1, x=.5, y=.5)),
    dict(role='space', label='비디오 월', say='들어가면 벽 한 면이 전부 화면이에요.', shots=[shot(4, 0, 2), shot(6, 2, 1)], point=dict(shot=0, x=.4, y=.6)),
    dict(role='space', label='육각 단상', say='가운데 단상은 한 바퀴 돌면서 봐야 전체가 보여요. 층마다 높이가 다르거든요!', shots=[shot(5, 3, 2), shot(1, 4, 2), shot(6, 0, 3)], point=dict(shot=2, x=.95, y=.2)),
    dict(role='close', label='', say='12월 27일까지 열려요. 팔로우하고 다음 소식도 받아 보세요.', facts=[['기간', '12.15 – 12.27'], ['운영', '12:00 – 20:00']], shots=[shot(2, 0, 2), shot(3, 9, 3)]),
])


def edited():
    p = copy.deepcopy(BASE)
    p['look'] = dict(logo=dict(x=600, y=200, k=1.3), note=dict(x=90, y=500, k=.9), sub=dict(y=1300, k=1.2), mute=['title', 'logo'])
    b = p['blocks']
    b[0].update(put=dict(note=dict(k=1.1)))
    b[0]['shots'][1]['sound'] = 'move'
    b[1].update(quiet=True)
    b[2].update(hold=True, texts=[dict(s='더한 글', x=80, y=900, k=1.2)])
    b[2]['shots'][0]['seconds'], b[2]['shots'][1]['seconds'] = .8, 2.4
    b[3].update(put=dict(note=dict(off=True), sub=dict(off=True)))
    b[3]['point'] = dict(shot=1, x=.95, y=.2, hand=True)
    b[4].update(hold=True)
    return p


def voice(seconds, seed):
    """말소리 흉내: 낱말마다 소리가 있고 사이가 비는 잡음"""
    rng, n = np.random.default_rng(seed), int(seconds * sound.RATE)
    wave, step = rng.normal(0, .2, n).astype(np.float32), int(.42 * sound.RATE)
    for at in range(step, n, step):
        wave[at:at + int(.09 * sound.RATE)] *= .001
    return wave


def trace(plan, voices):
    raw = copy.deepcopy(plan)
    for b in raw['blocks']:
        for s in b['shots']:
            s['clip'] -= 1
    blocks, total = make.timeline(raw, voices, LENGTHS)
    out = []
    for b in blocks:
        out.append(dict(start=b['start'], end=b['end'], voice=b['voice_at'], click=b['click'], note=[b['note'].start, b['note'].end] if b['note'] else None,
                        leave=b['intro'].leave if b['intro'] else None, cuts=[[s['at'], s['frames'], round(s['start'], 4), round(s['speed'], 4), s['push']] for s in b['shots']],
                        says=[[s.text, s.start, s.end] for s in b['says']]))
    for b, t, v in zip(plan['blocks'], blocks, voices):
        if v is not None:
            b['heard'] = dict(say=b['say'], take=0, at=0, **t['heard'])
    at, clips = 0, []
    for d in LENGTHS:
        clips.append(dict(at=at, seconds=d))
        at += d
    plan['proxy'] = dict(path='x', made='', clips=clips)
    return dict(plan=plan, total=total, blocks=out, sounds=make.cues(blocks, total, (plan.get('look') or {}).get('mute') or ()))


none = [None] * 5
said = [voice(s, i) for i, s in enumerate((6.2, 4.9, 3.1, 6.4, 5.3))]
cases = dict(base=trace(copy.deepcopy(BASE), none), voiced=trace(copy.deepcopy(BASE), said), edited=trace(edited(), none), both=trace(edited(), said))
Path(__file__).with_suffix('.json').write_text(json.dumps(cases, ensure_ascii=False, separators=(',', ':')))
print({k: v['total'] for k, v in cases.items()})
