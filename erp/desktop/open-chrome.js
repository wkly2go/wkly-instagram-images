// Open web links in Google Chrome (CEO request 2026-12-19: "링크를 크롬으로 열 수 있게").
// Falls back to the system default browser when Chrome is not installed or fails to start.
const { shell } = require('electron')
const { execFile, spawn } = require('child_process')
const fs = require('fs')
const path = require('path')

const isWeb = url => /^https?:\/\//i.test(String(url || ''))

function winChrome() {
  const roots = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean)
  for (const r of roots) {
    const p = path.join(r, 'Google', 'Chrome', 'Application', 'chrome.exe')
    if (fs.existsSync(p)) return p
  }
  return null
}

function fallback(url) {
  return shell.openExternal(url).catch(() => {})
}

/** Open a link: http(s) in Chrome, anything else (mailto, webcal) with the system handler. */
function openLink(url) {
  url = String(url || '')
  if (!isWeb(url)) return fallback(url)
  return new Promise(resolve => {
    if (process.platform === 'darwin') {
      execFile('open', ['-a', 'Google Chrome', url], err => resolve(err ? fallback(url) : undefined))
      return
    }
    if (process.platform === 'win32') {
      const exe = winChrome()
      if (!exe) return resolve(fallback(url))
      try {
        const child = spawn(exe, [url], { detached: true, stdio: 'ignore' })
        child.on('error', () => resolve(fallback(url)))
        child.unref()
        resolve()
      } catch { resolve(fallback(url)) }
      return
    }
    execFile('google-chrome', [url], err => resolve(err ? fallback(url) : undefined))
  })
}

module.exports = { openLink, isWeb }
