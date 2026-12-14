# DIAMBAR-130 — Compilation APK Android 100 % hors-ligne

Ce dossier contient le projet **Capacitor Android** déjà configuré pour **DIAMBAR-130 (BUILD v2.7.0)** :
- **100 % hors-ligne** (5,81 Mo embarqués : Three.js, 5 biomes Sénégal, bruitages MP3, sauvegarde locale)
- **Mode paysage verrouillé** (`sensorLandscape`) + **plein écran immersif** + **écran actif**
- **Accélération matérielle WebGL** activée

## Option A : Compiler l'APK sur ce PC Windows (1 clic)
1. Installez **Android Studio** (qui installe le SDK Android dans `%LOCALAPPDATA%\Android\Sdk`).
   *(Node.js et Java JDK 17 sont déjà installés sur ce PC.)*
2. Lancez dans PowerShell :
   ```powershell
   .\mobile-apk\build-apk.ps1
   ```
3. L'APK prêt à transférer et installer sur téléphone est généré dans :
   `mobile-apk\DIAMBAR-130.apk`

## Option B : Compiler l'APK gratuitement sans installer Android Studio (GitHub Actions)
1. Poussez ce projet sur un dépôt GitHub (public ou privé).
2. Ouvrez l'onglet **Actions** → **Build DIAMBAR-130 Android APK** → **Run workflow**.
3. Téléchargez l'artefact **DIAMBAR-130-Android-APK** contenant `app-debug.apk` et installez-le sur votre téléphone Android !
