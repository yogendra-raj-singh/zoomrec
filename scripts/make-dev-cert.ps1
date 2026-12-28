# Creates a local self-signed code-signing certificate for development builds.
# NOTE: a self-signed cert only shows "trusted publisher" on machines where you
# install the certificate as trusted root. For public releases use a real
# Authenticode certificate (OV/EV) or a free OSS signing service such as SignPath Foundation.
#
# Usage (PowerShell):
#   ./scripts/make-dev-cert.ps1
#   node scripts/sign.js release/ZoomRec-1.0.0.exe
param(
  [string]$Subject = "CN=ZoomRec, O=ZoomRec, C=IN",
  [string]$OutDir = "$HOME\.zoomrec",
  [int]$Years = 3
)
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$pass = "ZrSign-" + [guid]::NewGuid().ToString("N").Substring(0, 20)
$cert = New-SelfSignedCertificate `
  -Type CodeSigningCert `
  -Subject $Subject `
  -FriendlyName "ZoomRec Code Signing" `
  -KeyAlgorithm RSA -KeyLength 3072 -HashAlgorithm SHA256 `
  -KeyUsage DigitalSignature -KeyExportPolicy Exportable `
  -NotAfter (Get-Date).AddYears($Years)
Export-PfxCertificate -Cert $cert -FilePath "$OutDir\zoomrec-codesign.pfx" -Password (ConvertTo-SecureString $pass -AsPlainText -Force) | Out-Null
Export-Certificate -Cert $cert -FilePath "$OutDir\zoomrec-codesign.cer" | Out-Null
Set-Content -Path "$OutDir\pass.txt" -Value $pass -NoNewline
Write-Output "Thumbprint: $($cert.Thumbprint)"
Write-Output "PFX:        $OutDir\zoomrec-codesign.pfx"
Write-Output "CER:        $OutDir\zoomrec-codesign.cer (import into Trusted Root + Trusted Publishers to trust locally)"
