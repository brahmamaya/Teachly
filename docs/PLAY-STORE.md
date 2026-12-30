# Teachly on Google Play: checklist

Promise: free, no login, no payment, no ads, nothing collected. Data stays on the device.

## Done in the repo
- `PLAY=1 ./android/build.sh` builds the Play version: **no INTERNET permission, no self-updater** (Play delivers updates; downloading app files outside Play is a policy risk). No permissions at all: lesson recording is switched off for now (29 Nov 2026, `RECORDING_ON` in `src/widgets/recorder.ts`), so RECORD_AUDIO is not in the manifest.
- No camera, no CAMERA permission. `allowBackup=false`. Privacy policy / Terms in `src/ui/legal.ts` updated (20 Nov 2026).
- The normal build (without PLAY) still has the updater for the school APK outside Play.
- **Target SDK 36** (Android 16) is now the default in `android/build.sh`. For it the app handles back with the Android 13+ callback (apps for Android 16 no longer get `onBackPressed`; a second press within 2 s closes) and keeps the board clear of a phone's notch / camera hole (apps for Android 15+ draw under it).
- **AAB**: `android/build.sh` also makes the bundle module (`android/build/base.zip`, resources in protobuf form). With Google's bundletool it makes the signed bundle:
  ```
  PLAY=1 BUNDLETOOL=/path/bundletool-all-1.x.jar KEY=/path/upload-key.p12 KEY_PASS='…' TOOLS=/path/android-tools ./android/build.sh
  # → android/build/Teachly.aab (upload this to Play) and android/build/Teachly.apk (to try on a device)
  ```
  bundletool is a free jar from github.com/google/bundletool/releases (download it on your computer; it is not in the repo). Sign the AAB with your **upload key** and turn on **Play App Signing** in the Play Console.

## Easiest: the "Build for Play" button on GitHub (no computer setup)
1. GitHub > the Teachly repo > **Settings > Secrets and variables > Actions > New repository secret**:
   name `UPLOAD_KEY_PASSWORD`, value: a long password you choose (12+ characters; write it down safely).
2. **Actions > Build for Play > Run workflow** (branch `main`). It takes about 5-10 minutes.
3. First time only: the run also offers **upload-key** (kept 1 day). Download it, keep `upload-key.p12` and the password
   in 2-3 safe places, then add a second secret `UPLOAD_KEY_P12` with the text of `upload-key.base64.txt`.
   Then delete that run's **upload-key** download (the repo is public; the key is locked with your password, but do not
   leave it there). Every later run uses the saved key.
4. Download **Teachly-for-Play** from the run: `Teachly.aab` goes to the Play Console, `Teachly.apk` is for trying on a device.
5. The app from Play is another app than the school APK (`in.physica.notes`, not `com.physica.teachly`): it does not see that
   one's notebooks. In the old app Menu > Backup all, in the new one Notebooks > Restore a backup. And Play signs with its
   own key, so its app cannot go over the `Teachly.apk` of step 4: make a backup there too, remove it, then install from Play.

Only the repo owner can start it, only from `main`; the key is never in the code or the logs. With Play App Signing this
is only the *upload* key: if it is ever lost or leaked, ask Google for an upload-key reset in the Play Console.

## Owner must do (cannot be done from the repo)
1. **Play Console account** (one-time fee). Use an organisation/brand name (e.g. Physica) so no personal name shows. Personal accounts must show address/name and need a 14-day closed test with 12 testers before production: plan this month.
2. **Upload key + AAB**: make an upload key once (`keytool -genkeypair -keystore upload-key.p12 -storetype PKCS12 -alias teachly -keyalg RSA -keysize 2048 -validity 10000`), keep it and its password outside the repo, download bundletool, then run the command above. Use **Play App Signing**.
3. **Test on Android 16 and older**: the target-36 build was made and checked here (manifest, permissions, bundle format) but never run on a device: try back (twice to close), a phone with a notch, a tablet and a board before uploading.
4. **Privacy policy URL**: https://physica.in/teachly-privacy.html (terms: https://physica.in/teachly-terms.html), same text as in the app. When `src/ui/legal.ts` changes, update these two pages in the Physica site repo in the same change.
5. **Data safety form**: Data collected: *No*. Data shared: *No*. Encrypted in transit: n/a. Deletion: data is only on device, uninstall deletes it.
6. **Permissions**: none (no microphone, no camera, no internet in the Play build). If lesson recording is switched back on later, add RECORD_AUDIO and MODIFY_AUDIO_SETTINGS and explain them here.
7. **Content rating** questionnaire (no violence/ads/purchases/user content sharing). **Target audience**: teachers/adults 18+ (avoid "children" audience: stricter rules).
8. **Ads: No. In-app purchases: No. App access: all features open, no login.** The other forms under *App content*: advertising ID: *No*, news app: *No*, government app: *No*, financial features: *none*, health features: *none* (a form Google adds later: the app has no account, no internet and no permissions).
9. **Listing**: name, short (80 chars) and full description, 512 icon, 1024x500 feature graphic, 2-8 screenshots (phone + tablet), category Education.
10. Test the Play build on a real phone, tablet and board before upload.

## Verified here (2026-12-30)
**The build of 25 December (run #38, 26122503) should be replaced by a newer one**: after a power cut in the middle of a write the
browser could delete every notebook at the second start. Since 30 December each notebook has an entry of its own, nothing is kept in
a file of its own, and after an unclean end the browser is made to begin a new journal (`src/io/idb.ts`, `src/io/library.ts`).
- Real damage to the browser's files (`e2e/power-cut.cjs`, and 12 cases on the data of the 29 November app and of run #38: list, pages, a PDF, a torn or cut journal): every notebook is listed again, writing is saved, also at the next starts. A page whose own file is gone stays empty.
- Browser tests: 262 of 262 runs (132 in today's browser, 130 as an old board, Chrome 83); the 16 speed tests on a 4x slower CPU give the same numbers as run #38, measured by turns on the same machine (writing: 95 % of the touches are on the screen within 58 to 63 ms, both; hang-sweep, soak-data and write-latency stand close to their limits and fail when the machine itself is slow); 20 random teaching days (writing, tabs, split screen, power cuts, a full device), 12 of them with every page cut into many small parts.
- Every button (`e2e/press-all.cjs`): phone 592 buttons, laptop 469, board 448, iPad 428, board as an old browser 486; no error, nothing off the screen (which buttons are reached differs a little from run to run)
- The real engines of Chrome 80 and 87: writing, windows, Pages panel, a PDF opened, drawn and saved.
- The files in a simulated Android app as a board, a tablet and a phone (45 of 45); put over the 18 December app and over run #38 every notebook, page and setting stayed.
- The Java part is the same as on 25 December: 95 of 95 checks in a simulated Android 7, 10, 13, 14 and 16; `in.physica.notes`, targetSdk 36 / minSdk 24, **no permissions**, `Teachly.aab` 5.1 MB, `bundletool validate` passed.

**Not verified**: a real board, tablet or phone (try the `Teachly.apk` of the same download first), and WebViews older than Chrome 80.

## Verified here (2026-11-21)
`PLAY=1 ./android/build.sh` ran with a throw-away test key: APK built and signature-checked (v2), targetSdk 36 / minSdk 24, only RECORD_AUDIO, `enableOnBackInvokedCallback`, and `base.zip` converts back cleanly with aapt2 (valid bundle module). Then (same day) with bundletool 1.17.2: `Teachly.aab` built, signed and passed `bundletool validate`; a universal APK was made from it. The GitHub key step was run locally (new key, saved key, wrong password). **Not verified**: the workflow itself on GitHub, and no device test.
