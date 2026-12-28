// Dev utility: captures the UI tabs into docs/ and site/img/ for README + website.
// Usage: npm run screenshot
const { app, BrowserWindow, ipcMain } = require('electron')
const path = require('path')
const fs = require('fs')

const root = path.join(__dirname, '..')
const outDirs = [path.join(root, 'docs'), path.join(root, 'site', 'img')]

ipcMain.on('punchreel:is-selftest', (e) => { e.returnValue = false })
ipcMain.handle('punchreel:sources', async () => ([
  {
    id: 'display:1',
    displayId: 1,
    displayIndex: 0,
    sourceId: 'screen:0:0',
    name: 'Entire screen',
    kind: 'screen',
    resolution: '1920×1200',
    thumbnail: null,
    displayBounds: { x: 0, y: 0, width: 1920, height: 1200 },
    scaleFactor: 1,
    primary: true,
  },
]))
ipcMain.handle('punchreel:has-ffmpeg', () => true)
ipcMain.handle('punchreel:get-videos-dir', () => 'C:\\Users\\you\\Videos\\PunchReel')
ipcMain.handle('punchreel:display-info', () => ({ bounds: { x: 0, y: 0, width: 1920, height: 1200 }, scaleFactor: 1, id: 1, size: { width: 1920, height: 1200 } }))
ipcMain.handle('punchreel:set-shortcuts', () => ({ ok: true }))

const TABS = [
  ['capture', 'Capture', null],
  ['camera', 'Camera', null],
  ['media', 'Media', null],
  ['output', 'Output', null],
  ['style', 'Style', null],
]

async function clickTab(win, label) {
  await win.webContents.executeJavaScript(`
    (() => {
      const b = [...document.querySelectorAll('button')].find(el => el.textContent.trim() === ${JSON.stringify(label)})
      if (b) b.click()
      return !!b
    })()
  `)
  await new Promise((r) => setTimeout(r, 350))
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1180,
    height: 780,
    show: false,
    backgroundColor: '#0b0e14',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(root, 'electron', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  await win.loadFile(path.join(root, 'dist', 'index.html'))
  await new Promise((r) => setTimeout(r, 1200))

  for (const [id, label] of TABS) {
    await clickTab(win, label)
    const img = await win.webContents.capturePage()
    for (const dir of outDirs) {
      fs.mkdirSync(dir, { recursive: true })
      const p = id === 'capture' && dir.endsWith('docs')
        ? path.join(dir, 'screenshot.png')
        : path.join(dir, `shot-${id}.png`)
      fs.writeFileSync(p, img.toPNG())
      console.log('saved ' + p)
    }
  }
  app.quit()
})
