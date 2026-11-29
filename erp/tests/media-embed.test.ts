import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fitScale, mediaInText, parseMedia } from '../src/lib/mediaEmbed.ts'

test('youtube links of every shape', () => {
  for (const u of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3', 'youtu.be/dQw4w9WgXcQ', 'https://m.youtube.com/shorts/dQw4w9WgXcQ']) {
    const m = parseMedia(u)!
    assert.equal(m.platform, 'youtube'); assert.equal(m.id, 'dQw4w9WgXcQ')
    assert.match(m.embed, /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/)
  }
  assert.equal(parseMedia('https://www.youtube.com/@channel'), null)
})

test('instagram posts and reels', () => {
  assert.equal(parseMedia('https://www.instagram.com/p/CxYz12345ab/?igsh=1')!.embed, 'https://www.instagram.com/p/CxYz12345ab/embed/')
  assert.equal(parseMedia('https://www.instagram.com/reel/CxYz12345ab/')!.embed, 'https://www.instagram.com/reel/CxYz12345ab/embed/')
  assert.equal(parseMedia('https://www.instagram.com/theweekly_magazine/'), null)
})

test('tiktok videos', () => {
  const m = parseMedia('https://www.tiktok.com/@brand/video/7301234567890123456?lang=ko')!
  assert.equal(m.platform, 'tiktok'); assert.match(m.embed, /player\/v1\/7301234567890123456/)
  assert.equal(parseMedia('https://example.com/video/123'), null)
})

test('links in a report, deduplicated', () => {
  const got = mediaInText('| 1 | [영상](https://youtu.be/dQw4w9WgXcQ) | https://www.youtube.com/watch?v=dQw4w9WgXcQ | https://www.tiktok.com/@a/video/7301234567890123456')
  assert.deepEqual(got.map(m => m.platform), ['youtube', 'tiktok'])
})

test('device fits the space without growing', () => {
  assert.equal(fitScale('iphone', 2000, 2000), 1)
  assert.ok(Math.abs(fitScale('mac', 294, 600) - 0.2) < 0.001)
})

import { mergePopular, viewsLabel } from '../src/lib/mediaEmbed.ts'
test('mergePopular: Korea list first, shorts before long videos, research links after, no duplicates', () => {
  const rows = [
    { platform: 'youtube', url: 'https://www.youtube.com/watch?v=AAAAAAAAAAA', title: 'long', channel: 'c', views: 10, is_short: false },
    { platform: 'youtube', url: 'https://www.youtube.com/shorts/BBBBBBBBBBB', title: 'short', channel: 'c', views: 20, is_short: true },
    { platform: 'tiktok', url: 'https://www.tiktok.com/@a/video/1234567890123', title: 't', channel: 'a', views: null, is_short: true },
    { platform: 'instagram', url: 'https://example.com/x', title: 'bad', channel: '', views: null },
  ]
  const out = mergePopular(rows, 'see https://youtu.be/BBBBBBBBBBB and https://www.instagram.com/reel/Cabcdef123/')
  assert.deepEqual(out.map(m => `${m.platform}:${m.id}`), ['youtube:BBBBBBBBBBB', 'tiktok:1234567890123', 'youtube:AAAAAAAAAAA', 'instagram:Cabcdef123'])
  assert.equal(out[0].title, 'short')
})
test('viewsLabel', () => {
  assert.equal(viewsLabel(5400), '5,400')
  assert.equal(viewsLabel(12345678), '1,235만')
  assert.equal(viewsLabel(250000000), '2.5억')
})

import { phoneFeed } from '../src/lib/mediaEmbed.ts'
test('phoneFeed: shorts only when there are any', () => {
  const all = mergePopular([
    { platform: 'youtube', url: 'https://www.youtube.com/watch?v=AAAAAAAAAAA', title: '', channel: '', views: 1, is_short: false },
    { platform: 'youtube', url: 'https://www.youtube.com/shorts/BBBBBBBBBBB', title: '', channel: '', views: 1, is_short: true },
  ], 'https://youtu.be/CCCCCCCCCCC https://www.tiktok.com/@a/video/1234567890123')
  assert.deepEqual(phoneFeed(all, 'youtube').map(m => m.id), ['BBBBBBBBBBB'])
  assert.deepEqual(phoneFeed(all, 'tiktok').map(m => m.id), ['1234567890123'])
  assert.deepEqual(phoneFeed(mergePopular([], 'https://youtu.be/CCCCCCCCCCC'), 'youtube').map(m => m.id), ['CCCCCCCCCCC'])
})

import { oursFeed, EMBED_SANDBOX, OURS_SOURCE } from '../src/lib/mediaEmbed.ts'
test('our own posts stay out of the popular feed and never get a way out', () => {
  const all = mergePopular([
    { platform: 'instagram', url: 'https://www.instagram.com/p/Cabcdef123/', title: 'ours', channel: 'x', views: null, is_short: false, source: OURS_SOURCE, media_url: 'https://cdn.example/a.jpg', media_kind: 'image' },
    { platform: 'instagram', url: 'https://www.instagram.com/reel/Czzzzzz999/', title: 'pop', channel: 'y', views: null, is_short: true, source: '웹 검색' },
  ], '')
  assert.deepEqual(oursFeed(all, 'instagram').map(m => m.id), ['Cabcdef123'])
  assert.deepEqual(oursFeed(all, 'instagram')[0].slides, [{ kind: 'image', url: 'https://cdn.example/a.jpg' }])
  assert.deepEqual(phoneFeed(all, 'instagram').map(m => m.id), ['Czzzzzz999'])
  assert.ok(!/popups|top-navigation/.test(EMBED_SANDBOX))
})

import { oursBlocked } from '../src/lib/mediaEmbed.ts'
test('our reels without a file are left out and counted; photo posts keep every slide', () => {
  const all = mergePopular([
    { platform: 'instagram', url: 'https://www.instagram.com/reel/Cblocked001/', title: '', channel: '', views: null, is_short: true, source: OURS_SOURCE, media_kind: 'video' },
    { platform: 'instagram', url: 'https://www.instagram.com/p/Cslides0002/', title: '', channel: '', views: null, is_short: false, source: OURS_SOURCE, media_url: 'https://cdn.example/1.jpg', media_kind: 'image', media_set: [{ kind: 'image', url: 'https://cdn.example/1.jpg' }, { kind: 'video', url: 'https://cdn.example/2.mp4' }, { kind: 'image', url: 'javascript:alert(1)' }] },
  ], '')
  assert.equal(oursBlocked(all, 'instagram'), 1)
  assert.deepEqual(oursFeed(all, 'instagram').map(m => m.id), ['Cslides0002'])
  assert.deepEqual(oursFeed(all, 'instagram')[0].slides, [{ kind: 'image', url: 'https://cdn.example/1.jpg' }, { kind: 'video', url: 'https://cdn.example/2.mp4' }])
})

test('the mixed feed takes each platform in turn', async () => {
  const { mixedFeed } = await import('../src/lib/mediaEmbed.ts')
  const m = (platform: string, id: string) => ({ platform, id, url: '', embed: '', thumb: null, short: true }) as never
  assert.deepEqual(mixedFeed([m('youtube', 'y1'), m('youtube', 'y2'), m('tiktok', 't1'), m('instagram', 'i1')]).map(x => (x as { id: string }).id), ['y1', 'i1', 't1', 'y2'])
})
