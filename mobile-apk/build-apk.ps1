# Script 1-clic pour compiler l'APK Android 100 % hors-ligne de DIAMBAR-130 (SPECTRE-130)
$ErrorActionPreference = 'Stop'
$rootDir = Resolve-Path (Join-Path $PSScriptRoot '..')

Write-Host '=== 1/4 Compilation du bundle web (esbuild) ===' -ForegroundColor Cyan
Push-Location $rootDir
npm run build
Pop-Location

Write-Host '=== 2/4 Synchronisation des fichiers hors-ligne vers mobile-apk/www ===' -ForegroundColor Cyan
Push-Location $PSScriptRoot
node sync-web.mjs

if (-not (Test-Path 'node_modules')) {
  Write-Host 'Installation des packages Capacitor...' -ForegroundColor Yellow
  npm install
}

if (-not (Test-Path 'android')) {
  npx cap add android
}
npx cap sync android

# Auto-détection du SDK Android sur Windows
if (-not $env:ANDROID_HOME) {
  $defaultSdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
  if (Test-Path $defaultSdk) {
    $env:ANDROID_HOME = $defaultSdk
    $env:ANDROID_SDK_ROOT = $defaultSdk
    Write-Host "SDK Android détecté : $defaultSdk" -ForegroundColor Green
  } else {
    Pop-Location
    Write-Host ''
    Write-Host 'SDK Android non trouvé sur ce PC.' -ForegroundColor Yellow
    Write-Host 'Deux solutions :' -ForegroundColor White
    Write-Host '  A) Installez Android Studio (ou Android SDK) puis relancez .\mobile-apk\build-apk.ps1'
    Write-Host '  B) Poussez le dossier sur GitHub : le workflow .github/workflows/build-apk.yml compile l APK gratuitement dans le cloud !'
    exit 1
  }
}

Write-Host '=== 3/4 Compilation Gradle de l APK Android ===' -ForegroundColor Cyan
Push-Location (Join-Path $PSScriptRoot 'android')
.\gradlew.bat assembleDebug
Pop-Location

$apkSrc = Join-Path $PSScriptRoot 'android\app\build\outputs\apk\debug\app-debug.apk'
$apkDst = Join-Path $PSScriptRoot 'DIAMBAR-130.apk'
Copy-Item $apkSrc $apkDst -Force
Pop-Location

Write-Host ''
Write-Host "=== 4/4 SUCCES ! APK pret a installer sur telephone ===" -ForegroundColor Green
Write-Host "Fichier : $apkDst" -ForegroundColor Green
