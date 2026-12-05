# MolSketch

Offline chemical structure editor. Draw skeletal formulas, rings, wedge/dash bonds, charges and heteroatoms; see the molecular formula and weight live; export PNG, SVG or MOL. No server, no internet, no accounts.

## Where your data lives
- The canvas autosaves in the app's `localStorage`.
- Named drawings are kept in **Library** (also `localStorage`).
- **Library > Back up all** exports one `.json` you can restore later.
- Do not change `appId` or `server.androidScheme` in `capacitor.config.json` after installing, or the saved data will look like it vanished.

## Get an APK (no Android Studio needed)
1. Create a new GitHub repository and upload everything in this folder (keep the `.github/workflows/build-apk.yml` path).
2. Open the **Actions** tab, pick **Build Android APK**, press **Run workflow** (it also runs on every push).
3. When it finishes, open the run and download the artifact **MolSketch-debug-apk**, unzip it, and install `app-debug.apk` on your phone (allow "install unknown apps" for your browser/file manager).

## Try it in a browser first
Open `www/index.html` directly, or run `npm run serve`.

## Build locally instead
```
npm install
npx cap add android
npx cap sync android
cd android && ./gradlew assembleDebug
```
APK: `android/app/build/outputs/apk/debug/app-debug.apk`

## Files
- `www/chem.js` chemistry model, valence/formula, SVG + MOL export
- `www/app.js` touch editor, library, export
- `www/index.html`, `www/style.css` interface
