# SlateBlock

8×8 block puzzle (Capacitor + AdMob). Package: `com.idesign11.slateblock`

## Ads ke rules (src/ads.js)
- Interstitial sirf Game Over screen par **Play Again** dabane ke baad.
- Session ka pehla Game Over ad-free. Do full-screen ads ke beech kam az kam 90 second.
- Game over ke lamhe, app kholne par, band karne par, ya khelte hue koi ad nahi.
- Rewarded sirf "Watch Ad to Continue" se. Ad load/show fail ho to bhi reward milta hai.
  Player khud ad beech mein band kare to reward nahi. Har game mein 1 continue.
- EEA/UK ke liye Google consent form (AdMob → Privacy & messaging mein GDPR message banayein).

## Build (GitHub)
1. GitHub par nayi repository `slateblock` banayein aur is folder ki sari files upload karein
   (`.github` folder zaroor shamil ho).
2. **Actions** tab → build chalega → `SlateBlock-test-apk` download karke phone par test karein.
3. Signed AAB ke liye Settings → Secrets and variables → Actions mein do secrets:
   `KEYSTORE_BASE64` aur `KEYSTORE_PASSWORD` (alag di hui key file se). Phir workflow dobara chalayein.
4. Privacy policy: Settings → Pages → Branch `main`, folder `/docs`.
   URL: https://idesign11-hub.github.io/slateblock/privacy.html

## Release se pehle (app.config.json)
1. `contactEmail` mein apni asli email likhein (abhi `YOUR_EMAIL` hai).
   Build ke baad `docs/privacy.html` khud banta hai; upload se pehle `npm run build` chalayein
   ya Claude se email bhar kar dobara files le lein.
2. Testing mein **test IDs hi rehne dein**. Apne asli ads par kabhi click na karein.
3. App Play Store par live hone ke baad: AdMob mein app aur 2 ad units (Interstitial, Rewarded)
   banayein, `appId`, `interstitialId`, `rewardedId` badlein, `testMode: false`,
   `versionCode` 1 barhayein, naya AAB upload karein.
4. AdMob ke liye developer website par `app-ads.txt` bhi lagani hoti hai.

## Testing checklist
- [ ] Test APK: game, dark mode, drag, high score app band karke bhi
- [ ] Pehle Game Over par Play Again → ad nahi; agle par test ad aaye aur band ho
- [ ] Watch Ad to Continue → test ad → board clear
- [ ] Airplane mode mein Continue → phir bhi reward
- [ ] Internal testing par AAB upload
- [ ] Naya personal Play account: closed test, 12 testers, 14 din lagataar, phir production
