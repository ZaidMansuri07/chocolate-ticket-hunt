/* Chocolate ticket hunt 3D: low-poly models built from simple shapes.
   Geometries and materials are shared and cached so the scene stays light. */
(function () {
  const T = THREE;
  const matCache = new Map();
  function mat(color, o = {}) {
    const key = color + JSON.stringify(o);
    if (!matCache.has(key)) matCache.set(key, new T.MeshLambertMaterial(Object.assign({ color }, o)));
    return matCache.get(key);
  }
  const geoCache = new Map();
  function box(w, h, d) {
    const k = 'b' + w + ',' + h + ',' + d;
    if (!geoCache.has(k)) geoCache.set(k, new T.BoxGeometry(w, h, d));
    return geoCache.get(k);
  }
  function cyl(rt, rb, h, seg = 12) {
    const k = 'c' + rt + ',' + rb + ',' + h + ',' + seg;
    if (!geoCache.has(k)) geoCache.set(k, new T.CylinderGeometry(rt, rb, h, seg));
    return geoCache.get(k);
  }
  function sph(r, seg = 12) {
    const k = 's' + r + ',' + seg;
    if (!geoCache.has(k)) geoCache.set(k, new T.SphereGeometry(r, seg, Math.max(6, seg * 3 >> 2)));
    return geoCache.get(k);
  }
  function mesh(geo, m, x = 0, y = 0, z = 0, shadow = true) {
    const o = new T.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = shadow;
    o.receiveShadow = shadow;
    return o;
  }

  /* ---------- canvas textures ---------- */
  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c);
    t.anisotropy = 4;
    return t;
  }
  function roundRect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  const FONT = '"Lilita One", Nunito, sans-serif';

  // A camera-facing text label (redrawable, e.g. the Lot M bar count)
  function label(text, o = {}) {
    const W = o.w || 512, H = o.h || 128;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const tex = new T.CanvasTexture(c);
    const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    const sc = o.scale || 2.4;
    sp.scale.set(sc, sc * H / W, 1);
    sp.renderOrder = 5;
    sp.userData.set = (t, sub) => {
      const g = c.getContext('2d');
      g.clearRect(0, 0, W, H);
      g.fillStyle = o.bg || 'rgba(42,22,14,.88)'; roundRect(g, 6, 6, W - 12, H - 12, 26); g.fill();
      g.lineWidth = 6; g.strokeStyle = o.border || '#f5c542'; g.stroke();
      g.fillStyle = o.color || '#f5c542'; g.textAlign = 'center'; g.textBaseline = 'middle';
      if (sub) {
        g.font = `${H * .36}px ${FONT}`; g.fillText(t, W / 2, H * .36);
        g.fillStyle = '#fbeee0'; g.font = `${H * .26}px ${FONT}`; g.fillText(sub, W / 2, H * .72);
      } else {
        g.font = `${H * .46}px ${FONT}`; g.fillText(t, W / 2, H / 2 + 2);
      }
      tex.needsUpdate = true;
    };
    sp.userData.set(text, o.sub);
    return sp;
  }

  function floorTexture() {
    const t = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#5b3322'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#4c2a1b'; g.fillRect(0, 0, w / 2, h / 2); g.fillRect(w / 2, h / 2, w / 2, h / 2);
      g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 3; g.strokeRect(0, 0, w, h);
      g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    });
    t.wrapS = t.wrapT = T.RepeatWrapping;
    return t;
  }
  let crateMat;
  function crateMaterial() {
    if (crateMat) return crateMat;
    const tex = canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#b98146'; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,.08)'; for (let i = 0; i < 6; i++) g.fillRect(0, i * 22, w, 2);
      g.fillStyle = '#d9b98a'; g.fillRect(w * .42, 0, w * .16, h); // tape
      g.strokeStyle = '#6b4120'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
      g.fillStyle = '#6b4120'; g.font = `44px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('M', w * .22, h * .5);
    });
    crateMat = new T.MeshLambertMaterial({ map: tex });
    return crateMat;
  }

  /* ---------- shopkeeper / worker / customer ---------- */
  function character(o = {}) {
    const coat = mat(o.coat || '#f7f3ee'), apron = mat(o.apron || '#ff5d8f'), skin = mat(o.skin || '#f1c7a0');
    const dark = mat(o.pants || '#3a2a2a'), hat = mat(o.hatColor || '#ffffff');
    const g = new T.Group();
    const legs = [-1, 1].map(s => {
      const pivot = new T.Group(); pivot.position.set(.13 * s, .64, 0);
      pivot.add(mesh(box(.2, .62, .22), dark, 0, -.3, 0));
      pivot.add(mesh(box(.22, .1, .3), mat('#2a1a14'), 0, -.6, .04));
      g.add(pivot); return pivot;
    });
    const body = mesh(cyl(.3, .36, .78, 14), coat, 0, 1.02, 0); g.add(body);
    const aprons = [mesh(box(.5, .66, .05), apron, 0, .97, .33), mesh(box(.5, .06, .05), apron, 0, 1.31, .31)];
    aprons.forEach(a => g.add(a));
    g.add(mesh(sph(.13, 8), coat, 0, 1.44, 0)); // neck/collar
    const head = new T.Group(); head.position.set(0, 1.66, 0); g.add(head);
    head.add(mesh(sph(.25, 14), skin));
    head.add(mesh(sph(.035, 6), mat('#2a160e'), -.09, .03, .22, false));
    head.add(mesh(sph(.035, 6), mat('#2a160e'), .09, .03, .22, false));
    head.add(mesh(box(.12, .025, .02), mat('#b0504a'), 0, -.09, .23, false));
    let hatGroup = null;
    if (!o.noHat) {
      hatGroup = buildHat(o.hat || 'chef', o.hatColor);
      head.add(hatGroup);
    } else if (o.hair) {
      const hr = mesh(sph(.265, 12), mat(o.hair), 0, .07, -.03); hr.scale.set(1, .8, 1); head.add(hr);
    }
    const arms = [-1, 1].map(s => {
      const pivot = new T.Group(); pivot.position.set(.42 * s, 1.32, 0);
      pivot.add(mesh(box(.15, .56, .16), coat, 0, -.26, 0));
      pivot.add(mesh(sph(.09, 8), skin, 0, -.58, 0));
      g.add(pivot); return pivot;
    });
    const hands = new T.Group(); hands.position.set(0, 1.0, .62); g.add(hands);
    g.userData = { legs, arms, head, hands, body, aprons, hat: hatGroup, phase: Math.random() * 6 };
    return g;
  }
  // hats: chef, party, top, crown, cap, goggles (gift) and robo (the Robo helper's head)
  function buildHat(id, color) {
    const h = new T.Group();
    if (id === 'party') {
      h.add(mesh(new T.ConeGeometry(.2, .5, 14), mat('#9b5de5'), 0, .43, 0));
      h.add(mesh(sph(.07, 8), mat('#f5c542'), 0, .7, 0));
      h.add(mesh(cyl(.205, .205, .05, 14), mat('#ff5d8f'), 0, .2, 0));
    } else if (id === 'top') {
      h.add(mesh(cyl(.33, .33, .03, 16), mat('#1d1311'), 0, .2, 0));
      h.add(mesh(cyl(.19, .19, .42, 16), mat('#1d1311'), 0, .42, 0));
      h.add(mesh(cyl(.195, .195, .07, 16), mat('#ff5d8f'), 0, .26, 0));
    } else if (id === 'crown' || id === 'diamond') {
      // the Diamond crown (Golden store) is the crown in ice blue with blue gems
      const dia = id === 'diamond';
      const gold = dia ? mat('#bfefff', { emissive: '#1d5a70' }) : mat('#f5c542', { emissive: '#5a4000' });
      h.add(mesh(cyl(.21, .2, .16, 16), gold, 0, .27, 0));
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2;
        h.add(mesh(new T.ConeGeometry(.05, dia ? .2 : .14, 6), gold, Math.sin(a) * .18, dia ? .44 : .41, Math.cos(a) * .18));
      }
      h.add(mesh(sph(.04, 6), mat(dia ? '#3a86ff' : '#e83f6f', dia ? { emissive: '#103a80' } : undefined), 0, .27, .21, false));
    } else if (id === 'cap') {
      const c = mesh(sph(.26, 12), mat(color || '#3a86ff'), 0, .1, -.01); c.scale.set(1, .6, 1); h.add(c);
      h.add(mesh(box(.3, .03, .2), mat(color || '#3a86ff'), 0, .1, .26));
    } else if (id === 'goggles') {
      // gift item: inventor goggles pushed up on the forehead, and a little antenna
      const band = mesh(new T.TorusGeometry(.255, .03, 6, 24), mat('#5c321a'), 0, .12, 0, false);
      band.rotation.x = Math.PI / 2; h.add(band);
      for (const x of [-.1, .1]) {
        const rim = mesh(cyl(.075, .075, .07, 14), mat('#c8733b'), x, .16, .2, false); rim.rotation.x = Math.PI / 2; h.add(rim);
        const lens = mesh(cyl(.055, .055, .075, 14), mat('#7fd8ff', { emissive: '#1d5a70' }), x, .16, .205, false); lens.rotation.x = Math.PI / 2; h.add(lens);
      }
      h.add(mesh(cyl(.015, .015, .3, 6), mat('#8d99a6'), .08, .38, -.05, false));
      h.add(mesh(sph(.05, 8), mat('#ff5d8f', { emissive: '#7a1030' }), .08, .55, -.05, false));
    } else if (id === 'robo') {
      // the Robo helper's head: a glowing visor, ear bolts and an antenna light
      h.add(mesh(box(.42, .1, .12), mat('#1d2b36'), 0, .03, .19, false));
      h.add(mesh(box(.36, .05, .02), mat('#7fd8ff', { emissive: '#2a8fb0' }), 0, .03, .255, false));
      for (const x of [-.25, .25]) { const b = mesh(cyl(.06, .06, .06, 10), mat('#8d99a6'), x, 0, 0, false); b.rotation.z = Math.PI / 2; h.add(b); }
      h.add(mesh(cyl(.015, .015, .26, 6), mat('#8d99a6'), 0, .36, 0, false));
      h.userData.light = mesh(sph(.06, 10), mat('#7fd8ff'), 0, .52, 0, false);
      h.add(h.userData.light);
    } else {
      // chef hat; the Golden chef hat (Golden store) is the same hat in shiny gold
      const m = id === 'goldchef' ? mat('#f5c542', { emissive: '#5a4000' }) : mat(color || '#ffffff');
      h.add(mesh(cyl(.21, .2, .26, 14), m, 0, .28, 0));
      const puff = mesh(sph(.29, 12), m, 0, .5, 0); puff.scale.set(1, .7, 1); h.add(puff);
    }
    return h;
  }
  // change apron colour and hat
  function dress(ch, apronColor, hatId) {
    const u = ch.userData;
    u.aprons.forEach(a => a.material = mat(apronColor));
    if (u.hat) u.head.remove(u.hat);
    u.hat = buildHat(hatId);
    u.head.add(u.hat);
  }
  // walk / idle / carry animation
  function animate(ch, dt, speed, carrying, working) {
    const u = ch.userData;
    u.phase += dt * (speed > .1 ? 9 + speed : 2);
    const sw = speed > .1 ? Math.sin(u.phase) * Math.min(.7, .15 * speed) : 0;
    u.legs[0].rotation.x = sw; u.legs[1].rotation.x = -sw;
    const workSw = working ? Math.sin(performance.now() / 70) * .25 : 0;
    if (carrying) {
      u.arms[0].rotation.x = u.arms[1].rotation.x = -1.25 + workSw;
      u.arms[0].rotation.z = .25; u.arms[1].rotation.z = -.25;
    } else {
      u.arms[0].rotation.x = -sw * .9; u.arms[1].rotation.x = sw * .9;
      u.arms[0].rotation.z = u.arms[1].rotation.z = 0;
    }
    const bob = speed > .1 ? Math.abs(Math.sin(u.phase)) * .06 : Math.sin(u.phase) * .012;
    u.body.position.y = 1.02 + bob; u.head.position.y = 1.66 + bob;
    u.hands.position.y = 1.0 + bob;
  }

  /* ---------- bars, crates, boxes ---------- */
  const BAR = { w: .44, h: .07, d: .2 };
  function bar(color) {
    const g = new T.Group();
    const wrapper = new T.Group(); g.add(wrapper);
    wrapper.add(mesh(box(BAR.w, BAR.h, BAR.d), mat(color), 0, 0, 0, false));
    wrapper.add(mesh(box(.12, BAR.h + .004, .1), mat('#fff3e6'), 0, 0, 0, false));
    const silver = mat('#c9d1d8');
    wrapper.add(mesh(box(.05, BAR.h * .7, BAR.d + .01), silver, BAR.w / 2 + .02, 0, 0, false));
    wrapper.add(mesh(box(.05, BAR.h * .7, BAR.d + .01), silver, -BAR.w / 2 - .02, 0, 0, false));
    const open = new T.Group(); g.add(open);
    open.add(mesh(box(BAR.w + .04, .02, BAR.d + .04), silver, 0, -.03, 0, false));
    open.add(mesh(box(BAR.w - .04, .05, BAR.d - .03), mat('#5a2d18'), 0, .005, 0, false));
    for (let i = -1; i <= 1; i++) open.add(mesh(box(.01, .052, BAR.d - .03), mat('#3f1e10'), i * .1, .01, 0, false));
    const ticket = mesh(box(.3, .012, .16), mat('#f5c542', { emissive: '#7a5a00' }), 0, .04, 0, false);
    ticket.rotation.y = .3; open.add(ticket);
    const seal = mesh(cyl(.055, .055, .012, 12), mat('#f5c542', { emissive: '#4a3500' }), .12, BAR.h / 2 + .008, 0, false);
    g.add(seal);
    g.userData = { wrapper, open, ticket, seal };
    return g;
  }
  function setBar(g, stage, hasTicket) {
    const u = g.userData;
    g.visible = stage < 4;
    u.wrapper.visible = stage === 0 || stage >= 2;
    u.open.visible = stage === 1;
    u.ticket.visible = stage === 1 && hasTicket;
    u.seal.visible = stage === 3;
    u.wrapper.rotation.y = stage >= 2 ? .16 : 0;   // rewrapped by hand: a bit crooked
    u.wrapper.rotation.z = stage >= 2 ? .05 : 0;
    u.wrapper.scale.set(stage >= 2 ? 1.03 : 1, stage >= 2 ? 1.15 : 1, 1);
  }
  function crate(s = 1) {
    const m = mesh(box(.8 * s, .55 * s, .6 * s), crateMaterial());
    return m;
  }
  function giftBox(closed) {
    const g = new T.Group();
    const card = mat('#c08a52'), dark = mat('#9c6a3a');
    g.add(mesh(box(.56, .3, .34), card, 0, 0, 0));
    g.add(mesh(box(.58, .04, .36), dark, 0, -.15, 0));
    const lid = new T.Group(); lid.position.set(0, .17, 0); g.add(lid);
    lid.add(mesh(box(.6, .05, .38), mat('#d9a46a')));
    lid.add(mesh(box(.08, .055, .385), mat('#ff5d8f'), 0, .005, 0));
    lid.add(mesh(box(.605, .055, .08), mat('#ff5d8f'), 0, .005, 0));
    lid.visible = !!closed;
    g.userData = { lid };
    return g;
  }

  /* ---------- furniture ---------- */
  function table(w, d, top = '#8a5530', h = .95) {
    const g = new T.Group();
    g.add(mesh(box(w, .12, d), mat(top), 0, h, 0));
    const leg = mat('#4a2a18');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(mesh(box(.12, h, .12), leg, sx * (w / 2 - .12), h / 2, sz * (d / 2 - .12)));
    g.add(mesh(box(w - .3, .06, d - .3), leg, 0, .25, 0));
    return g;
  }

  window.CTHModels = { mat, box, cyl, sph, mesh, label, floorTexture, crateMaterial, character, dress, buildHat, animate, bar, setBar, crate, giftBox, table, canvasTex };
})();
