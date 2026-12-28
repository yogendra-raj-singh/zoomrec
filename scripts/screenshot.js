// Dev utility: captures the UI into docs/screenshot.png for the README.
// Usage: npm run screenshot
const { app, BrowserWindow, ipcMain } = require('electron')
const path = require('path')
const fs = require('fs')

const outPath = path.join(__dirname, '..', 'docs', 'screenshot.png')

ipcMain.on('zoomrec:is-selftest', (e) => { e.returnValue = false })
ipcMain.handle('zoomrec:sources', async () => ([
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
ipcMain.handle('zoomrec:has-ffmpeg', () => true)
ipcMain.handle('zoomrec:get-videos-dir', () => 'C:\\Users\\you\\Videos\\ZoomRec')
ipcMain.handle('zoomrec:display-info', () => ({ bounds: { x: 0, y: 0, width: 1920, height: 1200 }, scaleFactor: 1, id: 1, size: { width: 1920, height: 1200 } }))
ipcMain.handle('zoomrec:set-shortcuts', () => ({ ok: true }))

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1180,
    height: 780,
    show: false,
    backgroundColor: '#0b0e14',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'electron', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  await win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  await new Promise((r) => setTimeout(r, 1200))
  const img = await win.webContents.capturePage()
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, img.toPNG())
  console.log('saved ' + outPath)
  app.quit()
})
