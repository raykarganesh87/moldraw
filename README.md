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

## Change the app logo
1. Make a square PNG (1024 x 1024 is best, keep the artwork in the middle 70%).
2. Replace `assets/icon.png` with it (same file name) and push to GitHub.
3. Run the workflow again. `tools/make_icons.py` turns it into every Android icon size automatically.

The name shown under the icon is `appName` in `capacitor.config.json`. The in-app header name is in `www/index.html` (`<b id="brand">`).

## Saving and editing drawings
- **Save** (top bar) stores the drawing in the Library. Press it again to update the same drawing.
- **Library > Edit** reopens a drawing; **Rename**, **Delete** and **Save as...** are there too.
- **Select tool**: tap, or switch to **Box** and drag to select an area. **Select all** then **Delete** removes everything. **Duplicate** copies the selection.

## Chair, boat and ball-and-stick
- **Ring tool** has three extra chips: **Chair**, **Chair (ring-flipped)** and **Boat**. Tap empty canvas to place one; the front bond is drawn bold for depth. Add substituents with the Bond or Atom tools.
- The **Skeletal / Ball & stick** switch (top-left of the canvas) changes the view. Ball and stick shows every hydrogen. Export uses whichever style is selected (there is also a Style menu in Export).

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
- `assets/icon.png` app logo, `tools/make_icons.py` icon generator
