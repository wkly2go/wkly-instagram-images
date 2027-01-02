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


def two(hand):
    """질문으로 여는 릴스 (form 'two'): 움직이는 그림마다 하나씩"""
    p = dict(form='two', title='응원봉 천이백 개가', place='화면이 됐다고?', outro=True, blocks=[
        dict(role='open', label='', say='콘서트장에서 흔드는 응원봉, 이걸로 화면을 만들 수 있을까요?', shots=[shot(1, 0.5, 2), shot(2, 0.2, 2.5)]),
        dict(role='brand', label='시험 사옥 1층', about='시험로 42', say='요즘 시험 사옥 1층에 가면 볼 수 있는데요. 시험 브랜드가 연 공식 팝업입니다.', shots=[shot(3, 6, 2), shot(5, 1, 2)]),
        dict(role='space', label='', card=dict(kind='number', value='1,200', unit='여 개', name='응원봉'), say='여기 모인 응원봉이 무려 1,200여 개. 14개 팀을 한자리에 모았습니다.', shots=[shot(4, 0, 2), shot(6, 2, 1)]),
        dict(role='space', label='', card=dict(kind='news', press='시험일보', head='응원봉으로 만든 화면'), say='응원봉으로 만든 첫 전시라고 하는데요.', shots=[shot(5, 3, 2)]),
        dict(role='space', label='', card=dict(kind='why'), say='근데 왜 응원봉으로 전시를 열었을까요? 전시로도 즐기게 하겠다는 겁니다.', shots=[shot(1, 4, 2)]),
        dict(role='space', label='', card=dict(kind='turn', **{'from': '공연장', 'to': '전시장'}), say='공연장에서 흔들던 응원봉이 전시장으로 온 거죠.', shots=[shot(6, 0, 3)]),
        dict(role='space', label='', card=dict(kind='steps', steps=[dict(label='영상 재생', icon='screen'), dict(label='응원봉 신호', icon='light'), dict(label='색 바꾸기')]), say='원리는 이렇습니다. 영상이 나오면 신호를 받은 응원봉이 색을 바꾸는 겁니다.', shots=[shot(1, 6, 2)]),
        dict(role='space', label='투명한 돔', about='안에 꽃', say='투명한 돔 안에는 꽃을 넣었습니다.', shots=[shot(2, 0, 2)]),
        dict(role='space', label='', card=dict(kind='when', open='2026-12-15', until='2026-12-27', book='현장 예약'), say='12월 27일까지 열리고요, 현장에서 미리 예약해야 들어갈 수 있습니다.', shots=[shot(3, 9, 3)]),
        dict(role='close', label='', say='여러분은 어느 쪽이 가장 궁금하신가요? 댓글로 알려 주세요.', shots=[shot(4, 1, 2), shot(5, 0, 2)]),
    ])
    if hand:
        p['look'] = dict(mute=['label'], sub=dict(y=1100))
        p['blocks'][1].update(hold=True, texts=[dict(s='더한 글', x=80, y=900, k=1)])
        p['blocks'][7].update(put=dict(note=dict(off=True), sub=dict(off=True)), quiet=True)
        p['blocks'][9]['shots'][0]['sound'] = 'click'
    return p


def hooked():
    """첫 3초 규칙 (hook): 첫 장면이 답까지 말하고 물음표 없이 로고로"""
    p = two(False)
    p['hook'] = 1
    p['blocks'][0].update(say='여의도 크리스마스, 예약 못 하셨나요? 현장에서 QR 코드로 대기하면 됩니다.')
    p['blocks'][0]['shots'][0]['seconds'] = 2.5
    return p


