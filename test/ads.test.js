import test from 'node:test';
import assert from 'node:assert/strict';
import { createAds } from '../src/ads.js';

function fake({ fill = true, earn = true, showFails = false, canRequestAds = true } = {}) {
  const on = {}, calls = [];
  const emit = e => on[e]?.();
  return {
    calls,
    requestConsentInfo: async () => ({ status: 'NOT_REQUIRED', canRequestAds }),
    initialize: async () => calls.push('init'),
    addListener: async (e, fn) => { on[e] = fn; return { remove: () => delete on[e] }; },
    prepareInterstitial: async () => { if (!fill) throw new Error('no fill'); },
    prepareRewardVideoAd: async () => { if (!fill) throw new Error('no fill'); },
    showInterstitial: async () => { calls.push('interstitial'); queueMicrotask(() => emit('interstitialAdDismissed')); },
    showRewardVideoAd: async () => {
      calls.push('rewarded');
      queueMicrotask(() => {
        if (showFails) return emit('onRewardedVideoAdFailedToShow');
        if (earn) emit('onRewardedVideoAdReward');
        emit('onRewardedVideoAdDismissed');
      });
    }
  };
}

const config = { testMode: true, interstitialCooldownSeconds: 90 };
const tick = () => new Promise(r => setTimeout(r, 0));
async function setup(options) {
  const clock = { t: 1_000_000 };
  const plugin = fake(options);
  const ads = createAds({ plugin, config, now: () => clock.t });
  await ads.init(); await tick();
  const gameOverRetry = async () => { ads.onGameOver(); await tick(); const shown = await ads.onRetry(); await tick(); return shown; };
  return { ads, plugin, clock, gameOverRetry };
}

test('game over alone never shows an ad', async () => {
  const { ads, plugin } = await setup();
  ads.onGameOver(); ads.onGameOver(); await tick();
  assert.deepEqual(plugin.calls, ['init']);
});

test('first game over is ad free, then 90s cooldown applies', async () => {
  const { clock, gameOverRetry } = await setup();
  assert.equal(await gameOverRetry(), false);
  assert.equal(await gameOverRetry(), true);
  clock.t += 60_000;
  assert.equal(await gameOverRetry(), false);
  clock.t += 30_000;
  assert.equal(await gameOverRetry(), true);
});

test('no interstitial right after a rewarded ad', async () => {
  const { ads, gameOverRetry } = await setup();
  await gameOverRetry();
  assert.equal(await ads.watchToContinue(), true);
  assert.equal(await gameOverRetry(), false);
});

test('reward granted on no fill and show failure, not on early close', async () => {
  assert.equal(await (await setup({ fill: false })).ads.watchToContinue(), true);
  assert.equal(await (await setup({ showFails: true })).ads.watchToContinue(), true);
  assert.equal(await (await setup({ earn: false })).ads.watchToContinue(), false);
});

test('no ads requested without consent; continue still works', async () => {
  const { ads, plugin, gameOverRetry } = await setup({ canRequestAds: false });
  await gameOverRetry(); await gameOverRetry();
  assert.equal(await ads.watchToContinue(), true);
  assert.deepEqual(plugin.calls, []);
});

test('consent error: test builds still load ads, production builds do not', async () => {
  for (const testMode of [true, false]) {
    const plugin = fake();
    plugin.requestConsentInfo = async () => { throw new Error('no form configured'); };
    const ads = createAds({ plugin, config: { ...config, testMode } });
    await ads.init(); await tick();
    assert.deepEqual(plugin.calls, testMode ? ['init'] : []);
  }
});
