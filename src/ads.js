// All ad rules live here. The AdMob plugin and clock are injected so the rules can be tested.
//  * Interstitial: only from onRetry() (player tapped Retry on the Game Over screen),
//    never on the first game over of a session, never within the cooldown of any full-screen ad.
//  * Rewarded: only from watchToContinue() (player tapped the button). Load or show failure
//    still grants the reward. Closing a playing ad early does not.
const EV = {
  iDismiss: 'interstitialAdDismissed', iFail: 'interstitialAdFailedToShow',
  rReward: 'onRewardedVideoAdReward', rDismiss: 'onRewardedVideoAdDismissed', rFail: 'onRewardedVideoAdFailedToShow'
};

const withTimeout = (promise, ms) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('timeout')), ms);
  promise.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
});

export function createAds({ plugin, config, now = Date.now, loadTimeoutMs = 6000 }) {
  let ready = false, privacyRequired = false, busy = false, initialising = false, status = 'starting';
  let gameOvers = 0, lastAdAt = -Infinity;
  let interstitialLoad = null, rewardedLoad = null;
  let interstitialReady = false;

  const options = adId => ({ adId, isTesting: config.testMode });

  function loadInterstitial() {
    if (!ready || interstitialReady || interstitialLoad) return;
    interstitialLoad = plugin.prepareInterstitial(options(config.interstitialId))
      .then(() => { interstitialReady = true; status = 'interstitial loaded'; })
      .catch(e => { status = 'interstitial error: ' + (e?.message || e); })
      .finally(() => { interstitialLoad = null; });
  }

  function loadRewarded() {
    if (!ready) return Promise.reject(new Error('ads unavailable'));
    if (!rewardedLoad) {
      rewardedLoad = plugin.prepareRewardVideoAd(options(config.rewardedId));
      rewardedLoad.catch(e => { rewardedLoad = null; status = 'rewarded error: ' + (e?.message || e); });
    }
    return rewardedLoad;
  }

  async function init() {
    if (!plugin || ready || initialising) return;
    initialising = true;
    try {
      try {
        // Google UMP consent (required for EEA / UK / Switzerland users).
        let consent = await plugin.requestConsentInfo();
        if (consent.status === 'REQUIRED' && consent.isConsentFormAvailable) consent = await plugin.showConsentForm();
        privacyRequired = consent.privacyOptionsRequirementStatus === 'REQUIRED';
        if (consent.canRequestAds === false) { status = 'no consent'; return; }
      } catch (e) {
        status = 'consent error: ' + (e?.message || e);
        // Google's sample app ID has no consent message, so test builds carry on.
        // Production builds request no ads and try again at the next game over.
        if (!config.testMode) return;
      }
      await plugin.initialize({
        initializeForTesting: config.testMode,
        tagForChildDirectedTreatment: false,
        maxAdContentRating: 'Teen'
      });
      ready = true;
      status = 'ready';
      loadInterstitial();
      loadRewarded().catch(() => {});
    } catch (e) {
      status = 'start error: ' + (e?.message || e);
    } finally {
      initialising = false;
    }
  }

  // Runs a full-screen ad and resolves when it is closed or fails to show.
  async function present(show, closeEvents, extra = {}) {
    const handles = [];
    let done;
    const closed = new Promise(resolve => { done = resolve; });
    try {
      for (const [event, result] of closeEvents) handles.push(await plugin.addListener(event, () => done(result)));
      for (const [event, fn] of Object.entries(extra)) handles.push(await plugin.addListener(event, fn));
      show().catch(() => done('failed'));
      return await closed;
    } finally {
      handles.forEach(h => h.remove());
    }
  }

  return {
    init,
    get busy() { return busy; },
    get status() { return status; },
    get privacyOptionsRequired() { return privacyRequired; },
    showPrivacyOptions: () => plugin?.showPrivacyOptionsForm(),

    onGameOver() {
      gameOvers++;
      init();
      loadInterstitial();
      loadRewarded().catch(() => {});
    },

    // Resolves when it is safe to start the next game.
    async onRetry() {
      const cooled = now() - lastAdAt >= config.interstitialCooldownSeconds * 1000;
      // Not loaded yet means no ad: never make the player wait, never show one late.
      if (busy || !ready || !interstitialReady || gameOvers < 2 || !cooled) return false;
      busy = true;
      interstitialReady = false;
      try {
        const result = await present(() => plugin.showInterstitial(),
          [[EV.iDismiss, 'shown'], [EV.iFail, 'failed']]);
        if (result === 'shown') lastAdAt = now();
        return result === 'shown';
      } catch { return false; } finally {
        busy = false;
        loadInterstitial();
      }
    },

    // Resolves true when the player should get the continue.
    async watchToContinue() {
      if (busy) return false;
      busy = true;
      try {
        try { await withTimeout(loadRewarded(), loadTimeoutMs); }
        catch { return true; } // no fill / offline: grant anyway
        let earned = false;
        rewardedLoad = null;
        const result = await present(() => plugin.showRewardVideoAd(),
          [[EV.rDismiss, 'closed'], [EV.rFail, 'failed']],
          { [EV.rReward]: () => { earned = true; } });
        if (result === 'failed') return true;
        // Some SDK versions deliver the reward just after dismiss.
        if (!earned) await new Promise(r => setTimeout(r, 300));
        lastAdAt = now();
        return earned;
      } catch { return true; } finally {
        busy = false;
        loadRewarded().catch(() => {});
      }
    }
  };
}
