// The visitor demo is entirely local. No employee service is mounted here.
export function onRequest(){
 return new Response(null,{status:404,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}})
}
