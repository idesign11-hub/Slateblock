// Builds www/ and docs/privacy.html from app.config.json.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, existsSync } from 'node:fs';

const config = JSON.parse(readFileSync('app.config.json', 'utf8'));
const { ads } = config;
const testIds = [ads.appId, ads.interstitialId, ads.rewardedId].some(id => id.includes('3940256099942544'));

if (!ads.testMode) {
  if (testIds) throw new Error('testMode is false but app.config.json still has Google test ad IDs.');
  if (config.contactEmail.includes('YOUR_EMAIL')) throw new Error('Set contactEmail in app.config.json before a production build.');
}

rmSync('www', { recursive: true, force: true });
mkdirSync('www', { recursive: true });
await build({
  entryPoints: ['src/app.js'], bundle: true, minify: true, format: 'iife', outfile: 'www/app.js', target: 'chrome100',
  define: { __CONFIG__: JSON.stringify({ appName: config.appName, privacyUrl: config.privacyUrl, contactEmail: config.contactEmail, ads }) }
});
await build({
  entryPoints: ['src/styles.css'], bundle: true, minify: true, outfile: 'www/styles.css',
  loader: { '.woff2': 'file', '.woff': 'file' }, assetNames: 'fonts/[name]'
});
copyFileSync('src/index.html', 'www/index.html');

mkdirSync('docs', { recursive: true });
const fill = text => text.replace(/\{\{(\w+)\}\}/g, (_, key) => config[key]);
writeFileSync('docs/privacy.html', fill(readFileSync('src/privacy.template.html', 'utf8')));

// Keep the Android resources in step with the config.
const strings = 'android/app/src/main/res/values/strings.xml';
if (existsSync(strings)) {
  writeFileSync(strings, `<?xml version='1.0' encoding='utf-8'?>
<resources>
    <string name="app_name">${config.appName}</string>
    <string name="title_activity_main">${config.appName}</string>
    <string name="package_name">${config.packageName}</string>
    <string name="custom_url_scheme">${config.packageName}</string>
    <string name="admob_app_id">${ads.appId}</string>
</resources>
`);
}
console.log(`Built (${ads.testMode ? 'TEST ads' : 'PRODUCTION ads'})`);
