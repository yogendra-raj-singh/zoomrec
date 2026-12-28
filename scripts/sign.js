// Signs the portable exe with Authenticode (SHA-256 + RFC 3161 timestamp).
// Usage: node scripts/sign.js [path-to-exe]
//
// Certificate lookup, in order:
//   1. ZR_CERT_PFX + ZR_CERT_PASS   — a .pfx file (e.g. a purchased OV/EV cert)
//   2. ZR_CERT_SHA1                 — thumbprint of a cert in CurrentUser\My
//   3. newest CodeSigningCert in CurrentUser\My whose subject contains "PunchReel"
const { spawnSync } = require('child_process')
const fs = require('fs')
const path = require('path')

function findSigntool() {
  if (process.env.SIGNTOOL_PATH && fs.existsSync(process.env.SIGNTOOL_PATH)) return process.env.SIGNTOOL_PATH
  const kits = 'C:/Program Files (x86)/Windows Kits/10/bin'
  if (fs.existsSync(kits)) {
    const versions = fs.readdirSync(kits).sort().reverse()
    for (const v of versions) {
      const p = path.join(kits, v, 'x64', 'signtool.exe')
      if (fs.existsSync(p)) return p
    }
  }
  return 'signtool.exe' // hope it is on PATH
}

function storeThumbprint() {
  const ps = spawnSync('powershell.exe', [
    '-NoProfile', '-Command',
    "(Get-ChildItem Cert:\\CurrentUser\\My -CodeSigningCert | Where-Object { $_.Subject -like '*PunchReel*' } | Sort-Object NotAfter -Descending | Select-Object -First 1).Thumbprint",
  ], { encoding: 'utf8' })
  return (ps.stdout || '').trim()
}

const exe = process.argv[2] || 'release/PunchReel 1.0.0.exe'
if (!fs.existsSync(exe)) {
  console.error('sign: executable not found: ' + exe)
  process.exit(1)
}

const args = ['sign', '/fd', 'sha256', '/tr', 'http://timestamp.digicert.com', '/td', 'sha256']
const localPfx = path.join(process.env.USERPROFILE || process.env.HOME || '', '.punchreel', 'punchreel-codesign.pfx')
const localPassFile = path.join(process.env.USERPROFILE || process.env.HOME || '', '.punchreel', 'pass.txt')
let pfx = process.env.ZR_CERT_PFX
let pfxPass = process.env.ZR_CERT_PASS
if (!pfx && fs.existsSync(localPfx)) {
  pfx = localPfx
  if (!pfxPass && fs.existsSync(localPassFile)) pfxPass = fs.readFileSync(localPassFile, 'utf8').trim()
}
if (pfx) {
  args.push('/f', pfx)
  if (pfxPass) args.push('/p', pfxPass)
} else {
  const sha1 = process.env.ZR_CERT_SHA1 || storeThumbprint()
  if (!sha1) {
    console.error('sign: no certificate found. Set ZR_CERT_PFX / ZR_CERT_PASS or ZR_CERT_SHA1, or create one with scripts/make-dev-cert.ps1.')
    process.exit(1)
  }
  args.push('/sha1', sha1)
}
args.push(exe)

const r = spawnSync(findSigntool(), args, { stdio: 'inherit' })
if (r.status !== 0) process.exit(r.status || 1)
console.log('sign: signed ' + exe)
