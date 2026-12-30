// 메일 글 속 예시 이미지 자리 (2026-12-30 대표 '예시 이미지만 추가로 넣고'). 글에는 이 한 줄만 두고, 섭외 화면과 나가는 메일이 같은 파일을 보여 준다
//  이미 게시한 우리 콘텐츠만 쓸 것(게시 전 시안을 다른 브랜드에 보내지 않는다)
export const EXAMPLE_MARK = '[[예시 이미지]]'
export const EXAMPLE_IMAGE = '/letter/outreach-example.jpg'
export const EXAMPLE_ALT = '더위클리 인터뷰 콘텐츠 예시'
/** 그 자리가 글에 한 줄로 있는가 */
export const hasExample = (body: string) => body.split('\n').some(t => t.trim() === EXAMPLE_MARK)
