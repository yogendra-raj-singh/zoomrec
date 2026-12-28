const { contextBridge, ipcRenderer } = require('electron')

const api = {
  isElectron: true,
  isSelftest: ipcRenderer.sendSync('punchreel:is-selftest'),
  getSources: () => ipcRenderer.invoke('punchreel:sources'),
  getDisplayInfo: () => ipcRenderer.invoke('punchreel:display-info'),
  startCapture: (opts) => ipcRenderer.invoke('punchreel:capture-start', opts),
  stopCapture: () => ipcRenderer.invoke('punchreel:capture-stop'),
  captureStats: () => ipcRenderer.invoke('punchreel:capture-stats'),
  hasFfmpeg: () => ipcRenderer.invoke('punchreel:has-ffmpeg'),
  saveRecording: (payload) => ipcRenderer.invoke('punchreel:save-recording', payload),
  recordingBegin: (opts) => ipcRenderer.invoke('punchreel:recording-begin', opts),
  recordingWrite: (token, data, position) => ipcRenderer.send('punchreel:recording-write', token, data, position),
  recordingFinish: (token, opts) => ipcRenderer.invoke('punchreel:recording-finish', token, opts),
  recordingCancel: (token) => ipcRenderer.invoke('punchreel:recording-cancel', token),
  reveal: (p) => ipcRenderer.invoke('punchreel:reveal', p),
  openFile: (p) => ipcRenderer.invoke('punchreel:open-file', p),
  getVideosDir: () => ipcRenderer.invoke('punchreel:get-videos-dir'),
  chooseFolder: () => ipcRenderer.invoke('punchreel:choose-folder'),
  selectDisplaySource: (sourceId) => ipcRenderer.invoke('punchreel:select-display-source', sourceId),
  setShortcuts: (preset) => ipcRenderer.invoke('punchreel:set-shortcuts', preset),
  minimize: () => ipcRenderer.invoke('punchreel:minimize'),
  restore: () => ipcRenderer.invoke('punchreel:restore'),
  quit: () => ipcRenderer.invoke('punchreel:quit'),
  selftestDone: (r) => ipcRenderer.send('punchreel:selftest-done', r),
  onCursor: (cb) => { const h = (_e, p) => cb(p); ipcRenderer.on('punchreel:cursor', h); return () => ipcRenderer.removeListener('punchreel:cursor', h) },
  onClick: (cb) => { const h = (_e, p) => cb(p); ipcRenderer.on('punchreel:click', h); return () => ipcRenderer.removeListener('punchreel:click', h) },
  onFrame: (cb) => { const h = (_e, p) => { ipcRenderer.send('punchreel:frame-ack'); cb(p) }; ipcRenderer.on('punchreel:frame', h); return () => ipcRenderer.removeListener('punchreel:frame', h) },
  onToggleRecording: (cb) => { const h = (_e, p) => cb(p); ipcRenderer.on('punchreel:toggle-recording', h); return () => ipcRenderer.removeListener('punchreel:toggle-recording', h) },
}

contextBridge.exposeInMainWorld('api', api)
