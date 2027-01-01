/** 구독 주소를 구글 캘린더에 한 번에 추가하는 링크 */
export const googleSubscribeLink = (feed: string, account?: string) => `https://calendar.google.com/calendar/r?${account ? `authuser=${encodeURIComponent(account)}&` : ''}cid=${encodeURIComponent(feed.replace(/^https:/, 'webcal:'))}`
