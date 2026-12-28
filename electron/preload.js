const { contextBridge, ipcRenderer } = require('electron')

const api = {
  isElectron: true,
  isSelftest: ipcRenderer.sendSync('zoomrec:is-selftest'),
  getSources: () => ipcRenderer.invoke('zoomrec:sources'),
  getDisplayInfo: () => ipcRenderer.invoke('zoomrec:display-info'),
  startCapture: (opts) => ipcRenderer.invoke('zoomrec:capture-start', opts),
  stopCapture: () => ipcRenderer.invoke('zoomrec:capture-stop'),
  captureStats: () => ipcRenderer.invoke('zoomrec:capture-stats'),
  hasFfmpeg: () => ipcRenderer.invoke('zoomrec:has-ffmpeg'),
  saveRecording: (payload) => ipcRenderer.invoke('zoomrec:save-recording', payload),
  recordingBegin: (opts) => ipcRenderer.invoke('zoomrec:recording-begin', opts),
  recordingWrite: (token, data, position) => ipcRenderer.send('zoomrec:recording-write', token, data, position),
  recordingFinish: (token, opts) => ipcRenderer.invoke('zoomrec:recording-finish', token, opts),
  recordingCancel: (token) => ipcRenderer.invoke('zoomrec:recording-cancel', token),
  reveal: (p) => ipcRenderer.invoke('zoomrec:reveal', p),
  openFile: (p) => ipcRenderer.invoke('zoomrec:open-file', p),
  getVideosDir: () => ipcRenderer.invoke('zoomrec:get-videos-dir'),
  chooseFolder: () => ipcRenderer.invoke('zoomrec:choose-folder'),
  selectDisplaySource: (sourceId) => ipcRenderer.invoke('zoomrec:select-display-source', sourceId),
  setShortcuts: (preset) => ipcRenderer.invoke('zoomrec:set-shortcuts', preset),
  minimize: () => ipcRenderer.invoke('zoomrec:minimize'),
  restore: () => ipcRenderer.invoke('zoomrec:restore'),
  quit: () => ipcRenderer.invoke('zoomrec:quit'),
  selftestDone: (r) => ipcRenderer.send('zoomrec:selftest-done', r),
  onCursor: (cb) => { const h = (_e, p) => cb(p); ipcRenderer.on('zoomrec:cursor', h); return () => ipcRenderer.removeListener('zoomrec:cursor', h) },
  onClick: (cb) => { const h = (_e, p) => cb(p); ipcRenderer.on('zoomrec:click', h); return () => ipcRenderer.removeListener('zoomrec:click', h) },
  onFrame: (cb) => { const h = (_e, p) => { ipcRenderer.send('zoomrec:frame-ack'); cb(p) }; ipcRenderer.on('zoomrec:frame', h); return () => ipcRenderer.removeListener('zoomrec:frame', h) },
  onToggleRecording: (cb) => { const h = (_e, p) => cb(p); ipcRenderer.on('zoomrec:toggle-recording', h); return () => ipcRenderer.removeListener('zoomrec:toggle-recording', h) },
}

contextBridge.exposeInMainWorld('api', api)