def series():
    """시리즈 릴스 (series): 이름표 없이, 단계는 한 장면에 하나씩"""
    step = lambda n, label: dict(kind='steps', steps=[dict(label=label)], **({'from': n} if n > 1 else {}))
    return dict(form='two', series='tips', title='줄 서지 않고', place='들어가는 법', outro=True, blocks=[
        dict(role='open', label='', say='시험 팝업, 줄 서지 않고 들어가는 방법입니다.', shots=[shot(1, 0.5, 2)]),
        dict(role='brand', label='', card=step(1, '기계 찾기'), top=['먼저 입구로', '가 보세요'], say='입구 옆에서 접수 기계를 찾습니다.', shots=[shot(3, 6, 2)]),
        dict(role='space', label='', card=step(2, '번호 넣기'), say='번호 넣기까지 하면 순서를 알려 줍니다.', shots=[shot(5, 1, 2)]),
        dict(role='space', label='', card=dict(kind='steps', steps=[dict(label='구경하기'), dict(label='돌아오기')], **{'from': 3}), here=dict(x=500, y=1200, k=1), say='근처를 구경하기 좋고, 알림이 오면 돌아오기만 하면 됩니다.', shots=[shot(6, 0, 3)]),
        dict(role='close', label='', say='이번 주말에 한번 해 보세요.', shots=[shot(4, 1, 2)]),
    ])


def cornered(p):
    """로고만 나오는 화면 없이 (corner)"""
    return dict(p, corner=1)


def trace(plan, voices):
    raw = copy.deepcopy(plan)
    for b in raw['blocks']:
        for s in b['shots']:
            s['clip'] -= 1
    blocks, total = make.timeline(raw, voices, LENGTHS)
    out = []
    for b in blocks:
        note = [b['name']['at'], b['name']['end']] if b.get('name') else [b['note'].start, b['note'].end] if b['note'] else None
        card = b.get('card') and [b['card'][k] for k in ('at', 'end', 'first', 'second')]
        out.append(dict(start=b['start'], end=b['end'], voice=b['voice_at'], click=b['click'], note=note, **(dict(card=card or None, ask=b['ask'], stop=b['stop']) if 'ask' in b else {}),
                        leave=b['intro'].leave if b['intro'] else None, cuts=[[s['at'], s['frames'], round(s['start'], 4), round(s['speed'], 4), s['push']] for s in b['shots']],
                        says=[['\n'.join(s['text']), s['at'], s['end']] if isinstance(s, dict) else [s.text, s.start, s.end] for s in b['says']]))
    for b, t, v in zip(plan['blocks'], blocks, voices):
        if v is not None:
            b['heard'] = dict(say=b['say'], take=0, at=0, **t['heard'])
    at, clips = 0, []
    for d in LENGTHS:
        clips.append(dict(at=at, seconds=d))
        at += d
    plan['proxy'] = dict(path='x', made='', clips=clips)
    return dict(plan=plan, total=total, blocks=out, sounds=(make.two if plan.get('form') else make).cues(blocks, total, (plan.get('look') or {}).get('mute') or ()))


none = [None] * 5
said = [voice(s, i) for i, s in enumerate((6.2, 4.9, 3.1, 6.4, 5.3))]
cases = dict(base=trace(copy.deepcopy(BASE), none), voiced=trace(copy.deepcopy(BASE), said), edited=trace(edited(), none), both=trace(edited(), said),
             two=trace(two(False), [None] * 10), two_voiced=trace(two(True), [voice(s, 20 + i) for i, s in enumerate((4.1, 5.8, 5.2, 3.0, 5.4, 3.6, 5.6, 2.9, 5.1, 4.4))]),
             two_hook=trace(hooked(), [None] * 10), series=trace(series(), none), series_voiced=trace(series(), [voice(s, 40 + i) for i, s in enumerate((3.9, 2.8, 3.3, 4.6, 2.2))]),
             series_corner=trace(cornered(series()), none), hook_corner=trace(cornered(hooked()), [None] * 10))
Path(__file__).with_suffix('.json').write_text(json.dumps(cases, ensure_ascii=False, separators=(',', ':')))
print({k: v['total'] for k, v in cases.items()})
