// 효과 버전 /w/<서명>/<파일> — 회사 자료실의 .web.zip 에서 파일 하나를 꺼내 준다 (규칙 · 보안은 src/lib/webDeck.ts)
import { deckResponse } from '../../src/lib/webDeck'

export const onRequest = ({ request }: { request: Request }): Promise<Response> => deckResponse(request)
