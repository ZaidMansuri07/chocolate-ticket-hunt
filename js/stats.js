/* Chocolate ticket hunt: anonymous play counts (see privacy.html).
   Each count adds 1 to a daily total on the game's own Cloudflare server, for
   example "the 3D game was opened" or "a bonus ad was watched to the end".
   Nothing identifies the player: no ID, no cookie, nothing read from the save,
   and the server keeps no IP address. Counts are sent only from the official
   site, never from copies, local tests or automated browsers. */
(function () {
  const on = location.hostname === 'chocolate-ticket-hunt.pages.dev' && !navigator.webdriver;
  const sent = new Set();

  function count(event, once) {
    if (!on || (once && sent.has(event))) return;
    sent.add(event);
    try { navigator.sendBeacon('/api/count', event); } catch (e) { }
  }

  const game = (document.currentScript && document.currentScript.dataset.game) || '3d';
  count('open_' + game, true);

  // How long the page was on screen, sent once as a rough bucket
  // the first time the player leaves or switches away.
  let shownAt = document.visibilityState === 'visible' ? Date.now() : 0, shownMs = 0, timeSent = false;
  function bucket(min) {
    return min < 1 ? 'time_1' : min < 5 ? 'time_5' : min < 15 ? 'time_15'
      : min < 30 ? 'time_30' : min < 60 ? 'time_60' : 'time_60p';
  }
  function hidden() {
    if (shownAt) { shownMs += Date.now() - shownAt; shownAt = 0; }
    if (!timeSent) { timeSent = true; count(bucket(shownMs / 60000)); }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') shownAt = Date.now(); else hidden();
  });
  addEventListener('pagehide', hidden);

  window.CTHStats = { count };
})();
