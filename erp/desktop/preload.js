// 인트라넷 화면에 PC 프로그램 기능을 알려 줌 (window.wklyDesktop). 인트라넷 주소에서만
const { contextBridge, ipcRenderer } = require('electron')

const info = ipcRenderer.sendSync('app-info')
if (location.origin === info.origin) {
  contextBridge.exposeInMainWorld('wklyDesktop', {
    version: info.version,
    platform: info.platform,
    /** 이 컴퓨터의 기기 ID (회사 PC 출근 확인) */
    deviceId: info.deviceId,
    setAuth: loggedIn => ipcRenderer.send('auth-state', !!loggedIn),
    /** v1.30+: 내 비서가 이 PC 를 보고 · 읽고 · 여는 요청 (PC 에서 허용을 물음) */
    pcRun: cmd => ipcRenderer.invoke('pc-run', cmd),
    /** v1.31+: 인쇄 창 없이 기본 프린터로 바로 출력 (비서의 출력 · 문서 HTML 또는 PDF · 사진) */
    printNow: job => ipcRenderer.invoke('print-now', job),
    /** 오른쪽 검색 창: 인트라넷 화면 안 지정한 칸(rect, CSS 픽셀)에 웹 페이지(구글 등)를 띄움 */
    searchOpen: (url, rect) => ipcRenderer.send('search-open', { url: String(url), rect }),
    searchBounds: rect => ipcRenderer.send('search-bounds', rect),
    searchNav: action => ipcRenderer.send('search-nav', String(action)),
    searchClose: () => ipcRenderer.send('search-close'),
    /** v1.5+: 검색 칸 글자 배율 (0.5 ~ 1.5) */
    searchZoom: z => ipcRenderer.send('search-zoom', Number(z)),
    /** v1.4+: PC 프로그램 새 버전을 받아 두었는지 · 지금 다시 시작해 설치 */
    updateState: () => ipcRenderer.sendSync('update-query'),
    onUpdate: cb => {
      const handler = (_e, st) => cb(st)
      ipcRenderer.on('update-state', handler)
      return () => ipcRenderer.removeListener('update-state', handler)
    },
    installUpdate: () => ipcRenderer.send('update-install'),
    onLock: cb => {
      const handler = () => cb()
      ipcRenderer.on('lock', handler)
      return () => ipcRenderer.removeListener('lock', handler)
    },
  })
}
