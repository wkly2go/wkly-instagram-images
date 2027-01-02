// 이전 버전의 탭에서도 새 대화, 이어 가기, 추가 의견 요청을 실행할 수 없다.
const headers = {
  'Access-Control-Allow-Origin': 'https://wkly-erp.pages.dev',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
}
Deno.serve((request: Request) => request.method === 'OPTIONS'
  ? new Response(null, { status: 204, headers })
  : new Response(JSON.stringify({ error: '이 기능은 종료됐습니다. 새로고침한 뒤 AI 업무에서 작업을 선택하세요.' }), { status: 410, headers }))
