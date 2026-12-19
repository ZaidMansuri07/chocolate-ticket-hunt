/* Chocolate ticket hunt 3D: platform and rewarded ads.
   The player chooses to watch an ad and gets a bonus in return.

   Providers:
   - "test" (default): a pretend 5-second ad break. No real ads, no money.
   - "crazygames": used when the game runs on CrazyGames with their SDK
     loaded (the CrazyGames build adds the SDK script). Real ads, real revenue.
   CTHPlatform also reports gameplay start/stop and the device type through
   the SDK when it is there, and keeps the save (CTHPlatform.store); without
   the SDK those calls do nothing and saves go to localStorage.
   To use another network later, add an adapter below that returns
   a Promise<boolean> (true = the player watched to the end). */
(function () {
  const COOLDOWN = 150000; // 2.5 minutes between rewarded ads
  let last = -Infinity, busy = false, sdk = null;

  // The CrazyGames SDK (v3) must be initialised before any other call. If it has not
  // answered after 8 seconds the game goes on without it for this visit.
  const ready = (async () => {
    const C = window.CrazyGames;
    if (!C || !C.SDK || !C.SDK.init) return null;
    let late = false;
    const init = C.SDK.init().then(() => { if (!late) sdk = C.SDK; }, () => { });
    await Promise.race([init, new Promise(r => setTimeout(r, 8000))]);
    late = true;
    return sdk;
  })();

  // Saves. On CrazyGames: the SDK's Data module, which keeps a logged-in player's
  // factory in their CrazyGames account and a guest's in the browser. Everywhere
  // else (and if the Data module fails): the browser's localStorage.
  let dataOk = true;
  const store = {
    getItem(k) {
      if (sdk && dataOk) { try { return sdk.data.getItem(k); } catch (e) { dataOk = false; } }
      try { return localStorage.getItem(k); } catch (e) { return null; }
    },
    setItem(k, v) {
      if (sdk && dataOk) { try { sdk.data.setItem(k, v); return; } catch (e) { dataOk = false; } }
      try { localStorage.setItem(k, v); } catch (e) { }
    }
  };

  function crazySDK() {
    return sdk && sdk.ad ? sdk : null;
  }

  function crazyAd() {
    return new Promise(resolve => {
      crazySDK().ad.requestAd('rewarded', {
        adStarted: () => window.CTHAudio && CTHAudio.duck(true),
        adFinished: () => resolve(true),
        adError: () => resolve(false)
      });
    });
  }

  function testAd() {
    return new Promise(resolve => {
      const box = document.createElement('div');
      box.className = 'overlay show';
      box.id = 'adBox';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.innerHTML = `<div class="card"><h2>Ad break</h2>
        <p>Test mode: no real ad is shown. When the game is on an ad network, a short video plays here.</p>
        <p style="font-size:44px;font-family:'Lilita One',sans-serif;color:#f5c542;margin:8px 0" id="adCount">5</p>
        <div class="row"><button class="ghost" id="adCancel">Cancel (no bonus)</button></div></div>`;
      document.body.appendChild(box);
      let n = 5;
      const done = ok => { clearInterval(t); box.remove(); resolve(ok); };
      const t = setInterval(() => { n--; const c = box.querySelector('#adCount'); if (c) c.textContent = n; if (n <= 0) done(true); }, 1000);
      box.querySelector('#adCancel').onclick = () => done(false);
      box.querySelector('#adCancel').focus();
    });
  }

  window.CTHPlatform = {
    ready,
    store,
    gameplay(on) {
      try { if (sdk && sdk.game) { if (on) sdk.game.gameplayStart(); else sdk.game.gameplayStop(); } } catch (e) { }
    },
    deviceType() { // 'desktop' | 'tablet' | 'mobile', or null without the SDK
      try { return sdk && sdk.user && sdk.user.systemInfo ? sdk.user.systemInfo.device.type : null; } catch (e) { return null; }
    }
  };

  window.CTHAds = {
    get provider() { return crazySDK() ? 'crazygames' : 'test'; },
    get busy() { return busy; },
    cooldownLeft() { return Math.max(0, last + COOLDOWN - Date.now()); },
    async showRewarded() {
      if (busy || this.cooldownLeft() > 0) return false;
      busy = true;
      window.CTHAudio && CTHAudio.duck(true); // games must be silent during ads
      let ok = false;
      try { ok = crazySDK() ? await crazyAd() : await testAd(); }
      catch (e) { ok = false; }
      finally { busy = false; window.CTHAudio && CTHAudio.duck(false); }
      if (ok) last = Date.now();
      return ok;
    }
  };
})();
