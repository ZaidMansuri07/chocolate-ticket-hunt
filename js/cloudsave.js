/* Chocolate ticket hunt 3D: cloud backup and Move save (website only;
   tools/build-crazygames.mjs leaves this file out). No account, name or email. See privacy.html.

   Automatic cloud backup (functions/api/cloud.js): each device makes a secret player key and keeps
   it in local storage. About every 30 seconds, and as the page is hidden or closed, a changed save
   is sent to the server, which keeps it under a hash of the key. When the page opens and the cloud
   copy has more progress than this device, it is loaded (straight away if this device has no
   progress yet, otherwise only if the player says yes). The key is also the player's recovery
   code: typed on another device, it loads the backup there and both devices then share it.
   The server also keeps the best save (the one with the most progress so far), which a reset
   never replaces: "Restore my best cloud save" in the popup brings it back.

   Move save (functions/api/save.js): a one-time code that carries a copy of the save to another
   device, for 24 hours at most.

   Loaded after js/game.js. Loading a save always stops the game saving first (CTHGame.freeze()),
   writes the save to local storage and reloads the page. */
(function () {
  'use strict';
  if (window.CrazyGames) return; // the CrazyGames copy saves through the SDK instead
  const KEY3D = 'choc-ticket-hunt-3d-v1';
  const KEYS = [KEY3D, 'choc-ticket-hunt-v1']; // 3D game, classic 2D game
  const CLOUD = 'choc-ticket-hunt-cloud';       // {key, rev, at}: this device's player key and last backup
  const AUTO = 'choc-ticket-hunt-cloud-auto';   // session storage: stops a reload loop
  const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // no 0/O or 1/I/L to mix up
  const CODE_LEN = 10, KEY_LEN = 28;            // 31^28: about 139 random bits
  const EVERY = 30000;
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const fmt = n => Math.floor(Number(n) || 0).toLocaleString('en-US');
  const norm = t => String(t || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  const valid = (t, n) => t.length === n && [...t].every(c => ALPHABET.includes(c));
  const groups = (t, n) => t.match(new RegExp('.{1,' + n + '}', 'g')).join('-');

  function randomText(n) {
    let out = '';
    while (out.length < n) {
      for (const b of crypto.getRandomValues(new Uint8Array(32))) {
        if (b < 248 && out.length < n) out += ALPHABET[b % 31]; // 248 = 8 * 31: no bias
      }
    }
    return out;
  }

  /* ---------- saves on this device ---------- */
  // The game keeps its newest progress in memory and writes it every few seconds, so it is
  // asked to write it now before reading (CTHGame, from js/game.js).
  function snapshot() {
    try { window.CTHGame && CTHGame.flush(); } catch (e) { }
    const saves = {};
    for (const k of KEYS) {
      try { const v = JSON.parse(localStorage.getItem(k) || 'null'); if (isObj(v)) saves[k] = v; } catch (e) { }
    }
    return saves;
  }
  function cleanSaves(save) {
    const saves = {};
    if (isObj(save)) for (const k of KEYS) if (isObj(save[k])) saves[k] = save[k];
    const s3 = saves[KEY3D];
    return Object.keys(saves).length && !(s3 && !isObj(s3.up)) ? saves : null;
  }
  const prog = saves => {
    const s = saves && saves[KEY3D];
    return isObj(s) ? { played: Number(s.played) || 0, earned: Number(s.earned) || 0, opened: Number(s.opened) || 0, money: Number(s.money) || 0, hunts: Number(s.hunts) || 0 } : null;
  };
  const isFresh = p => !p || (p.opened === 0 && p.money === 0);
  // does save a have more progress than save b? (longer played; on a tie, more earned)
  function more(a, b) {
    const pa = prog(a), pb = prog(b);
    if (isFresh(pa)) return false;
    if (isFresh(pb)) return true;
    return pa.played > pb.played || (pa.played === pb.played && pa.earned > pb.earned);
  }
  let stopped = false; // set once a loaded save is about to replace this page
  function loadAndReload(saves, cfgNext) {
    stopped = true;
    // stop the game saving, or its save as the page closes would undo this one
    try { window.CTHGame && CTHGame.freeze(); } catch (e) { }
    try {
      for (const k of KEYS) if (isObj(saves[k])) localStorage.setItem(k, JSON.stringify(saves[k]));
      if (cfgNext) writeCfg(cfgNext);
    } catch (e) { stopped = false; return false; }
    setTimeout(() => location.reload(), 600);
    return true;
  }

  /* ---------- the player key ---------- */
  let cfg = null;
  function writeCfg(c) { localStorage.setItem(CLOUD, JSON.stringify(c)); cfg = c; }
  function newKey() { writeCfg({ key: randomText(KEY_LEN), rev: 0, at: 0 }); lastSent = ''; }
  let keyExisted = false;
  try {
    const c = JSON.parse(localStorage.getItem(CLOUD) || 'null');
    if (isObj(c) && typeof c.key === 'string' && valid(c.key, KEY_LEN)) {
      cfg = { key: c.key, rev: Number.isSafeInteger(c.rev) && c.rev > 0 ? c.rev : 0, at: Number(c.at) || 0 };
      keyExisted = true;
    } else {
      cfg = { key: randomText(KEY_LEN), rev: 0, at: 0 };
      localStorage.setItem(CLOUD, JSON.stringify(cfg));
    }
  } catch (e) { cfg = null; } // no storage (private mode in some browsers): no backup

  /* ---------- talking to the server ---------- */
  async function post(api, data, keepalive) {
    let r;
    try {
      r = await fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data), cache: 'no-store', keepalive: !!keepalive });
    } catch (e) { return { error: 'offline', status: 0 }; }
    let out = null;
    try { out = await r.json(); } catch (e) { }
    if (r.ok && isObj(out)) return out;
    const err = out && typeof out.error === 'string' ? out.error : r.status === 404 ? 'not_found' : r.status === 429 ? 'slow_down' : 'busy';
    return { error: err, status: r.status };
  }
  const cloud = (data, keepalive) => post('/api/cloud', data, keepalive);

  /* ---------- automatic backup ---------- */
  let lastSent = '', sending = false, declined = false, prompting = false, ready = false;

  async function backup(hiding) {
    if (!cfg || stopped || !ready || prompting || (sending && !hiding)) return;
    const saves = snapshot();
    if (!cleanSaves(saves) || isFresh(prog(saves))) return; // nothing worth keeping yet
    const data = JSON.stringify(saves);
    if (data === lastSent) return;
    const key = cfg.key;
    sending = true;
    const r = await cloud({ op: 'put', key, base: cfg.rev, save: saves }, hiding);
    sending = false;
    if (stopped || !cfg || cfg.key !== key) return; // the key changed meanwhile (recovery code or delete)
    if (!r.error) { lastSent = data; try { writeCfg({ key, rev: r.rev, at: r.updated }); } catch (e) { } }
    else if (r.error === 'gone') { try { newKey(); } catch (e) { } } // deleted elsewhere or unused for 180 days: start a new backup
    else if (r.error === 'conflict') await sync(false); // another device backed up since
    else if (r.error === 'too_large' || r.error === 'bad_save') lastSent = data; // don't retry until the save changes
  }

  // compare with the cloud copy: load it if it has more progress, otherwise back up over it
  async function sync(atStart) {
    if (!cfg || stopped) return;
    const key = cfg.key;
    const r = await cloud({ op: 'get', key });
    if (stopped || cfg.key !== key) return;
    if (r.error === 'not_found') { if (cfg.rev > 0) try { newKey(); } catch (e) { } return; }
    if (r.error) return; // offline or busy: try again later
    const there = cleanSaves(r.save);
    if (!there) return;
    const here = snapshot();
    if (JSON.stringify(here) === JSON.stringify(there)) lastSent = JSON.stringify(there);
    if (more(there, here) && !declined) {
      if (atStart && isFresh(prog(here))) {
        // nothing played here yet: load the backup straight away (once per tab, in case it fails)
        let tried = '';
        try { tried = sessionStorage.getItem(AUTO) || ''; sessionStorage.setItem(AUTO, key + ':' + r.rev); } catch (e) { }
        if (tried !== key + ':' + r.rev && loadAndReload(there, { key, rev: r.rev, at: r.updated })) return;
      }
      if (!prompting) askToLoad(there, here, r);
      return;
    }
    // this device has as much progress or more (or the player chose to keep it): back up over it
    try { writeCfg({ key, rev: r.rev, at: r.updated }); } catch (e) { }
  }

  function onHide() { if (document.visibilityState === 'hidden') backup(true); }

  /* ---------- look ---------- */
  const row = document.querySelector('#menu .row');
  const style = document.createElement('style');
  style.textContent = `
#moveSave .card p.small,#cloudAsk .card p.small{font-size:14px}
#moveSave .cs-code{font-family:"Lilita One",Nunito,sans-serif;font-size:clamp(28px,9vw,40px);letter-spacing:.08em;color:var(--gold);background:#2a160e;border:2px dashed var(--gold2);border-radius:14px;padding:8px 12px;margin:0 0 14px;-webkit-user-select:all;user-select:all;white-space:nowrap}
#moveSave .cs-code.key{font-size:clamp(18px,5.4vw,25px);letter-spacing:.05em;white-space:normal;word-spacing:.2em;line-height:1.35}
#moveSave .code{margin-top:6px}
#moveSave .code input.key{width:min(420px,100%);letter-spacing:.03em}
#moveSave .row+.row{margin-top:10px}
#csMsg,#caMsg{margin:0 0 10px;font-weight:800}
#csMsg:empty,#caMsg:empty{display:none}
#csMsg.ok{color:#9be7b4}
#csMsg.bad,#caMsg.bad{color:#ffb3c9}
#moveSave .warn{color:#ffd98a;font-weight:800}`;
  document.head.appendChild(style);

  function overlay(id, title) {
    const d = document.createElement('div');
    d.id = id; d.className = 'overlay';
    d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', id + 'T');
    d.innerHTML = '<div class="card"><div class="awning"></div><h2 id="' + id + 'T">' + title + '</h2><div class="body"></div></div>';
    document.body.appendChild(d);
    return d;
  }
  let busy = false;
  const open = () => [...document.querySelectorAll('#moveSave.show,#cloudAsk.show')].pop();
  // While a popup of ours is open, keys stay in it: typing a code must not walk, work or close the menu.
  addEventListener('keydown', e => {
    const dlg = open();
    if (!dlg) return;
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); if (!busy) (dlg.id === 'cloudAsk' ? later : close)(); }
    else if (e.key === 'Tab') { // keep the focus inside this popup
      const f = [...dlg.querySelectorAll('button:not([disabled]),input:not([disabled])')];
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  }, true);

  /* ---------- "load the cloud backup?" ---------- */
  const ask = overlay('cloudAsk', 'Cloud backup found');
  const askBody = ask.querySelector('.body');
  let askData = null;
  function askToLoad(there, here, r) {
    prompting = true;
    askData = { there, r };
    const a = prog(there), b = prog(here);
    askBody.innerHTML = `<p></p><p class="small">If you keep the progress on this device, it replaces the cloud backup.</p>
      <p id="caMsg" role="status"></p>
      <div class="row"><button class="btn" data-do="load">Load it</button><button class="ghost" data-do="keep">Keep this one</button></div>`;
    askBody.querySelector('p').textContent =
      `A save with more progress was found in your cloud backup (${fmt(a.opened)} bars opened vs ${fmt(b ? b.opened : 0)} here). Load it?`;
    ask.classList.add('show');
    askBody.querySelector('button').focus();
  }
  // Escape: decide later. Nothing is loaded, and this device doesn't back up over the cloud copy
  // until the player chooses (they are asked again the next time the game opens).
  function later() { ask.classList.remove('show'); }
  function keepHere() {
    ask.classList.remove('show');
    prompting = false; declined = true;
    if (askData && cfg) { try { writeCfg({ key: cfg.key, rev: askData.r.rev, at: askData.r.updated }); } catch (e) { } }
    askData = null;
    backup(false);
  }
  askBody.addEventListener('click', e => {
    const b = e.target.closest('[data-do]');
    if (!b || busy) return;
    if (b.dataset.do === 'keep') keepHere();
    else if (askData && cfg) {
      if (loadAndReload(askData.there, { key: cfg.key, rev: askData.r.rev, at: askData.r.updated })) {
        for (const x of askBody.querySelectorAll('button')) x.disabled = true;
        askBody.querySelector('#caMsg').textContent = 'Loading your save…';
        askBody.querySelector('#caMsg').className = '';
      } else {
        askBody.querySelector('#caMsg').textContent = "This browser won't let the game save. Check that it isn't in private mode.";
        askBody.querySelector('#caMsg').className = 'bad';
      }
    }
  });

  /* ---------- the Move save popup ---------- */
  const btn = document.createElement('button');
  btn.className = 'ghost'; btn.id = 'moveBtn'; btn.textContent = 'Move save';
  if (row) row.appendChild(btn);
  const dlg = overlay('moveSave', 'Move your save');
  const body = dlg.querySelector('.body');
  body.id = 'csBody';

  function backedUp() {
    if (!cfg) return "This browser won't let the game keep a cloud backup.";
    if (!cfg.at) return 'Your progress is backed up to the cloud automatically once you start playing.';
    const m = Math.round((Date.now() - cfg.at) / 60000);
    return 'Your progress is backed up to the cloud automatically. Last backup: ' +
      (m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' days ago') + '.';
  }
  const VIEWS = {
    start: () => `<p>Keep playing your factory on another phone, tablet or computer. No account needed.</p>
      <p class="small" id="csStatus"></p>
      <div id="csBest"></div>
      <p id="csMsg" role="status"></p>
      <div class="row"><button class="btn" data-do="make">Get a code</button><button class="ghost" data-do="enter">I have a code</button></div>
      <div class="row">${cfg ? '<button class="ghost" data-do="key">My recovery code</button><button class="ghost" data-do="usekey">Use a recovery code</button>' : ''}<button class="ghost" data-do="close">Back</button></div>`,
    wait: () => `<p id="csMsg" role="status"></p>`,
    code: () => `<p>Your code:</p><div class="cs-code" id="csCode"></div>
      <p class="small">On the other device, open the game, choose <b>Menu</b>, then <b>Move save</b>, then <b>I have a code</b>. The code works once, for 24 hours.</p>
      <p class="small">Progress you make here after now won't move with it.</p>
      <div class="row"><button class="btn" data-do="close">Done</button><button class="ghost" data-do="copy">Copy code</button></div>`,
    enter: () => `<p>Type the code from your other device. Your progress there moves to this device.</p>
      <form class="code" id="csForm" autocomplete="off">
        <label for="csInput">Move code</label>
        <input id="csInput" maxlength="16" spellcheck="false" autocapitalize="characters" autocomplete="off" enterkeyhint="go" placeholder="XXXXX-XXXXX">
        <button class="btn">Load save</button>
      </form>
      <p id="csMsg" role="status"></p>
      <div class="row"><button class="ghost" data-do="start">Back</button></div>`,
    confirm: () => `<p>This replaces the progress on this device with the save from your other device. You can't undo it.</p>
      <p id="csMsg" role="status"></p>
      <div class="row"><button class="btn" data-do="use">Replace my progress</button><button class="ghost" data-do="reenter">Cancel</button></div>`,
    key: () => `<p>Your recovery code:</p><div class="cs-code key" id="csCode"></div>
      <p class="warn">Anyone with this code can load your progress. Keep it secret.</p>
      <p class="small">Write it down somewhere safe. On a new device, choose <b>Move save</b>, then <b>Use a recovery code</b>, to get your progress back. Both devices then share the same cloud backup.</p>
      <p id="csMsg" role="status"></p>
      <div class="row"><button class="btn" data-do="copy">Copy</button><button class="ghost" data-do="start">Back</button></div>
      <div class="row"><button class="ghost" data-do="delask">Delete my cloud backup</button></div>`,
    delask: () => `<p>This deletes the copy of your progress on our server. The progress on this device stays.</p>
      <p class="small">Your old recovery code stops working. The game starts a new backup with a new recovery code the next time your progress changes.</p>
      <p id="csMsg" role="status"></p>
      <div class="row"><button class="btn" data-do="del">Delete it</button><button class="ghost" data-do="key">Cancel</button></div>`,
    usekey: () => `<p>Type the recovery code from your other device to load its cloud backup here.</p>
      <form class="code" id="csForm" autocomplete="off">
        <label for="csInput">Recovery code</label>
        <input id="csInput" class="key" maxlength="40" spellcheck="false" autocapitalize="characters" autocomplete="off" enterkeyhint="go" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX">
        <button class="btn">Find my save</button>
      </form>
      <p id="csMsg" role="status"></p>
      <div class="row"><button class="ghost" data-do="start">Back</button></div>`,
    restore: () => `<p id="csFound"></p><p>This replaces the progress on this device with your best cloud save.</p>
      <p id="csMsg" role="status"></p>
      <div class="row"><button class="btn" data-do="restorego">Restore it</button><button class="ghost" data-do="start">Cancel</button></div>`,
    keyconfirm: () => `<p id="csFound"></p><p>This replaces the progress on this device. You can't undo it.</p>
      <p id="csMsg" role="status"></p>
      <div class="row"><button class="btn" data-do="usekeygo">Replace my progress</button><button class="ghost" data-do="usekey">Cancel</button></div>`
  };
  let code = '', found = null, best = null;
  const prgText = p => `${fmt(p ? p.opened : 0)} bars opened, ${fmt(p ? p.hunts : 0)} hunt${p && p.hunts === 1 ? '' : 's'} done`;
  const compare = saves => `Best cloud save: ${prgText(prog(saves))}. This device: ${prgText(prog(snapshot()))}.`;
  // the best copy the server keeps (or its newest one), if it has more progress than this device
  async function checkBest() {
    best = null;
    if (!cfg) return;
    const key = cfg.key;
    const r = await cloud({ op: 'get', key });
    if (r.error || !cfg || cfg.key !== key || !dlg.classList.contains('show') || body.dataset.view !== 'start') return;
    let pick = null;
    for (const c of [cleanSaves(r.best), cleanSaves(r.save)]) if (c && c[KEY3D] && (!pick || more(c, pick))) pick = c;
    if (!pick || !more(pick, snapshot())) return;
    best = { saves: { [KEY3D]: pick[KEY3D] }, r }; // only the 3D game: the classic 2D save stays as it is
    const box = body.querySelector('#csBest');
    box.innerHTML = '<p class="small"></p><div class="row"><button class="btn" data-do="restore">Restore my best cloud save</button></div><div style="height:10px"></div>';
    box.querySelector('p').textContent = compare(best.saves);
  }
  function show(name, msg, kind) {
    body.innerHTML = VIEWS[name]();
    body.dataset.view = name;
    if (msg) say(msg, kind);
    const st = body.querySelector('#csStatus'); if (st) st.textContent = backedUp();
    if (name === 'code') body.querySelector('#csCode').textContent = code;
    if (name === 'key') body.querySelector('#csCode').textContent = groups(cfg.key, 4);
    if (name === 'keyconfirm') {
      const a = prog(found.saves), b = prog(snapshot());
      body.querySelector('#csFound').textContent = `Found a cloud backup with ${fmt(a ? a.opened : 0)} bars opened and ${'$' + fmt(a ? a.money : 0)} cash (${fmt(b ? b.opened : 0)} bars opened here).`;
    }
    if (name === 'restore') body.querySelector('#csFound').textContent = compare(best.saves);
    if (name === 'enter' || name === 'usekey') {
      const input = body.querySelector('#csInput');
      input.value = name === 'enter' ? code : (found ? groups(found.key, 4) : '');
      body.querySelector('#csForm').addEventListener('submit', e => { e.preventDefault(); (name === 'enter' ? check : findKey)(input.value); });
      input.focus();
    } else {
      const f = body.querySelector('button'); f && f.focus();
    }
  }
  function say(text, kind) { const m = body.querySelector('#csMsg'); if (m) { m.textContent = text; m.className = kind || ''; } }
  function setBusy(on) { busy = on; for (const b of body.querySelectorAll('button,input')) b.disabled = on; }

  function openDlg() { code = ''; found = null; dlg.classList.add('show'); show('start'); checkBest(); }
  function close() { dlg.classList.remove('show'); btn.focus(); }
  btn.addEventListener('click', openDlg);
  body.addEventListener('click', e => {
    const b = e.target.closest('[data-do]');
    if (!b || busy) return;
    const act = b.dataset.do;
    if (act === 'close') close();
    else if (act === 'start') show('start');
    else if (act === 'enter') { code = ''; show('enter'); }
    else if (act === 'reenter') show('enter');
    else if (act === 'make') make();
    else if (act === 'use') use();
    else if (act === 'copy') copy(b, body.dataset.view === 'key' ? groups(cfg.key, 4) : code);
    else if (act === 'key' && cfg) show('key');
    else if (act === 'delask') show('delask');
    else if (act === 'del') del();
    else if (act === 'usekey') show('usekey');
    else if (act === 'usekeygo') useKey();
    else if (act === 'restore' && best) show('restore');
    else if (act === 'restorego' && best) restoreBest();
  });

  const PROBLEMS = {
    offline: "Couldn't reach the game server. Check the internet connection and try again.",
    slow_down: 'Too many tries. Wait a minute, then try again.',
    too_large: 'This save is too big to move.',
    busy: 'The game server is busy. Try again in a few minutes.',
    not_found: "That code doesn't work. Check it and try again. A code works once, for 24 hours.",
    no_backup: "There's no cloud backup for that recovery code. Check it and try again.",
    nothing: "There's no progress to move yet.",
    storage: "This browser won't let the game save. Check that it isn't in private mode."
  };
  const problem = (err, fallback) => PROBLEMS[err] || PROBLEMS[fallback] || PROBLEMS.busy;

  async function make() {
    const saves = snapshot();
    if (!cleanSaves(saves)) { show('start', PROBLEMS.nothing, 'bad'); return; }
    show('wait', 'Getting a code…');
    setBusy(true);
    const r = await post('/api/save', { save: saves });
    setBusy(false);
    if (!dlg.classList.contains('show')) return;
    if (r.error) { show('start', problem(r.error), 'bad'); return; }
    code = r.code;
    show('code');
  }

  function copy(b, text) {
    const done = () => { b.textContent = 'Copied!'; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => { });
  }

  function check(text) {
    const n = norm(text);
    if (!valid(n, CODE_LEN)) { say('A code has 10 letters and numbers, like ABCDE-23456.', 'bad'); return; }
    code = n.slice(0, 5) + '-' + n.slice(5);
    show('confirm');
  }

  async function use() {
    say('Loading the save…', 'ok');
    setBusy(true);
    const r = await post('/api/save', { code });
    const saves = !r.error && cleanSaves(r.save);
    if (!saves) { setBusy(false); show('enter', problem(r.error), 'bad'); return; }
    // this device keeps its own cloud backup slot: the moved save is backed up there from now on
    if (!loadAndReload(saves, null)) { setBusy(false); show('enter', PROBLEMS.storage, 'bad'); return; }
    say('Save loaded! Starting the game…', 'ok');
  }

  async function findKey(text) {
    const n = norm(text);
    if (!valid(n, KEY_LEN)) { say('A recovery code has 28 letters and numbers, in groups of 4.', 'bad'); return; }
    if (cfg && n === cfg.key) { say('That is the recovery code of this device already.', 'bad'); return; }
    say('Looking for your save…', 'ok');
    setBusy(true);
    const r = await cloud({ op: 'get', key: n });
    setBusy(false);
    const saves = !r.error && cleanSaves(r.save);
    if (!saves) { say(problem(r.error === 'not_found' ? 'no_backup' : r.error), 'bad'); return; }
    found = { key: n, saves, rev: r.rev, at: r.updated };
    show('keyconfirm');
  }

  function useKey() {
    if (!found) return;
    setBusy(true);
    // from now on this device backs up to the same slot as the other device
    if (!loadAndReload(found.saves, { key: found.key, rev: found.rev, at: found.at })) { setBusy(false); show('usekey', PROBLEMS.storage, 'bad'); return; }
    say('Save loaded! Starting the game…', 'ok');
  }

  function restoreBest() {
    setBusy(true);
    if (!loadAndReload(best.saves, { key: cfg.key, rev: best.r.rev, at: best.r.updated })) { setBusy(false); show('start', PROBLEMS.storage, 'bad'); return; }
    say('Save restored! Starting the game…', 'ok');
  }

  async function del() {
    if (!cfg) return;
    say('Deleting…', 'ok');
    setBusy(true);
    const key = cfg.key;
    const r = await cloud({ op: 'delete', key });
    setBusy(false);
    if (r.error) { say(problem(r.error), 'bad'); return; }
    try { newKey(); } catch (e) { }
    lastSent = JSON.stringify(snapshot()); // the next backup waits until the progress changes
    show('start', 'Your cloud backup was deleted.', 'ok');
  }

  /* ---------- start ---------- */
  if (cfg) {
    (keyExisted ? sync(true) : Promise.resolve()).then(() => { ready = true; }, () => { ready = true; });
    setInterval(() => backup(false), EVERY);
    document.addEventListener('visibilitychange', onHide);
    addEventListener('pagehide', () => backup(true));
  }
})();
