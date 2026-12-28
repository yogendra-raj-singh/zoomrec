const { app, BrowserWindow } = require('electron')
const fs = require('fs')
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1440, height: 1000, show: true,
    backgroundColor: '#F2EEE6',
    webPreferences: { offscreen: false },
  })
  await win.loadURL('http://localhost:8099/index.html')
  win.webContents.on('console-message', (e, lvl, m) => console.log('console:', m)); await new Promise(r => setTimeout(r, 1800))
  const shots = [
    ['top', 0],
    ['wide', 900],
    ['mid', 1900],
    ['dark', 2900],
    ['tail', 4200],
  ]
  for (const [name, y] of shots) {
    await win.webContents.executeJavaScript('window.scrollTo(0, ' + y + ')')
    await new Promise(r => setTimeout(r, 500))
    const img = await win.webContents.capturePage()
    fs.writeFileSync('C:/Users/sunil/punchreel/docs/preview-' + name + '.png', img.toPNG())
    console.log('saved preview-' + name)
  }
  app.quit()
})
