/* Chocolate ticket hunt 3D: game logic.
   Sections: config · state & save · scene · factory & stations · customers ·
   agents (player and workers) · actions · bonuses · UI · input · main loop.
   To add a station: add it to STATIONS, build it in buildStations(),
   and give it a case in actionFor(). */
(function () {
'use strict';
const T = THREE, M = CTHModels, A = CTHAudio, { Body, World } = CTHPhysics;
const $ = id => document.getElementById(id);
const sfx = A.sfx;

/* ================= config ================= */
const KEY = 'choc-ticket-hunt-3d-v1';
const LOT_SIZE = 1000000, TICKETS = 5, TRAY = 5, MAX_TRAY = 10, BASE_CHANCE = 1 / 150;
const COLORS = ['#d62839', '#1b998b', '#ff7f11', '#3a86ff', '#e83f6f', '#8c5a2b', '#2a9d8f', '#f4a261'];
const WALK = 6, WORKER_WALK = 4.3, WORKER_SLOW = 1.35, MAX_WORKERS = 8;
// where each worker stands beside a station, so they don't all queue on one spot (last one: Robo)
const SLOT_OFF = [-.7, 0, .7, -1.4, 1.4, -2.1, 2.1, -2.8, 2.8, 3.5], ROBO_SLOT = 9;
const CREW_COLORS = ['#3a86ff', '#1b998b', '#ff7f11', '#e83f6f', '#9b5de5', '#8ac926', '#f4a261', '#2a9d8f', '#f5c542'];
const UP = [
  { id: 'fingers', name: 'Quick fingers', max: 4, cost: l => 30 * 3 ** l,
    desc: l => l < 4 ? `Open, unwrap, wrap, seal and pack ${l + 2}× as fast` : 'Every table job at 5× speed' },
  { id: 'crate', name: 'Bigger crates', max: MAX_TRAY - TRAY, cost: l => Math.round(150 * 2.2 ** l),
    desc: l => l < MAX_TRAY - TRAY ? `Carry ${TRAY + l + 1} bars per crate instead of ${TRAY + l}` : `Crates hold ${MAX_TRAY} bars` },
  { id: 'sealer', name: 'Heat sealer', max: 10, cost: l => Math.round(40 * 1.8 ** l), desc: () => 'Resealed bars sell for $1 more' },
  { id: 'box', name: 'Fancy gift box', max: 10, cost: l => Math.round(60 * 1.9 ** l), desc: () => 'Boxes sell for 20% more' },
  { id: 'sniff', name: 'Ticket sniffer', max: 10, cost: l => Math.round(80 * 2 ** l), desc: () => 'Ticket chance ×1.4 per level' },
  { id: 'helper', name: 'Hired worker', max: MAX_WORKERS, cost: l => Math.round(120 * 1.9 ** l),
    desc: () => 'A worker walks the whole route and sells boxes for you' },
  { id: 'crewFast', name: 'Worker training', max: 5, cost: l => Math.round(200 * 2 ** l),
    desc: l => l < 5 ? `Workers do every job ${25 * (l + 1)}% faster (now +${25 * l}%)` : 'Workers work 125% faster' },
  { id: 'crewShoes', name: 'Worker sneakers', max: 5, cost: l => Math.round(180 * 1.9 ** l),
    desc: l => l < 5 ? `Workers walk ${15 * (l + 1)}% faster (now +${15 * l}%)` : 'Workers walk 75% faster' },
  { id: 'shoes', name: 'Running shoes', max: 3, cost: l => Math.round(250 * 2.5 ** l), desc: l => `Walk 15% faster per level (now +${15 * l}%)` }
];
// after all 5 tickets: sell them at the Ticket office, earn golden stars, start a harder hunt
const RANKS = [[0, 'Factory chef'], [1, 'Ticket hunter'], [2, 'Golden hunter'], [3, 'Ticket master'], [5, 'Chocolate legend'], [10, 'Legend of Lot M']];
const rankOf = h => RANKS.filter(r => h >= r[0]).pop()[1];
const GOLD = [
  { id: 'goldchef', kind: 'hat', name: 'Golden chef hat', stars: 5, desc: 'A shiny chef hat for ticket hunters' },
  { id: 'star', kind: 'apron', name: 'Star apron', stars: 5, desc: 'A golden apron covered in stars' },
  { id: 'magnet', name: 'Ticket magnet', stars: 10, desc: 'Ticket chance ×1.5, forever' },
  { id: 'goldbox', name: 'Golden boxes', stars: 10, desc: 'Every box sells for 50% more' },
  { id: 'crew', name: 'Super crew', stars: 15, desc: 'One extra worker on top of your hired ones' },
  { id: 'diamond', kind: 'hat', name: 'Diamond crown', stars: 15, desc: 'Only for the best hunters in the factory' }
];
const APRONS = [
  { id: 'pink', name: 'Pink apron', color: '#ff5d8f', cost: 0 },
  { id: 'mint', name: 'Mint apron', color: '#2ec4b6', cost: 80 },
  { id: 'sky', name: 'Sky apron', color: '#3a86ff', cost: 120 },
  { id: 'grape', name: 'Grape apron', color: '#9b5de5', cost: 200 },
  { id: 'gold', name: 'Gold apron', color: '#f5c542', cost: 750 },
  { id: 'inventor', name: 'Inventor apron', color: '#8ac926', cost: 0, gift: true },
  { id: 'star', name: 'Star apron', color: '#ffd166', cost: 0, golden: true }
];
const HATS = [
  { id: 'chef', name: 'Chef hat', color: '#ffffff', cost: 0 },
  { id: 'cap', name: 'Baseball cap', color: '#3a86ff', cost: 60 },
  { id: 'party', name: 'Party hat', color: '#9b5de5', cost: 150 },
  { id: 'top', name: 'Top hat', color: '#1d1311', cost: 300 },
  { id: 'crown', name: 'Crown', color: '#f5c542', cost: 1000 },
  { id: 'goggles', name: 'Inventor goggles', color: '#c8733b', cost: 0, gift: true },
  { id: 'goldchef', name: 'Golden chef hat', color: '#f5c542', cost: 0, golden: true },
  { id: 'diamond', name: 'Diamond crown', color: '#bfefff', cost: 0, golden: true }
];
// Gift for players who send an idea through the ideas form (website only). The code is not in
// the source, only its SHA-256, taken over the code in capitals without dashes or spaces.
const GIFT_HASH = '9586d9a1b105576e425fa324a8a356f8b60be1a051f98dc04a4c3d846cece817';
const GIFT_ITEMS = ['inventor', 'goggles'];
const WEB = !!$('gift'); // the CrazyGames build leaves out the ideas form and gift codes
// the gift's Robo helper (beta) works in shifts: 2 minutes of work, then 1 minute at its dock
const ROBO_WORK = 120, ROBO_CHARGE = 60, DOCK = [-6, 9];
// route order; front = where an agent stands to work; box = collider [minx,minz,maxx,maxz,top]
const STATIONS = {
  lot:   { name: 'Lot M',          front: [-12.3, -8.2], box: [-20.5, -15.5, -13.4, -9.4, 3.6], label: [-16.8, 4.6, -11.2] },
  open:  { name: 'Unwrap table',   front: [-6, -10.2],   box: [-7.6, -12.95, -4.4, -11.45, 1.05], label: [-6, 2.6, -12.2] },
  wrap:  { name: 'Wrapping table', front: [1, -10.2],    box: [-0.6, -12.95, 2.6, -11.45, 1.05], label: [1, 2.6, -12.2] },
  seal:  { name: 'Heat sealer',    front: [8, -10.1],    box: [6.8, -13.1, 9.2, -11.3, 2.2], label: [8, 3.6, -12.2] },
  pack:  { name: 'Packing table',  front: [14.4, -4],    box: [15.75, -5.6, 17.25, -2.4, 1.05], label: [16.5, 2.6, -4] },
  sell:  { name: 'Sales counter',  front: [13, 11],      box: [10.4, 8.3, 15.6, 9.7, 1.15], label: [13, 4.4, 9.3] },
  board: { name: 'Upgrade board',  front: [-17.4, 5.6],  box: [-20.7, 3.9, -18.9, 6.1, 3.2], label: [-19.6, 4.3, 5] }
};
const BOUNDS = { x: 22.4, z: 16.4 };
// customers queue on the far side of the counter and face the player
// (the last 3 spots open with the Factory setup's "More customers" upgrade)
const SLOTS = [[13, 7.35], [14.7, 6.8], [16.3, 6.3], [11.3, 6.8], [18, 5.8], [9.6, 6.3]], ENTRY = [21.4, 4.2], EXIT = [21.4, 2.6];
// Factory setup: a machine line that unlocks after selling all 5 tickets twice
const FAC_UNLOCK = 2, FAC_COST = 5000, BELT = { x0: -16, x1: 6, z: 15, y: .9 }, ARCHES = [[-11, '#3a86ff'], [-4, '#1b998b'], [2, '#ff7f11']];
const shelfMax = l => 4 + 4 * l;
const FAC_UP = [
  { id: 'speed', name: 'Belt speed', max: 5, cost: l => Math.round(800 * 2 ** l),
    desc: l => l < 5 ? `The belt runs ${40 * (l + 1)}% faster (now +${40 * l}%)` : 'The belt runs 200% faster' },
  { id: 'wide', name: 'Wider belt', max: 2, cost: l => Math.round(3000 * 3 ** l),
    desc: l => l < 2 ? `${l + 2} lanes of bars side by side (now ${l + 1})` : '3 lanes of bars side by side' },
  { id: 'stack', name: 'Box shelf', max: 5, cost: l => Math.round(500 * 2 ** l),
    desc: l => l < 5 ? `The shelf at the end holds ${shelfMax(l + 1)} boxes (now ${shelfMax(l)})` : `The shelf holds ${shelfMax(5)} boxes` },
  { id: 'sell', name: 'Counter sellers', max: 4, cost: l => Math.round(1000 * 2 ** l),
    desc: l => l < 4 ? `${l + 2} sellers carry machine boxes to the counter (now ${l + 1})` : '5 sellers at the counter' },
  { id: 'crowd', name: 'More customers', max: 3, cost: l => Math.round(1200 * 2.2 ** l),
    desc: l => l < 3 ? `Customers come ${60 * (l + 1)}% more often and ${l + 4} can queue (now ${l + 3})` : 'Customers come 180% more often, 6 can queue' }
];
const LOOKS = [
  { coat: '#3a86ff', hair: '#4a2a18', skin: '#c68b5e' }, { coat: '#2ec4b6', hair: '#1d1311', skin: '#f1c7a0' },
  { coat: '#ff7f11', hair: '#8c5a2b', skin: '#e0a77a' }, { coat: '#9b5de5', hair: '#2a160e', skin: '#8d5a3b' },
  { coat: '#e83f6f', hair: '#f4d35e', skin: '#f1c7a0' }, { coat: '#1b998b', hair: '#5c321a', skin: '#b67a53' }
];

/* ================= state & save ================= */
const fmt = n => Math.floor(n).toLocaleString('en-US');
const money = n => '$' + (n < 1000 ? (Math.round(n * 100) / 100).toLocaleString('en-US') : fmt(n));
const clock = sec => { const x = Math.max(0, Math.ceil(sec)); return Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0'); };
const upLevels = () => Object.fromEntries(UP.map(u => [u.id, 0]));
function fresh() {
  return { money: 0, lot: LOT_SIZE, lotNo: 1, tickets: 0, opened: 0, earned: 0, boxes: 0, won: false,
    played: 0, sound: true, music: true, quality: 'high', log: ['The factory opens. Lot M has 1,000,000 bars and 5 golden tickets.'],
    up: upLevels(), carry: { kind: 'none' }, pos: [0, 2],
    wardrobe: { own: ['pink', 'chef'], apron: 'pink', hat: 'chef' },
    boost: { cashUntil: 0, luck: 0 }, rushes: 0,
    gift: false, giftSeen: false, robo: { t: 0 },
    hunts: 0, stars: 0, gold: [],
    fac: { built: false, speed: 0, wide: 0, stack: 0, sell: 0, crowd: 0, stock: 0, acc: 0, made: 0 } };
}
// gift items stay owned, even after New game
function giftItems() { if (s.gift) for (const id of GIFT_ITEMS) if (!s.wardrobe.own.includes(id)) s.wardrobe.own.push(id); }
let s;
// the CrazyGames copy saves through the SDK's Data module (see js/ads.js)
const store = () => window.CTHPlatform ? CTHPlatform.store : localStorage;
function load() {
  let d = null;
  try { d = JSON.parse(store().getItem(KEY) || 'null'); } catch (e) { }
  const f = fresh();
  s = d && d.up ? Object.assign(f, d) : f;
  s.up = Object.assign(upLevels(), s.up);
  s.wardrobe = Object.assign(fresh().wardrobe, s.wardrobe);
  s.boost = Object.assign(fresh().boost, s.boost);
  s.robo = Object.assign(fresh().robo, s.robo);
  if (!s.carry || !s.carry.kind) s.carry = { kind: 'none' };
  if (!Array.isArray(s.gold)) s.gold = [];
  s.fac = Object.assign(fresh().fac, s.fac);
  s.hunts = Math.max(0, s.hunts | 0); s.stars = Math.max(0, s.stars | 0);
  giftItems();
}
let saveT = 0, frozen = false;
function save() { clearTimeout(saveT); saveT = setTimeout(saveNow, 300); }
function saveNow() {
  if (!s || frozen) return;
  if (player) {
    s.carry = player.carry;
    s.pos = [+player.g.position.x.toFixed(2), +player.g.position.z.toFixed(2)];
  }
  try { store().setItem(KEY, JSON.stringify(s)); } catch (e) { }
}
function log(t) { s.log.unshift(t); s.log.length = Math.min(s.log.length, 6); ui.dirty = true; }
const doubleCash = () => s.played < s.boost.cashUntil;
const hasGold = id => s.gold.includes(id);
// every new hunt hides its tickets a bit deeper (1.6× harder each time)
const baseChance = () => s.tickets >= TICKETS ? 0 : Math.min(.5, BASE_CHANCE * 1.4 ** s.up.sniff / 1.6 ** s.hunts * (hasGold('magnet') ? 1.5 : 1));
const chance = () => Math.min(.5, baseChance() * (s.boost.luck > 0 ? 2 : 1));
const barPrice = () => 2 + s.up.sealer;
const tray = () => TRAY + s.up.crate;
const boxPrice = (n = tray()) => n * barPrice() * (1 + .2 * s.up.box) * (hasGold('goldbox') ? 1.5 : 1);
const ticketPrize = n => 250 * n * (s.hunts + 1);
const officePays = () => 2500 * (s.hunts + 1);
const crewCount = () => s.up.helper + (hasGold('crew') ? 1 : 0);
const crewSlow = () => WORKER_SLOW / (1 + .25 * s.up.crewFast);
const crewWalk = () => WORKER_WALK * (1 + .15 * s.up.crewShoes);

/* ================= scene ================= */
const canvas = $('c');
let renderer;
try {
  renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  $('nogl').style.display = 'block'; $('play').disabled = true;
  return;
}
// Phones and tablets get touch controls. A touchscreen laptop keeps the keyboard layout
// until the player actually touches the screen (listener further down).
const isTouch = matchMedia('(pointer:coarse)').matches;
if (isTouch) document.body.classList.add('touch');
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene();
scene.background = new T.Color('#2a160e');
scene.fog = new T.Fog('#2a160e', 36, 74);
const camera = new T.PerspectiveCamera(50, 1, .1, 150);
scene.add(new T.HemisphereLight('#fff1dd', '#4a2a1b', .8));
const sun = new T.DirectionalLight('#fff4e0', .75);
sun.position.set(10, 24, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 22, bottom: -22, near: 1, far: 70 });
sun.shadow.bias = -.0008;
scene.add(sun);

function setQuality(q) {
  s.quality = q;
  const hi = q === 'high';
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, hi ? (isTouch ? 1.5 : 1.75) : 1));
  sun.castShadow = hi;
  $('quality').textContent = 'Graphics: ' + q;
  resize();
}
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w < h ? 62 : 50;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

const world = new World(scene);
const labels = []; // redrawn once the web font arrives
function addLabel(text, pos, o) {
  const l = M.label(text, o); l.position.set(...pos); scene.add(l);
  labels.push({ l, text, sub: o && o.sub });
  return l;
}

/* ================= factory & stations ================= */
let lotSign, sealerLight, arrow, ring, rushSign;
const trophies = [];
function buildFactory() {
  const ft = M.floorTexture(); ft.repeat.set(23, 17);
  const floor = new T.Mesh(new T.PlaneGeometry(46, 34), new T.MeshLambertMaterial({ map: ft }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const lane = new T.Mesh(new T.RingGeometry(9.2, 10.2, 48, 1), M.mat('#7a4524', { transparent: true, opacity: .35 }));
  lane.rotation.x = -Math.PI / 2; lane.scale.set(1.45, 1, 1); lane.position.set(0, .01, -1.5); scene.add(lane);
  // walls: cream with a pink stripe; the near wall stays low so the camera sees over it
  const cream = M.mat('#f3e3cf'), pink = M.mat('#ff5d8f'), choc = M.mat('#5c321a');
  const wall = (x, z, w, d, h) => {
    scene.add(M.mesh(M.box(w, h, d), cream, x, h / 2, z));
    scene.add(M.mesh(M.box(w + .02, .35, d + .02), pink, x, h - .5, z, false));
    scene.add(M.mesh(M.box(w + .04, .5, d + .04), choc, x, .25, z, false));
    world.addStatic(x - w / 2, z - d / 2, x + w / 2, z + d / 2, h).wall = true;
  };
  wall(0, -17.25, 46.5, .5, 4.2);
  wall(-23.25, 0, .5, 34.5, 4.2);
  wall(23.25, 0, .5, 34.5, 4.2);
  wall(0, 17.25, 46.5, .5, .9);
  const vat = (x, z) => {
    scene.add(M.mesh(M.cyl(1.7, 1.8, 2.6, 18), M.mat('#c9d1d8'), x, 1.3, z));
    scene.add(M.mesh(M.cyl(1.5, 1.5, .1, 18), M.mat('#4a2414'), x, 2.62, z, false));
    scene.add(M.mesh(M.cyl(1.78, 1.78, .2, 18), pink, x, 2.2, z, false));
    world.addStatic(x - 1.7, z - 1.7, x + 1.7, z + 1.7, 2.7);
  };
  vat(20.2, -14); vat(-20.2, 13.8); vat(20.2, 13.8);
  const pipe = M.mesh(M.cyl(.18, .18, 44, 10), M.mat('#c9d1d8'), 0, 3.6, -16.7, false);
  pipe.rotation.z = Math.PI / 2; scene.add(pipe);
  buildStations();
  buildTrophyShelf();
  // arrow + floor ring that mark where to go next
  arrow = new T.Group();
  const gold = M.mat('#f5c542', { emissive: '#6b4500' });
  const cone = M.mesh(new T.ConeGeometry(.42, .8, 14), gold, 0, 0, 0, false); cone.rotation.x = Math.PI; arrow.add(cone);
  arrow.add(M.mesh(M.cyl(.14, .14, .55, 8), gold, 0, .6, 0, false));
  scene.add(arrow);
  ring = new T.Mesh(new T.RingGeometry(.75, .95, 28), new T.MeshBasicMaterial({ color: '#f5c542', transparent: true, opacity: .7, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = .02; scene.add(ring);
  rushSign = M.label('RUSH!', { scale: 1.6, w: 256, h: 112, bg: 'rgba(194,58,102,.95)', border: '#fff3e6', color: '#ffffff' });
  rushSign.visible = false; scene.add(rushSign);
  loosePiles();
}

function buildStations() {
  for (const [id, st] of Object.entries(STATIONS)) {
    st.id = id;
    const b = st.box;
    st.collider = world.addStatic(b[0], b[1], b[2], b[3], b[4]);
    st.center = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
    if (id !== 'lot') addLabel(st.name, st.label, { scale: 2.6 });
  }
  // Lot M: a huge pile of crates (one instanced mesh = one draw call)
  const L = STATIONS.lot, cg = new T.BoxGeometry(1.04, .72, .78), dummy = new T.Object3D(), spots = [];
  for (let layer = 0; layer < 5; layer++) {
    const nx = 7 - layer, nz = 7 - layer;
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
      dummy.position.set(-20 + layer * .5 + i * 1.02, .36 + layer * .72, -15 + layer * .4 + k * .8);
      dummy.rotation.set(0, (Math.random() - .5) * .12, 0); dummy.updateMatrix();
      spots.push(dummy.matrix.clone());
    }
  }
  const pile = new T.InstancedMesh(cg, M.crateMaterial(), spots.length);
  spots.forEach((m, i) => pile.setMatrixAt(i, m));
  pile.castShadow = pile.receiveShadow = true; scene.add(pile);
  lotSign = addLabel('LOT M', L.label, { scale: 4.4, w: 512, h: 200, sub: '1,000,000 bars' });
  // Unwrap table: box cutter and wrapper scraps
  const t1 = M.table(3.2, 1.5); t1.position.set(-6, 0, -12.2); scene.add(t1);
  t1.add(M.mesh(M.box(.5, .04, .12), M.mat('#c9d1d8'), .9, 1.03, .2));
  for (let i = 0; i < 5; i++) {
    const sc = M.mesh(M.box(.3, .02, .2), M.mat(COLORS[i]), -1 + i * .22, 1.03 + i * .005, -.3, false);
    sc.rotation.y = i; t1.add(sc);
  }
  // Wrapping table: foil roll and paper sheets
  const t2 = M.table(3.2, 1.5); t2.position.set(1, 0, -12.2); scene.add(t2);
  const roll = M.mesh(M.cyl(.18, .18, 1.1, 14), M.mat('#c9d1d8'), -.6, 1.2, -.2); roll.rotation.z = Math.PI / 2; t2.add(roll);
  for (let i = 0; i < 4; i++) t2.add(M.mesh(M.box(.7, .02, .5), M.mat(COLORS[i + 3]), .7, 1.03 + i * .02, .1, false));
  // Heat sealer: machine with a press and a blinking light
  const sm = new T.Group(); sm.position.set(8, 0, -12.2); scene.add(sm);
  const grey = M.mat('#8d99a6'), dk = M.mat('#4b5560');
  sm.add(M.mesh(M.box(2.4, 1.05, 1.8), grey, 0, .525, 0));
  sm.add(M.mesh(M.box(2.3, .08, 1.5), dk, 0, 1.09, .05));
  sm.add(M.mesh(M.box(.4, 1.3, .5), grey, 0, 1.7, -.55));
  const press = M.mesh(M.box(1.2, .2, .8), M.mat('#ff5d8f'), 0, 1.55, 0); sm.add(press);
  sealerLight = M.mesh(M.sph(.16, 10), new T.MeshBasicMaterial({ color: '#ff3b3b' }), .8, 2.25, -.55, false);
  sm.add(sealerLight);
  sm.userData.press = press;
  STATIONS.seal.model = sm;
  // Packing table: flat boxes and a gift box
  const t3 = M.table(1.5, 3.2); t3.position.set(16.5, 0, -4); scene.add(t3);
  for (let i = 0; i < 5; i++) t3.add(M.mesh(M.box(.9, .03, .7), M.mat('#c08a52'), 0, 1.03 + i * .035, -.8, false));
  const gb = M.giftBox(true); gb.position.set(0, 1.2, .7); t3.add(gb);
  // Sales counter: the player serves from the near side, customers wait on the far side
  const ct = new T.Group(); ct.position.set(13, 0, 9); scene.add(ct);
  ct.add(M.mesh(M.box(5.2, 1.05, 1.4), M.mat('#ff5d8f'), 0, .525, 0));
  ct.add(M.mesh(M.box(5.4, .1, 1.6), M.mat('#fff3e6'), 0, 1.1, 0));
  ct.add(M.mesh(M.box(.6, .4, .5), M.mat('#3b2116'), 1.8, 1.35, .3));
  ct.add(M.mesh(M.box(.5, .06, .35), M.mat('#f5c542'), 1.8, 1.58, .22));
  for (const x of [-2.6, 2.6]) ct.add(M.mesh(M.cyl(.07, .07, 3.4, 8), M.mat('#fff3e6'), x, 1.7, -.75));
  for (let i = 0; i < 12; i++) {
    const st = M.mesh(M.box(.47, .08, 1.8), M.mat(i % 2 ? '#fff3e6' : '#ff5d8f'), -2.6 + .235 + i * .47, 3.4, -.1);
    st.rotation.x = .3; ct.add(st);
  }
  // Upgrade board on the left wall
  const bd = new T.Group(); bd.position.set(-19.8, 0, 5); bd.rotation.y = Math.PI / 4; scene.add(bd);
  for (const x of [-1.4, 1.4]) bd.add(M.mesh(M.box(.15, 3, .15), M.mat('#4a2a18'), x, 1.5, 0));
  const tex = M.canvasTex(512, 320, (g, w, h) => {
    g.fillStyle = '#7a4524'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c9a27a'; g.fillRect(12, 12, w - 24, h - 24);
    g.fillStyle = '#3b2116'; g.font = '54px "Lilita One", sans-serif'; g.textAlign = 'center'; g.fillText('UPGRADES', w / 2, 72);
    const notes = ['#fff3e6', '#ffd6e3', '#ffe9a8', '#d8f3ee'];
    for (let i = 0; i < 6; i++) { g.fillStyle = notes[i % 4]; g.fillRect(40 + (i % 3) * 150, 105 + (i / 3 | 0) * 100, 120, 80); g.fillStyle = '#ff5d8f'; g.beginPath(); g.arc(100 + (i % 3) * 150, 110 + (i / 3 | 0) * 100, 7, 0, 7); g.fill(); }
  });
  bd.add(M.mesh(M.box(3, 1.9, .12), new T.MeshLambertMaterial({ map: tex }), 0, 2.05, .1));
}

// a shelf on the back wall that fills up with the golden tickets you find
function buildTrophyShelf() {
  const g = new T.Group(); g.position.set(-2.5, 0, -16.9); scene.add(g);
  g.add(M.mesh(M.box(3.6, 1.3, .12), M.mat('#4a2414'), 0, 2.3, 0));
  g.add(M.mesh(M.box(3.8, .1, .4), M.mat('#7a4524'), 0, 1.62, .15));
  const dim = M.mat('#6b4a36'), gold = M.mat('#f5c542', { emissive: '#7a5a00' });
  for (let i = 0; i < TICKETS; i++) {
    const t = M.mesh(M.box(.56, .3, .04), dim, -1.36 + i * .68, 2.3, .09, false);
    t.userData = { dim, gold };
    g.add(t); trophies.push(t);
  }
  addLabel('Golden tickets', [-2.5, 3.35, -16.7], { scale: 2.6 });
}
function updateTrophies() {
  trophies.forEach((t, i) => { t.material = i < s.tickets ? t.userData.gold : t.userData.dim; t.scale.setScalar(i < s.tickets ? 1.12 : 1); });
}

// loose cardboard boxes and barrels you can bump around
function loosePiles() {
  const card = M.mat('#c08a52'), barrelMat = M.mat('#8c5a2b');
  const add = (m, hx, hy, hz, x, y, z, o) => {
    m.position.set(x, y, z);
    const b = world.add(new Body(m, hx, hy, hz, Object.assign({ mass: 1, bounce: .2, tag: 'prop' }, o)));
    b.rest = 99; return b;
  };
  for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) for (let y = 0; y < 2; y++)
    add(M.mesh(M.box(.7, .7, .7), card), .35, .35, .35, -2 + i * .72, .35 + y * .7, 4 + k * .72);
  for (let y = 0; y < 3; y++) add(M.mesh(M.box(.8, .6, .8), card), .4, .3, .4, 5, .3 + y * .6, 3.5);
  for (let i = 0; i < 4; i++) add(M.mesh(M.cyl(.4, .4, 1, 12), barrelMat), .4, .5, .4, -10 + i * .9, .5, 13, { mass: 2 });
}

/* ================= customers ================= */
const customers = [];
let custSpawnT = 1;
function waiting() { return customers.filter(c => c.state !== 'out'); }
function spawnCustomer() {
  const L = LOOKS[Math.random() * LOOKS.length | 0];
  const g = M.character({ coat: L.coat, apron: L.coat, noHat: true, hair: L.hair, skin: L.skin });
  g.position.set(ENTRY[0], 0, ENTRY[1]);
  scene.add(g);
  const box = M.giftBox(true); box.visible = false; g.userData.hands.add(box);
  customers.push({ g, state: 'in', box, hop: 0, face: Math.PI });
}
function updateCustomers(dt) {
  const crowd = mach ? s.fac.crowd : 0;
  if (waiting().length < 3 + crowd) {
    custSpawnT -= dt;
    if (custSpawnT <= 0) { spawnCustomer(); custSpawnT = (2.5 + Math.random() * 2) / (1 + .6 * crowd); }
  }
  const q = waiting();
  for (let i = customers.length - 1; i >= 0; i--) {
    const c = customers[i], p = c.g.position;
    const tgt = c.state === 'out' ? EXIT : SLOTS[q.indexOf(c)];
    const dx = tgt[0] - p.x, dz = tgt[1] - p.z, d = Math.hypot(dx, dz);
    let speed = 0;
    if (d > .08) {
      const sp = Math.min(2.8, d * 3);
      p.x += dx / d * sp * dt; p.z += dz / d * sp * dt;
      speed = sp;
      c.face = Math.atan2(dx, dz);
    } else if (c.state === 'out') {
      scene.remove(c.g); customers.splice(i, 1); continue;
    } else {
      c.state = 'wait';
      c.face = 0; // look across the counter at the player
    }
    let a = c.face - c.g.rotation.y; a = Math.atan2(Math.sin(a), Math.cos(a));
    c.g.rotation.y += a * Math.min(1, dt * 8);
    c.hop = Math.max(0, c.hop - dt * 2);
    p.y = Math.sin(c.hop * Math.PI) * .35;
    M.animate(c.g, dt, speed, c.state === 'out', false);
  }
  // the first customer in line shows the rush order sign
  const front = q[0];
  rushSign.visible = rush.active && !!front && front.state === 'wait';
  if (rushSign.visible) rushSign.position.set(front.g.position.x, 2.75 + Math.sin(performance.now() / 150) * .06, front.g.position.z);
}

/* ================= agents ================= */
function makeAgent(opts) {
  const g = M.character(opts);
  scene.add(g);
  const vis = { crate: M.crate(1), bars: [], box: M.giftBox(false) };
  const hands = g.userData.hands;
  vis.crate.position.y = .1; hands.add(vis.crate);
  hands.add(vis.box);
  for (let i = 0; i < MAX_TRAY; i++) { const b = M.bar(COLORS[0]); hands.add(b); vis.bars.push(b); }
  return { g, vis, carry: { kind: 'none' }, busy: null, vel: new T.Vector3(), speed: 0, worker: !!opts.worker, face: 0 };
}
function refreshCarry(a) {
  const c = a.carry, v = a.vis;
  v.crate.visible = c.kind === 'crate';
  const bars = c.bars || [];
  const packed = bars.filter(b => b.stage === 4).length;
  v.box.visible = c.kind === 'box' || packed > 0;
  v.box.userData.lid.visible = c.kind === 'box';
  v.box.position.y = .1;
  let y = packed ? .34 : 0;
  v.bars.forEach((g, i) => {
    const b = bars[i];
    if (!b || c.kind === 'box') { g.visible = false; return; }
    if (g.userData.color !== b.c) { g.userData.wrapper.children[0].material = M.mat(b.c); g.userData.color = b.c; }
    M.setBar(g, b.stage, b.t);
    if (b.stage < 4) { g.position.set(0, y, 0); y += .09; }
  });
  if (a === player) ui.handsDirty = true;
}
let player;
const workers = [];
function syncWorkers() {
  while (workers.length < crewCount()) {
    const col = CREW_COLORS[workers.length % CREW_COLORS.length];
    const w = makeAgent({ worker: true, coat: '#f7f3ee', apron: col, hat: 'cap', hatColor: col });
    w.g.position.set(STATIONS.lot.front[0] + 1, 0, STATIONS.lot.front[1] + 1 + workers.length);
    w.slot = workers.length;
    workers.push(w);
    refreshCarry(w);
  }
  while (workers.length > crewCount()) { const w = workers.pop(); scene.remove(w.g); }
}
// the gift's Robo helper (beta): a robot worker on shifts. It doesn't count as a hired worker.
let robo = null, dock = null;
const ROBO_CYCLE = ROBO_WORK + ROBO_CHARGE;
const roboWorking = () => s.robo.t < ROBO_WORK;
const roboLeft = () => (roboWorking() ? ROBO_WORK : ROBO_CYCLE) - s.robo.t;
const agents = () => robo ? [player, ...workers, ...sellers, robo] : [player, ...workers, ...sellers];
function syncRobo() {
  if (!s.gift || robo) return;
  robo = makeAgent({ worker: true, coat: '#aeb8c2', apron: '#3a86ff', skin: '#c9d1d8', pants: '#5b6670', hat: 'robo' });
  robo.robo = true; robo.slot = ROBO_SLOT; robo.on = roboWorking();
  // its own material: cached materials are shared, and this light changes colour
  robo.light = robo.g.userData.hat.userData.light;
  robo.light.material = new T.MeshBasicMaterial({ color: '#7fd8ff' });
  robo.g.position.set(DOCK[0], 0, DOCK[1]);
  refreshCarry(robo);
  if (!dock) {
    dock = new T.Group(); dock.position.set(DOCK[0], 0, DOCK[1]); scene.add(dock);
    dock.add(M.mesh(M.cyl(.8, .8, .04, 24), M.mat('#1d2b36'), 0, .02, 0, false));
    const glow = new T.Mesh(new T.RingGeometry(.8, .95, 32), new T.MeshBasicMaterial({ color: '#7fd8ff', transparent: true, opacity: .8 }));
    glow.rotation.x = -Math.PI / 2; glow.position.y = .045; dock.add(glow);
    addLabel('Robo dock', [DOCK[0], 3.1, DOCK[1]], { scale: 2.2 });
  }
}
function updateRobo(dt) {
  s.robo.t = (s.robo.t + dt) % ROBO_CYCLE;
  const on = roboWorking();
  if (on !== robo.on) {
    robo.on = on;
    log(on ? 'The Robo helper is charged and back at work.' : 'The Robo helper goes to its dock to charge.');
  }
  updateWorker(robo, dt, on ? null : DOCK);
  robo.light.material.color.set(on ? '#7fd8ff' : Math.sin(performance.now() / 250) > 0 ? '#ffb02e' : '#5a3a00');
}
function dressPlayer() {
  const ap = APRONS.find(x => x.id === s.wardrobe.apron) || APRONS[0];
  M.dress(player.g, ap.color, s.wardrobe.hat);
}

/* ---------- Factory setup: the machine line along the near wall ---------- */
// Bars ride the belt through three arches (unwrap and ticket check, wrap, seal) and are boxed
// onto a shelf; counter sellers carry the boxes to the Sales counter, one per waiting customer.
let mach = null;
const sellers = [];
const facRate = () => .6 * (1 + .4 * s.fac.speed) * (1 + s.fac.wide); // bars a second
const BAR_GAP = 1.1, PER_LANE = Math.ceil((BELT.x1 - BELT.x0) / BAR_GAP);
function buildMachine() {
  const g = new T.Group(); scene.add(g);
  const L = BELT.x1 - BELT.x0, cx = (BELT.x0 + BELT.x1) / 2, steel = M.mat('#8d99a6'), dk = M.mat('#4b5560');
  g.add(M.mesh(M.box(L, .8, 1.5), steel, cx, .42, BELT.z));
  g.add(M.mesh(M.box(L, .1, 1.4), M.mat('#2b2f36'), cx, .86, BELT.z, false));
  for (let x = BELT.x0 + .5; x < BELT.x1; x += 2) g.add(M.mesh(M.box(.08, .02, 1.4), dk, x, .92, BELT.z, false));
  g.add(M.mesh(M.box(1.6, 1.8, 1.8), M.mat('#ff5d8f'), BELT.x0 - .7, .9, BELT.z)); // hopper fed from Lot M
  g.add(M.mesh(M.box(1.2, .2, 1.2), M.crateMaterial(), BELT.x0 - .7, 1.9, BELT.z, false));
  for (const [x, c] of ARCHES) {
    for (const dz of [-.85, .85]) g.add(M.mesh(M.box(.16, 2, .16), dk, x, 1, BELT.z + dz));
    g.add(M.mesh(M.box(.5, .3, 1.9), M.mat(c), x, 2.05, BELT.z));
  }
  // the shelf at the end, where finished boxes wait for a seller
  g.add(M.mesh(M.box(2, 1, 2.4), M.mat('#c08a52'), 7.2, .5, 14.95));
  const boxes = [];
  for (let i = 0; i < 8; i++) { const b = M.giftBox(true); b.position.set(6.75 + (i % 2) * .9, 1.15 + (i / 4 | 0) * .55, 14.5 + ((i >> 1) % 2) * .9); b.visible = false; g.add(b); boxes.push(b); }
  const bars = [];
  for (let i = 0; i < PER_LANE * 3; i++) { const b = M.bar(COLORS[i % COLORS.length]); b.userData.st = -1; g.add(b); bars.push(b); }
  const cols = [world.addStatic(BELT.x0 - 1.5, BELT.z - .9, BELT.x1, BELT.z + .9, 2)];
  STATIONS.mout = { id: 'mout', name: 'Machine boxes', front: [7.2, 12.7], box: [6.2, 13.75, 8.2, 16.15, 1.1] };
  const st = STATIONS.mout, b = st.box;
  st.collider = world.addStatic(b[0], b[1], b[2], b[3], b[4]); cols.push(st.collider);
  st.center = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  const lbl = [addLabel('Factory setup', [-5, 3.3, BELT.z], { scale: 2.8 }), addLabel('Machine boxes', [7.2, 3, 15], { scale: 2.4 })];
  mach = { g, boxes, bars, cols, lbl, off: 0 };
}
function syncMachine() {
  if (s.fac.built && !mach) buildMachine();
  if (!s.fac.built && mach) {
    scene.remove(mach.g);
    for (const c of mach.cols) { const i = world.statics.indexOf(c); if (i >= 0) world.statics.splice(i, 1); }
    for (const l of mach.lbl) { scene.remove(l); const i = labels.findIndex(o => o.l === l); if (i >= 0) labels.splice(i, 1); }
    delete STATIONS.mout; mach = null;
  }
  syncSellers();
}
function syncSellers() {
  const n = mach ? 1 + s.fac.sell : 0;
  while (sellers.length < n) {
    const w = makeAgent({ worker: true, coat: '#fff3e6', apron: '#ff5d8f', hat: 'cap', hatColor: '#ff5d8f' });
    w.seller = true; w.slot = sellers.length + 3;
    w.g.position.set(7.2 - sellers.length * .8, 0, 12.2);
    sellers.push(w); refreshCarry(w);
  }
  while (sellers.length > n) scene.remove(sellers.pop().g);
}
function machineBar() {
  if (s.lot < 1) { s.lot = LOT_SIZE; s.lotNo++; log('Lot M is empty. A fresh lot of 1,000,000 bars arrives.'); }
  s.lot--; s.opened++; s.fac.made++;
  if (Math.random() < chance()) foundTicket(' by the machine', new T.Vector3(ARCHES[0][0], 1.4, BELT.z));
  if (s.fac.made % TRAY === 0) s.fac.stock++;
  ui.dirty = true;
}
function updateMachine(dt) {
  const f = s.fac, full = f.stock >= shelfMax(f.stack);
  if (!full) {
    f.acc += dt * facRate();
    while (f.acc >= 1 && f.stock < shelfMax(f.stack)) { f.acc--; machineBar(); }
  }
  // what you see: bars sliding along the belt, changing look as they pass each arch
  mach.off = (mach.off + dt * (full ? 0 : 1.2 * (1 + .4 * f.speed))) % BAR_GAP;
  const lanes = 1 + f.wide, span = lanes > 1 ? .9 / (lanes - 1) : 0;
  mach.bars.forEach((b, i) => {
    const lane = i / PER_LANE | 0, k = i % PER_LANE;
    if (lane >= lanes) { b.visible = false; return; }
    const x = BELT.x0 + .3 + k * BAR_GAP + mach.off + (lane % 2) * BAR_GAP / 2;
    if (x > BELT.x1 - .3) { b.visible = false; return; }
    b.visible = true;
    b.position.set(x, .95, BELT.z - (lanes > 1 ? .45 : 0) + lane * span);
    const st = x < ARCHES[0][0] ? 0 : x < ARCHES[1][0] ? 1 : x < ARCHES[2][0] ? 2 : 3;
    if (b.userData.st !== st) { b.userData.st = st; M.setBar(b, st, false); }
  });
  mach.boxes.forEach((b, i) => b.visible = i < Math.min(8, f.stock));
}
function takeMachineBox(a) {
  if (s.fac.stock <= 0) return;
  s.fac.stock--;
  a.carry = { kind: 'box', bars: Array.from({ length: TRAY }, () => ({ stage: 4, c: COLORS[Math.random() * COLORS.length | 0], t: false })) };
  refreshCarry(a);
  if (!a.worker) sfx.crate();
  ui.dirty = true; save();
}

function nextStation(a) {
  const c = a.carry;
  if (a.seller) return c.kind === 'box' ? 'sell' : 'mout';
  if (c.kind === 'none') return 'lot';
  if (c.kind === 'crate') return 'open';
  if (c.kind === 'box') return 'sell';
  const m = Math.min(...c.bars.map(b => b.stage));
  return ['open', 'wrap', 'seal', 'pack'][m] || 'pack';
}

// circle-vs-box collision against tables, walls and vats
function collide(p, r) {
  for (const st of world.statics) {
    const cx = Math.max(st.minx, Math.min(p.x, st.maxx)), cz = Math.max(st.minz, Math.min(p.z, st.maxz));
    const dx = p.x - cx, dz = p.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 < 1e-6) { // centre inside the box: push out the short way
      const l = p.x - st.minx, rr = st.maxx - p.x, t = p.z - st.minz, b = st.maxz - p.z, m = Math.min(l, rr, t, b);
      if (m === l) p.x = st.minx - r; else if (m === rr) p.x = st.maxx + r; else if (m === t) p.z = st.minz - r; else p.z = st.maxz + r;
      continue;
    }
    const d = Math.sqrt(d2);
    p.x = cx + dx / d * r; p.z = cz + dz / d * r;
  }
  p.x = Math.max(-BOUNDS.x, Math.min(BOUNDS.x, p.x));
  p.z = Math.max(-BOUNDS.z, Math.min(BOUNDS.z, p.z));
}
// workers walk around tables and the counter instead of into them
function segHitsBox(ax, az, bx, bz, e) {
  let t0 = 0, t1 = 1;
  for (const [a, d, mn, mx] of [[ax, bx - ax, e.minx, e.maxx], [az, bz - az, e.minz, e.maxz]]) {
    if (Math.abs(d) < 1e-9) { if (a < mn || a > mx) return false; continue; }
    let ta = (mn - a) / d, tb = (mx - a) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 > t1) return false;
  }
  return true;
}
function steer(p, tx, tz, r, avoid) {
  const pad = r + .1;
  let best = null, bd = Infinity;
  for (const st of world.statics) {
    if (st.wall) continue;
    const e = { minx: st.minx - pad, minz: st.minz - pad, maxx: st.maxx + pad, maxz: st.maxz + pad };
    if (tx > e.minx && tx < e.maxx && tz > e.minz && tz < e.maxz) continue;
    if (!segHitsBox(p.x, p.z, tx, tz, e)) continue;
    const d = Math.hypot((e.minx + e.maxx) / 2 - p.x, (e.minz + e.maxz) / 2 - p.z);
    if (d < bd) { bd = d; best = e; }
  }
  if (!best) return [tx, tz];
  const m = .4;
  let bc = null, bl = Infinity;
  for (const c of [[best.minx - m, best.minz - m], [best.maxx + m, best.minz - m], [best.minx - m, best.maxz + m], [best.maxx + m, best.maxz + m]]) {
    if (Math.hypot(c[0] - p.x, c[1] - p.z) < .3) continue; // already at this corner
    if (avoid && Math.hypot(c[0] - avoid[0], c[1] - avoid[1]) < .3) continue; // the corner we just left
    // only corners we can walk to in a straight line, without cutting through the box
    if (segHitsBox(p.x, p.z, c[0], c[1], { minx: best.minx + .05, minz: best.minz + .05, maxx: best.maxx - .05, maxz: best.maxz - .05 })) continue;
    const l = Math.hypot(c[0] - p.x, c[1] - p.z) + Math.hypot(tx - c[0], tz - c[1]);
    if (l < bl) { bl = l; bc = c; }
  }
  return bc || [tx, tz];
}
function distToStation(p, st) {
  const c = st.collider;
  const dx = Math.max(c.minx - p.x, 0, p.x - c.maxx), dz = Math.max(c.minz - p.z, 0, p.z - c.maxz);
  return Math.hypot(dx, dz);
}
function nearestStation(p) {
  let best = null, bd = 1.35;
  for (const st of Object.values(STATIONS)) {
    const d = Math.min(distToStation(p, st), Math.hypot(p.x - st.front[0], p.z - st.front[1]) - .6);
    if (d < bd) { bd = d; best = st; }
  }
  return best;
}
function face(a, x, z) { a.face = Math.atan2(x - a.g.position.x, z - a.g.position.z); }
function turn(a, dt) {
  let d = a.face - a.g.rotation.y;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  a.g.rotation.y += d * Math.min(1, dt * 12);
}

/* ================= actions ================= */
function actionFor(a, st) {
  // Quick fingers speeds up every table job, unwrapping included; workers get Worker training on top
  const c = a.carry, slow = a.worker ? crewSlow() : 1, fast = 1 / (1 + s.up.fingers);
  const idx = stage => c.kind === 'bars' ? c.bars.findIndex(b => b.stage === stage) : -1;
  switch (st.id) {
    case 'lot':
      if (c.kind === 'none') return { dur: .45 * slow, label: 'Taking a crate', done: () => takeCrate(a) };
      break;
    case 'open':
      if (c.kind === 'crate') return { dur: .7 * fast * slow, label: 'Opening the crate', done: () => openCrate(a) };
      if (idx(0) >= 0) { const i = idx(0); return { dur: .5 * fast * slow, label: `Unwrapping bar ${i + 1} of ${c.bars.length}`, done: () => unwrap(a, i) }; }
      break;
    case 'wrap':
      if (idx(1) >= 0) { const i = idx(1); return { dur: .55 * fast * slow, label: `Rewrapping bar ${i + 1}`, done: () => stage(a, i, 2, sfx.wrap) }; }
      break;
    case 'seal':
      if (idx(2) >= 0) { const i = idx(2); return { dur: .5 * fast * slow, label: `Sealing bar ${i + 1}`, done: () => stage(a, i, 3, sfx.seal) }; }
      break;
    case 'pack':
      if (idx(3) >= 0) { const i = idx(3); return { dur: .5 * fast * slow, label: `Packing bar ${i + 1} into the box`, done: () => stage(a, i, 4, sfx.pack) }; }
      break;
    case 'mout':
      if (c.kind === 'none' && s.fac.stock > 0) return { dur: .35 * slow, label: 'Taking a box from the machine', done: () => takeMachineBox(a) };
      break;
    case 'sell':
      // counter sellers wait for a customer at the counter; you and the workers can always sell
      if (c.kind === 'box' && (!a.seller || waiting().some(q => q.state === 'wait'))) return { dur: .45 * slow, label: 'Selling the box', done: () => sellBox(a) };
      break;
  }
  return null;
}
function handsPos(a) { const v = new T.Vector3(); a.vis.crate.getWorldPosition(v); return v; }

function takeCrate(a) {
  const n = tray();
  if (s.lot < n) { s.lot = LOT_SIZE; s.lotNo++; log('Lot M is empty. A fresh lot of 1,000,000 bars arrives.'); }
  s.lot -= n;
  a.carry = { kind: 'crate', n };
  refreshCarry(a);
  if (!a.worker) sfx.crate();
  ui.dirty = true; save();
}
function openCrate(a) {
  const p = handsPos(a);
  a.carry = { kind: 'bars', bars: Array.from({ length: Math.min(MAX_TRAY, a.carry.n || tray()) }, () => ({ stage: 0, c: COLORS[Math.random() * COLORS.length | 0], t: false })) };
  refreshCarry(a);
  // lid and flaps fly off; the empty crate gets tossed aside
  const side = new T.Vector3(Math.cos(a.g.rotation.y), 0, -Math.sin(a.g.rotation.y));
  for (let i = 0; i < 3; i++) {
    const m = M.mesh(M.box(.8, .05, .3), M.crateMaterial()); m.position.copy(p).y += .35;
    world.add(new Body(m, .4, .03, .15, { life: 7, bounce: .3, mass: .3 })).push((Math.random() - .5) * 4, 5 + Math.random() * 2, (Math.random() - .5) * 4, 14);
  }
  const em = M.crate(1); em.position.copy(p).addScaledVector(side, .9);
  world.add(new Body(em, .4, .275, .3, { life: 14, bounce: .3, mass: .8 })).push(side.x * 4, 3, side.z * 4, 8);
  if (!a.worker) sfx.open();
  save();
}
function unwrap(a, i) {
  const b = a.carry.bars[i];
  const ch = chance();
  b.stage = 1; s.opened++;
  if (s.boost.luck > 0) s.boost.luck--;
  const p = handsPos(a);
  const m = M.mesh(M.box(.26, .02, .16), M.mat(b.c), p.x, p.y + .3, p.z);
  world.add(new Body(m, .13, .02, .08, { life: 5, bounce: .35, mass: .1 })).push((Math.random() - .5) * 3, 4, (Math.random() - .5) * 3, 16);
  if (Math.random() < ch) {
    b.t = true; refreshCarry(a);
    foundTicket(a.robo ? ' by the Robo helper' : a.worker ? ' by a worker' : '', p);
  } else if (!a.worker) sfx.unwrap();
  refreshCarry(a);
  ui.dirty = true; save();
}
function foundTicket(by, p) {
  s.tickets++;
  const prize = ticketPrize(s.tickets);
  s.money += prize; s.earned += prize;
  log(`Golden ticket #${s.tickets} found in bar ${fmt(s.opened)}${by}! +${money(prize)}`);
  sfx.ticket(); confetti(p);
  floatAt(p, 'TICKET!');
  updateTrophies();
  showTicket(prize);
  emit('cth:progress', progress());
}
function stage(a, i, to, sound) {
  const b = a.carry.bars[i];
  b.stage = to; b.t = false;
  if (to === 4 && a.carry.bars.every(x => x.stage === 4)) a.carry.kind = 'box';
  refreshCarry(a);
  if (to === 3) sealFlash = .5;
  if (!a.worker) sound();
  save();
}
const sales = [];
function sellBox(a) {
  const p = handsPos(a);
  let price = boxPrice(a.carry.bars ? a.carry.bars.length : tray()) * (doubleCash() ? 2 : 1), extra = '';
  if (rush.active) {
    s.money += price; s.earned += price; s.rushes++;
    log(`Rush order filled! +${money(price)} bonus.`);
    extra = ' rush!';
    rush.active = false; rush.next = 60 + Math.random() * 45;
  }
  a.carry = { kind: 'none' };
  refreshCarry(a);
  s.money += price; s.earned += price; s.boxes++;
  const front = waiting()[0];
  const to = front && front.state === 'wait' ? front.g.position.clone().add(new T.Vector3(0, 1.05, .6)) : new T.Vector3(SLOTS[0][0], 1.2, SLOTS[0][1]);
  const bx = M.giftBox(true); bx.position.copy(p); scene.add(bx);
  sales.push({ m: bx, t: 0, from: p.clone(), mid: new T.Vector3(13 + (Math.random() - .5) * 1.6, 1.4, 9), to, cust: front && front.state === 'wait' ? front : null });
  floatAt(new T.Vector3(13, 2.6, 9), '+' + money(price * (extra ? 2 : 1)) + extra);
  sfx.sell();
  ui.dirty = true; save();
}

/* ================= rush orders & bonuses ================= */
const rush = { active: false, left: 0, next: 35 };
function updateRush(dt) {
  if (s.boxes < 1) return;
  if (!rush.active) {
    rush.next -= dt;
    if (rush.next <= 0 && waiting().some(c => c.state === 'wait')) {
      rush.active = true; rush.left = 45;
      log('Rush order! Sell a box within 45 seconds for double pay.');
      sfx.rush();
    }
  } else {
    rush.left -= dt;
    if (rush.left <= 0) {
      rush.active = false; rush.next = 60 + Math.random() * 45;
      log('The rush customer got tired of waiting.');
    }
  }
}
const OFFERS = [
  { id: 'cash', name: 'Double cash', desc: 'Every box sells for 2× for 60 seconds',
    give() { s.boost.cashUntil = Math.max(s.played, s.boost.cashUntil) + 60000; log('Bonus: double cash for 60 seconds!'); } },
  { id: 'luck', name: 'Lucky bars', desc: 'Ticket chance ×2 on your next 10 bars',
    ok: () => s.tickets < TICKETS, why: 'All tickets found',
    give() { s.boost.luck += 10; log('Bonus: the next 10 bars have double ticket luck!'); } },
  { id: 'box', name: 'Ready-made box', desc: 'A full box of sealed bars appears in your hands, ready to sell',
    ok: () => player.carry.kind === 'none', why: 'Empty your hands first',
    give() { player.carry = { kind: 'box', bars: Array.from({ length: tray() }, () => ({ stage: 4, c: COLORS[Math.random() * COLORS.length | 0], t: false })) }; refreshCarry(player); log('Bonus: a ready-made box! Take it to the Sales counter.'); } }
];
function renderBonus() {
  const cd = CTHAds.cooldownLeft();
  $('bonusNote').textContent = (CTHAds.provider === 'test' ? 'Test mode: no real ads yet. ' : '') +
    (cd > 0 ? `Next bonus in ${clock(cd / 1000)}.` : 'Watch a short ad to get one bonus.');
  const html = OFFERS.map(o => {
    const ok = !o.ok || o.ok();
    return `<div class="up"><h3>${o.name}</h3><p>${ok ? o.desc : o.why}</p><button class="btn" data-offer="${o.id}" ${cd > 0 || !ok ? 'disabled' : ''}>Watch ad</button></div>`;
  }).join('');
  if (html !== ui.offersHtml) { ui.offersHtml = html; $('offers').innerHTML = html; }
}
$('offers').addEventListener('click', async e => {
  const b = e.target.closest('[data-offer]'); if (!b || b.disabled) return;
  const o = OFFERS.find(x => x.id === b.dataset.offer);
  $('bonus').classList.remove('show');
  const ok = await CTHAds.showRewarded();
  if (ok) { o.give(); sfx.bonus(); ui.dirty = true; save(); window.CTHStats && CTHStats.count('ad_done'); }
  else log('No bonus this time: the ad was not finished.');
  last = performance.now();
});

/* ================= effects ================= */
let sealFlash = 0;
const CONF = 90, confPos = new Float32Array(CONF * 3), confVel = new Float32Array(CONF * 3);
const confGeo = new T.BufferGeometry(); confGeo.setAttribute('position', new T.BufferAttribute(confPos, 3));
const confPts = new T.Points(confGeo, new T.PointsMaterial({ color: '#f5c542', size: .16 }));
confPts.visible = false; confPts.frustumCulled = false; scene.add(confPts);
let confT = 0;
function confetti(p) {
  for (let i = 0; i < CONF; i++) {
    confPos.set([p.x, p.y + .3, p.z], i * 3);
    const a = Math.random() * 6.28, r = 2 + Math.random() * 3;
    confVel.set([Math.cos(a) * r, 5 + Math.random() * 5, Math.sin(a) * r], i * 3);
  }
  confT = 2; confPts.visible = true;
}
const tmpV = new T.Vector3();
function floatAt(p, text) {
  tmpV.copy(p).project(camera);
  const f = document.createElement('div');
  f.className = 'float'; f.textContent = text;
  f.style.left = ((tmpV.x + 1) / 2 * innerWidth) + 'px';
  f.style.top = ((1 - tmpV.y) / 2 * innerHeight - 20) + 'px';
  document.body.appendChild(f); setTimeout(() => f.remove(), 1300);
  const m = $('money'); m.classList.remove('pop'); void m.offsetWidth; m.classList.add('pop');
}

/* ================= UI ================= */
const ui = { dirty: true, hint: '', handsDirty: true, handsKey: '', fxT: 0 };
$('tix').innerHTML = Array.from({ length: TICKETS }, () => '<i></i>').join('');
$('shop').innerHTML = UP.map(u => `<div class="up"><h3>${u.name}<em data-l></em></h3><p data-d></p><button class="btn" data-buy="${u.id}"></button></div>`).join('');
const shopRows = [...$('shop').children];
$('shop').addEventListener('click', e => { const b = e.target.closest('[data-buy]'); if (b) buy(b.dataset.buy); });
function buy(id) {
  const u = UP.find(x => x.id === id), l = s.up[id], c = u.cost(l);
  if (l >= u.max || s.money < c) return;
  s.money -= c; s.up[id]++;
  log(`Bought ${u.name}${u.max > 1 ? ' level ' + s.up[id] : ''}.`);
  sfx.buy();
  if (id === 'helper') syncWorkers();
  ui.dirty = true; renderUI(); save();
}
// progress for other scripts on the page (the website's leaderboard listens for these)
function progress() { return { hunts: s.hunts, tickets: s.tickets, opened: s.opened, boxes: s.boxes, earned: Math.floor(s.earned), rank: rankOf(s.hunts) }; }
function emit(name, detail) { try { dispatchEvent(new CustomEvent(name, { detail })); } catch (e) { } }
// flush(): write the newest progress to storage now; freeze(): stop saving (before a moved-in save reloads the page)
window.CTHGame = { progress, flush: () => saveNow(), freeze() { frozen = true; clearTimeout(saveT); } };
// Ticket office (sell a full set of tickets) and the Golden store (paid in golden stars)
function renderOffice() {
  const full = s.tickets >= TICKETS;
  const next = RANKS.find(r => r[0] > s.hunts);
  const html = `<div class="up"><h3>${rankOf(s.hunts)}<em>${s.hunts} hunt${s.hunts === 1 ? '' : 's'} done · ★ ${s.stars}</em></h3>` +
    `<p>${full ? `All 5 tickets found! Sell them for ${money(officePays())} and 5 golden stars, and start hunt ${s.hunts + 2}.`
      : `Hunt ${s.hunts + 1}: ${s.tickets} of 5 tickets found. Find all 5 to sell them here${next ? ` and move up to ${next[1]}` : ''}.`}</p>` +
    `<button class="btn" data-office ${full ? '' : 'disabled'}>${full ? 'Sell 5 tickets' : `${s.tickets}/5`}</button></div>`;
  if (html !== ui.officeHtml) { ui.officeHtml = html; $('office').innerHTML = html; }
  const g = s.hunts < 1 ? `<p class="locked">Find all 5 golden tickets and sell them at the Ticket office to open the Golden store.</p>` :
    GOLD.map(x => {
      const own = hasGold(x.id);
      return `<div class="up"><h3>${x.name}<em>${own ? 'Owned' : '★ ' + x.stars}</em></h3><p>${x.desc}</p>` +
        `<button class="btn" data-gold="${x.id}" ${own || s.stars < x.stars ? 'disabled' : ''}>${own ? (x.kind ? 'In wardrobe' : 'Owned') : '★ ' + x.stars}</button></div>`;
    }).join('');
  if (g !== ui.goldHtml) { ui.goldHtml = g; $('gstore').innerHTML = g; }
  const f = s.fac;
  const fh = !f.built && s.hunts < FAC_UNLOCK ?
    `<p class="locked">Sell all 5 golden tickets twice (${s.hunts}/${FAC_UNLOCK} done) to unlock the Factory setup: a machine line that unwraps, checks for tickets, wraps and boxes bars by itself, with sellers at the counter.</p>` :
    !f.built ? `<div class="up"><h3>Machine line<em>Unlocked</em></h3><p>A belt runs bars past the unwrap, wrap and seal arches into boxes, and finds golden tickets on the way. A seller carries the boxes to the counter.</p>` +
      `<button class="btn" data-fac="build" ${s.money < FAC_COST ? 'disabled' : ''}>${money(FAC_COST)}</button></div>` :
    `<p class="locked">Machine line: ${(facRate()).toFixed(1)} bars a second, ${1 + f.sell} seller${f.sell ? 's' : ''}, shelf for ${shelfMax(f.stack)} boxes.</p>` +
    FAC_UP.map(u => {
      const l = f[u.id], maxed = l >= u.max, c = u.cost(l);
      return `<div class="up"><h3>${u.name}<em>Lv ${l}/${u.max}</em></h3><p>${u.desc(l)}</p><button class="btn" data-fac="${u.id}" ${maxed || s.money < c ? 'disabled' : ''}>${maxed ? 'Maxed' : money(c)}</button></div>`;
    }).join('');
  if (fh !== ui.facHtml) { ui.facHtml = fh; $('fac').innerHTML = fh; }
}
$('fac').addEventListener('click', e => {
  const b = e.target.closest('[data-fac]'); if (!b || b.disabled) return;
  const id = b.dataset.fac, f = s.fac;
  if (id === 'build') {
    if (f.built || s.hunts < FAC_UNLOCK || s.money < FAC_COST) return;
    s.money -= FAC_COST; f.built = true; syncMachine();
    log('The machine line is running! Boxes wait on the shelf for your sellers.');
  } else {
    const u = FAC_UP.find(x => x.id === id), l = f[id];
    if (!u || !f.built || l >= u.max || s.money < u.cost(l)) return;
    s.money -= u.cost(l); f[id]++;
    if (id === 'sell') syncSellers();
    log(`Factory setup: ${u.name} level ${f[id]}.`);
  }
  sfx.buy(); ui.dirty = true; renderUI(); save();
});
$('office').addEventListener('click', e => { if (e.target.closest('[data-office]')) sellTickets(); });
$('gstore').addEventListener('click', e => {
  const b = e.target.closest('[data-gold]'); if (!b) return;
  const x = GOLD.find(g => g.id === b.dataset.gold);
  if (!x || hasGold(x.id) || s.stars < x.stars || s.hunts < 1) return;
  s.stars -= x.stars; s.gold.push(x.id);
  if (x.kind) { if (!s.wardrobe.own.includes(x.id)) s.wardrobe.own.push(x.id); s.wardrobe[x.kind] = x.id; dressPlayer(); }
  if (x.id === 'crew') syncWorkers();
  log(`Golden store: ${x.name}!`); sfx.buy();
  ui.dirty = true; renderUI(); save();
});
$('wardrobe').addEventListener('click', e => {
  const b = e.target.closest('[data-wear]'); if (!b) return;
  const [kind, id] = b.dataset.wear.split(':');
  const item = (kind === 'apron' ? APRONS : HATS).find(x => x.id === id);
  const W = s.wardrobe;
  if (!W.own.includes(id)) {
    if (item.gift) { closeOverlay('panel'); openGift(false); return; } // gift items come with the gift code
    if (s.money < item.cost) return;
    s.money -= item.cost; W.own.push(id);
    log(`Bought the ${item.name}.`); sfx.buy();
  }
  W[kind] = id;
  dressPlayer();
  ui.dirty = true; renderUI(); save();
});
function statsHTML() {
  const ch = chance();
  return [['Rank', rankOf(s.hunts)], ['Ticket chance', ch ? '1 in ' + fmt(Math.round(1 / ch)) : 'all found'], ['Bars opened', fmt(s.opened)],
    ['Boxes sold', fmt(s.boxes)], ['Box price', money(boxPrice())], ['Total earned', money(s.earned)]]
    .map(([k, v]) => `<span>${k} <b>${v}</b></span>`).join('');
}
function renderUI() {
  ui.dirty = false;
  $('money').textContent = money(s.money);
  $('lot').textContent = fmt(s.lot);
  [...$('tix').children].forEach((t, i) => t.classList.toggle('on', i < s.tickets));
  $('tixLbl').textContent = s.hunts ? `Hunt ${s.hunts + 1} tickets` : 'Golden tickets';
  renderOffice();
  const st = statsHTML();
  $('stats').innerHTML = st; $('shopStats').innerHTML = st;
  UP.forEach((u, i) => {
    const r = shopRows[i], l = s.up[u.id], maxed = l >= u.max, c = u.cost(l), btn = r.querySelector('button');
    r.querySelector('[data-l]').textContent = u.max > 1 ? `Lv ${l}/${u.max}` : (l ? 'Bought' : '');
    r.querySelector('[data-d]').textContent = u.desc(l);
    btn.textContent = maxed ? 'Maxed' : money(c);
    btn.disabled = maxed || s.money < c;
  });
  const W = s.wardrobe;
  // gift items show where gift codes can be used (the website), or once they're owned;
  // Golden store outfits show once they're bought
  $('wardrobe').innerHTML = [...APRONS.map(x => ['apron', x]), ...HATS.map(x => ['hat', x])].filter(([, x]) => x.golden ? W.own.includes(x.id) : !x.gift || WEB || W.own.includes(x.id)).map(([kind, x]) => {
    const own = W.own.includes(x.id), on = W[kind] === x.id;
    const sub = on ? 'Wearing' : own ? 'Wear it' : x.gift ? 'Gift code' : money(x.cost);
    return `<button data-wear="${kind}:${x.id}" class="${on ? 'on' : ''}" ${!own && !x.gift && s.money < x.cost ? 'disabled' : ''}><span class="sw" style="background:${x.color}"></span><span>${x.name}<small>${sub}</small></span></button>`;
  }).join('');
  $('log').innerHTML = s.log.map(() => '<li></li>').join('');
  [...$('log').children].forEach((li, i) => li.textContent = s.log[i]);
  $('sound').textContent = s.sound ? 'Sound on' : 'Sound off';
  $('sound').setAttribute('aria-pressed', s.sound);
  $('music').textContent = 'Music: ' + (s.music ? 'on' : 'off');
  renderUndo();
  if (lotSign && lotSign.userData.shown !== s.lot) { lotSign.userData.shown = s.lot; lotSign.userData.set('LOT M', fmt(s.lot) + ' bars'); }
  if ($('bonus').classList.contains('show')) renderBonus();
}
// small strip that shows what the player is holding (the body can hide it in 3D)
function barSVG(b) {
  const c = b.c, ends = `<rect x="3" y="1" width="18" height="5" rx="1" fill="#c9d1d8"/><rect x="3" y="34" width="18" height="5" rx="1" fill="#c9d1d8"/>`;
  const wrapper = `${ends}<rect x="2" y="5" width="20" height="30" rx="2" fill="${c}"/><rect x="5" y="16" width="14" height="8" rx="4" fill="#fff3e6"/>`;
  if (b.stage === 0) return `<svg viewBox="0 0 24 40">${wrapper}</svg>`;
  if (b.stage === 1) return `<svg viewBox="0 0 24 40"><rect x="1" y="2" width="22" height="36" rx="2" fill="#dfe5ea"/><rect x="4" y="5" width="16" height="30" rx="1" fill="#5a2d18"/><path d="M4 12.5h16M4 20h16M4 27.5h16M12 5v30" stroke="#3f1e10" stroke-width="1.2"/>${b.t ? '<rect x="0" y="14" width="24" height="12" rx="2" fill="#f5c542" stroke="#b8860b"/><text x="12" y="23" font-size="7" text-anchor="middle" fill="#6b4500" font-family="sans-serif" font-weight="800">TICKET</text>' : ''}</svg>`;
  if (b.stage <= 3) return `<svg viewBox="0 0 24 40"><g transform="rotate(-7 12 20)">${wrapper}</g>${b.stage === 3 ? '<circle cx="17" cy="31" r="5" fill="#f5c542" stroke="#b8860b" stroke-width="1.5"/>' : ''}</svg>`;
  return `<svg viewBox="0 0 24 40"><rect x="2" y="12" width="20" height="26" rx="2" fill="#c08a52"/><rect x="1" y="9" width="22" height="6" rx="1" fill="#d9a46a"/><rect x="10" y="9" width="4" height="29" fill="#ff5d8f"/></svg>`;
}
function renderHands() {
  const c = player.carry;
  const key = JSON.stringify(c);
  if (key === ui.handsKey) return;
  ui.handsKey = key;
  let html = '';
  if (c.kind === 'crate') html = `<svg class="wide" viewBox="0 0 52 40"><rect x="2" y="6" width="48" height="32" rx="3" fill="#b98146" stroke="#6b4120" stroke-width="2"/><rect x="22" y="6" width="8" height="32" fill="#d9b98a"/><text x="11" y="28" font-size="14" fill="#6b4120" font-family="sans-serif" font-weight="800">M</text></svg>`;
  else if (c.kind === 'box') html = `<svg class="wide" viewBox="0 0 52 40"><rect x="3" y="12" width="46" height="26" rx="3" fill="#c08a52"/><rect x="1" y="7" width="50" height="8" rx="2" fill="#d9a46a"/><rect x="23" y="7" width="6" height="31" fill="#ff5d8f"/><rect x="1" y="17" width="50" height="5" fill="#ff5d8f"/></svg>`;
  else if (c.kind === 'bars') html = c.bars.map(barSVG).join('');
  $('hands').innerHTML = html;
  $('hands').classList.toggle('many', c.kind === 'bars' && c.bars.length > TRAY);
}
function renderEffects() {
  const fx = [];
  if (rush.active) fx.push(`<div class="fx rush">Rush order · ${clock(rush.left)} · 2× pay</div>`);
  if (doubleCash()) fx.push(`<div class="fx gold">Double cash · ${clock((s.boost.cashUntil - s.played) / 1000)}</div>`);
  if (s.boost.luck > 0 && s.tickets < TICKETS) fx.push(`<div class="fx gold">Lucky bars · ${s.boost.luck} left</div>`);
  if (s.tickets >= TICKETS) fx.push(`<div class="fx gold">5 tickets to sell · Upgrade board</div>`);
  if (mach && s.fac.stock >= shelfMax(s.fac.stack)) fx.push(`<div class="fx">Machine shelf full · ${s.fac.stock} boxes</div>`);
  if (robo) fx.push(`<div class="fx robo">Robo helper · ${roboWorking() ? 'working' : 'charging'} · ${clock(roboLeft())}</div>`);
  const h = fx.join('');
  if (h !== ui.fxHtml) { ui.fxHtml = h; $('effects').innerHTML = h; }
}
function setHint(h) { if (h !== ui.hint) { ui.hint = h; $('hint').innerHTML = h; } }
function playerHint(near) {
  const key = document.body.classList.contains('touch') ? 'tap <b>Action</b>' : 'press <b>E</b>';
  const nx = STATIONS[nextStation(player)], c = player.carry;
  if (player.busy) return player.busy.act.label + '…';
  if (near && near.id === 'board') return `Upgrade board: ${key} to shop.`;
  if (near && near.id === 'mout' && c.kind === 'none') return s.fac.stock ? `Machine boxes: ${key} to take a box (${s.fac.stock} ready).` : 'Machine boxes: the next box is on its way.';
  if (near === nx) {
    const left = c.bars ? c.bars.filter(b => b.stage === ['open', 'wrap', 'seal', 'pack'].indexOf(nx.id)).length : 0;
    const what = { lot: 'take a crate', open: c.kind === 'crate' ? 'open the crate' : `unwrap a bar (${left} left)`,
      wrap: `rewrap a bar (${left} left)`, seal: `seal a bar (${left} left)`, pack: `pack a bar (${left} left)`, sell: 'sell the box' }[nx.id];
    return `${nx.name}: ${key} to ${what}.`;
  }
  const go = { none: 'Walk to <b>Lot M</b> and pick up a crate.', crate: 'Carry the crate to the <b>Unwrap table</b>.',
    box: 'Box full! Take it to the <b>Sales counter</b>.' }[c.kind];
  return go || `Take the bars to the <b>${nx.name}</b>.`;
}
// arrow on the screen edge when the next station is out of view
function updateEdge(nx) {
  const el = $('edge');
  tmpV.set(nx.front[0], 1, nx.front[1]).project(camera);
  let x = tmpV.x, y = tmpV.y;
  const behind = tmpV.z > 1;
  if (!behind && Math.abs(x) < .92 && Math.abs(y) < .88) { el.style.display = 'none'; return; }
  if (behind) { x = -x; y = -y; }
  const m = Math.max(Math.abs(x) / .82, Math.abs(y) / .66, 1e-4);
  x /= m; y /= m;
  el.style.display = 'block';
  el.style.transform = `translate(${(x + 1) / 2 * innerWidth}px,${(1 - y) / 2 * innerHeight}px)`;
  el.firstChild.style.transform = `rotate(${Math.atan2(x, y)}rad)`;
  const name = nx.name;
  if (el.lastChild.textContent !== name) el.lastChild.textContent = name;
}

/* ---------- popups ---------- */
const TICKET_ART = `<svg class="big-ticket" viewBox="0 0 220 110" aria-hidden="true"><rect x="6" y="6" width="208" height="98" rx="10" fill="#f5c542" stroke="#b8860b" stroke-width="5"/><rect x="18" y="18" width="184" height="74" rx="6" fill="none" stroke="#b8860b" stroke-width="2" stroke-dasharray="6 5"/><circle cx="6" cy="55" r="12" fill="#3b2116"/><circle cx="214" cy="55" r="12" fill="#3b2116"/><text x="110" y="62" text-anchor="middle" font-family="Lilita One,sans-serif" font-size="24" fill="#6b4500">GOLDEN TICKET</text></svg>`;
const OVERLAYS = ['modal', 'panel', 'menu', 'bonus', 'gift'].filter(id => $(id));
const shown = id => !!$(id) && $(id).classList.contains('show');
const overlayOpen = () => OVERLAYS.some(shown) || CTHAds.busy;
const focusFirst = id => { const f = $(id).querySelector('button:not([disabled]),a'); f && f.focus(); };
function openOverlay(id) {
  releaseInput();
  $(id).classList.add('show');
  if (id === 'bonus') renderBonus();
  focusFirst(id);
}
function closeOverlay(id) {
  $(id).classList.remove('show');
  if (document.activeElement) document.activeElement.blur();
  last = performance.now();
  if (id !== 'menu' && shown('menu')) focusFirst('menu'); // the gift popup can open over the menu
}
function modal(title, text, btns) {
  $('mArt').innerHTML = TICKET_ART;
  $('mTitle').textContent = title; $('mText').textContent = text;
  $('mBtns').innerHTML = '';
  btns.forEach(([label, fn, ghost, hold]) => {
    const b = document.createElement('button');
    b.className = ghost ? 'ghost' : 'btn'; b.textContent = label;
    if (hold) {
      // press and hold for 2 seconds; a tap or click does nothing
      b.classList.add('hold');
      let t0 = 0, raf = 0;
      const stop = () => { cancelAnimationFrame(raf); t0 = 0; b.style.setProperty('--p', '0%'); };
      const tick = () => {
        const k = Math.min(1, (performance.now() - t0) / 2000);
        b.style.setProperty('--p', k * 100 + '%');
        if (k >= 1) { stop(); closeOverlay('modal'); fn && fn(); } else raf = requestAnimationFrame(tick);
      };
      b.addEventListener('pointerdown', e => { e.preventDefault(); t0 = performance.now(); raf = requestAnimationFrame(tick); });
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, stop);
      b.addEventListener('contextmenu', e => e.preventDefault());
    } else b.onclick = () => { closeOverlay('modal'); fn && fn(); };
    $('mBtns').appendChild(b);
  });
  openOverlay('modal');
}
function showTicket(prize) {
  if (s.tickets >= TICKETS && !s.won) {
    s.won = true;
    const mins = Math.max(1, Math.round(s.played / 60000));
    modal('All 5 tickets found!', `You opened ${fmt(s.opened)} bars and earned ${money(s.earned)} in about ${mins} minute${mins > 1 ? 's' : ''}. ` +
      `The ticket office will buy all 5 for ${money(officePays())} and 5 golden stars, and 5 new tickets get hidden in Lot M.`,
      [[`Sell the tickets`, sellTickets], ['Keep them for now', null, true]]);
  } else {
    modal(`Golden ticket #${s.tickets}!`, `Found in bar ${fmt(s.opened)}. The ticket office pays ${money(prize)}. ${TICKETS - s.tickets} still hidden in Lot M.`, [['Back to the floor']]);
  }
}
// the Ticket office buys a full set of 5: cash, golden stars, a new rank and a new, harder hunt
function sellTickets() {
  if (s.tickets < TICKETS) return;
  const pay = officePays(), before = rankOf(s.hunts);
  s.money += pay; s.earned += pay; s.stars += 5; s.hunts++;
  s.tickets = 0; s.won = false; s.boost.luck = 0;
  const rank = rankOf(s.hunts);
  log(`Sold 5 golden tickets for ${money(pay)} and 5 golden stars. Hunt ${s.hunts + 1} begins!`);
  updateTrophies(); sfx.bonus(); confetti(player.g.position.clone().setY(1.5));
  ui.dirty = true; renderUI(); saveNow();
  emit('cth:progress', progress());
  emit('cth:hunt-start', { hunts: s.hunts });
  modal(rank !== before ? `New rank: ${rank}!` : `Hunt ${s.hunts + 1} begins!`,
    `The ticket office paid ${money(pay)} and 5 golden stars (you have ${s.stars}). 5 new golden tickets are hidden in Lot M, a little deeper this time, and each one pays more. ` +
    (s.hunts === FAC_UNLOCK && !s.fac.built ? 'The Factory setup is unlocked: build your machine line at the Upgrade board!' : 'Spend your stars in the Golden store at the Upgrade board.'), [['Back to the floor']]);
}
// the save from just before New game, so an accidental reset can be undone from the menu
const UNDO = 'choc-ticket-hunt-3d-undo';
const undoSave = () => { try { const d = JSON.parse(store().getItem(UNDO) || 'null'); return d && d.up ? d : null; } catch (e) { return null; } };
function renderUndo() {
  const d = undoSave(), b = $('undo');
  if (!b) return;
  b.hidden = !d || (s.opened > d.opened && s.hunts >= (d.hunts | 0)); // hide once the new game has gone further
  if (d) b.textContent = `Undo new game (${fmt(d.opened || 0)} bars)`;
}
function undoNewGame() {
  const d = undoSave(); if (!d) return;
  frozen = true; clearTimeout(saveT);
  try { store().setItem(KEY, JSON.stringify(d)); store().removeItem(UNDO); } catch (e) { }
  location.reload();
}
function newGame() {
  saveNow();
  if (s.opened > 0 || s.money > 0 || s.hunts > 0) { try { store().setItem(UNDO, JSON.stringify(s)); } catch (e) { } }
  const keep = { sound: s.sound, music: s.music, quality: s.quality, gift: s.gift, giftSeen: s.giftSeen };
  s = Object.assign(fresh(), keep);
  giftItems();
  player.carry = { kind: 'none' }; player.busy = null; refreshCarry(player);
  player.g.position.set(s.pos[0], 0, s.pos[1]);
  dressPlayer();
  syncWorkers();
  if (robo) { robo.carry = { kind: 'none' }; robo.busy = null; robo.on = roboWorking(); refreshCarry(robo); robo.g.position.set(DOCK[0], 0, DOCK[1]); }
  syncMachine();
  world.clear(b => b.life > 0);
  rush.active = false; rush.next = 35;
  updateTrophies();
  ui.dirty = true; renderUI(); saveNow();
  emit('cth:progress', progress());
  emit('cth:hunt-start', { hunts: 0 });
}

/* ---------- ideas form and gift code (website only) ---------- */
function openGift(welcome) {
  renderGift();
  $('closeGift').textContent = welcome ? 'Maybe later' : 'Back';
  openOverlay('gift');
}
function giftMsg(text, kind) { const m = $('giftMsg'); m.textContent = text; m.className = kind || ''; }
function renderGift() {
  $('giftForm').hidden = s.gift;
  giftMsg(s.gift ? 'Your gift is unlocked! Change outfits in the Wardrobe at the Upgrade board. The Robo helper works on the factory floor.' : '', 'ok');
}
async function redeem(code) {
  const norm = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!norm) return;
  let hex;
  try {
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(norm));
    hex = [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
  } catch (e) { giftMsg("This browser can't check gift codes. Please try another browser.", 'bad'); return; }
  if (hex !== GIFT_HASH) { giftMsg("That code doesn't work. Check it and try again.", 'bad'); sfx.nope(); return; }
  s.gift = true; giftItems(); syncRobo();
  s.wardrobe.apron = 'inventor'; s.wardrobe.hat = 'goggles'; dressPlayer();
  log('Gift unlocked: the Inventor outfit and the Robo helper (beta)!');
  sfx.bonus(); ui.dirty = true; saveNow();
  window.CTHStats && CTHStats.count('gift_redeem', true);
  $('giftCode').value = '';
  renderGift();
  focusFirst('gift');
}
if (WEB) {
  $('giftBtn').addEventListener('click', () => openGift(false));
  $('closeGift').addEventListener('click', () => closeOverlay('gift'));
  $('giftForm').addEventListener('submit', e => { e.preventDefault(); redeem($('giftCode').value); });
  $('formLink').addEventListener('click', () => window.CTHStats && CTHStats.count('idea_form', true));
}

/* ================= input ================= */
const keys = new Set();
let simSteps = 1; // tests can run the simulation faster
let actHeld = false, actPressed = false, stickX = 0, stickY = 0, camYaw = 0, last = performance.now();
function releaseInput() { keys.clear(); actHeld = false; stickX = stickY = 0; $('knob').style.transform = ''; $('actBtn').classList.remove('on'); }
const MOVE = { w: [0, 1], arrowup: [0, 1], s: [0, -1], arrowdown: [0, -1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };
// W A S D and E go by key position, so French (AZERTY) players can walk with Z Q S D
const CODE = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', KeyE: 'e' };
const keyOf = e => CODE[e.code] || (e.key || '').toLowerCase();
// P opens the menu as well as Esc, because Esc also leaves fullscreen
const isMenuKey = k => k === 'escape' || k === 'p';
document.addEventListener('keydown', e => {
  const k = keyOf(e);
  if (CTHAds.busy) return;
  // typing a gift code: keys go into the box, not to the game (Esc still closes the popup)
  if (e.target instanceof HTMLInputElement && k !== 'escape') return;
  if ($('modal').classList.contains('show')) {
    if (k === 'escape') { e.preventDefault(); $('mBtns').firstChild.click(); }
    else if (k === 'tab') trapTab(e, 'mBtns');
    return;
  }
  for (const id of ['panel', 'bonus', 'gift']) if (shown(id)) { if (k === 'escape' || (k === 'e' && id === 'panel')) { e.preventDefault(); closeOverlay(id); } return; }
  if ($('menu').classList.contains('show')) { if (isMenuKey(k) && started) { e.preventDefault(); closeOverlay('menu'); } return; }
  if (isMenuKey(k)) { openOverlay('menu'); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (MOVE[k]) { keys.add(k); e.preventDefault(); }
  if (k === 'e' || k === ' ') { e.preventDefault(); if (!e.repeat) actPressed = true; actHeld = true; }
});
document.addEventListener('keyup', e => {
  const k = keyOf(e);
  keys.delete(k);
  if (k === 'e' || k === ' ') actHeld = false;
});
addEventListener('blur', releaseInput);
function trapTab(e, id) {
  const f = [...$(id).querySelectorAll('button')], i = f.indexOf(document.activeElement);
  e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
}
// joystick
const stick = $('stick');
let stickId = null;
function stickMove(e) {
  const r = stick.getBoundingClientRect(), R = r.width / 2;
  let x = e.clientX - r.left - R, y = e.clientY - r.top - R;
  const d = Math.hypot(x, y), m = R * .75;
  if (d > m) { x *= m / d; y *= m / d; }
  stickX = x / m; stickY = -y / m;
  $('knob').style.transform = `translate(${x}px,${y}px)`;
}
stick.addEventListener('pointerdown', e => { stickId = e.pointerId; stick.setPointerCapture(e.pointerId); stickMove(e); e.preventDefault(); });
stick.addEventListener('pointermove', e => { if (e.pointerId === stickId) stickMove(e); });
const stickEnd = e => { if (e.pointerId === stickId) { stickId = null; stickX = stickY = 0; $('knob').style.transform = ''; } };
stick.addEventListener('pointerup', stickEnd); stick.addEventListener('pointercancel', stickEnd);
const actBtn = $('actBtn');
actBtn.addEventListener('pointerdown', e => { e.preventDefault(); actBtn.setPointerCapture(e.pointerId); actHeld = true; actPressed = true; actBtn.classList.add('on'); });
const actEnd = () => { actHeld = false; actBtn.classList.remove('on'); };
actBtn.addEventListener('pointerup', actEnd); actBtn.addEventListener('pointercancel', actEnd);
let touched = false; // a real touch always switches on the touch controls
addEventListener('touchstart', () => { touched = true; document.body.classList.add('touch'); }, { once: true, passive: true });
// drag the floor to turn the camera
let dragId = null, dragX = 0;
canvas.addEventListener('pointerdown', e => { dragId = e.pointerId; dragX = e.clientX; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => { if (e.pointerId === dragId) { camYaw -= (e.clientX - dragX) * .006; dragX = e.clientX; } });
const dragEnd = e => { if (e.pointerId === dragId) dragId = null; };
canvas.addEventListener('pointerup', dragEnd); canvas.addEventListener('pointercancel', dragEnd);

/* buttons */
let started = false;

/* platform: tells the CrazyGames SDK (only in that build) when play starts and
   stops, and which device the player is on. Does nothing on the website. */
let gpOn = false;
function syncGameplay(on) { if (on !== gpOn) { gpOn = on; window.CTHPlatform && CTHPlatform.gameplay(on); } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') syncGameplay(false); });
if (window.CTHPlatform) CTHPlatform.ready.then(() => {
  // the SDK's device type picks the starting layout, unless the player has already touched the screen
  const type = CTHPlatform.deviceType();
  if (type && !touched) document.body.classList.toggle('touch', type !== 'desktop');
});

$('play').addEventListener('click', () => {
  started = true; $('play').textContent = 'Continue'; closeOverlay('menu');
  window.CTHStats && CTHStats.count('play', true);
  A.unlock(); A.setSound(s.sound); A.setMusic(s.music);
});
$('menuBtn').addEventListener('click', () => openOverlay('menu'));
$('bonusBtn').addEventListener('click', () => { openOverlay('bonus'); window.CTHStats && CTHStats.count('bonus_open', true); });
$('closeShop').addEventListener('click', () => closeOverlay('panel'));
$('closeBonus').addEventListener('click', () => closeOverlay('bonus'));
$('sound').addEventListener('click', e => { s.sound = !s.sound; A.setSound(s.sound); ui.dirty = true; save(); e.currentTarget.blur(); });
$('music').addEventListener('click', () => { s.music = !s.music; A.setMusic(s.music && started); ui.dirty = true; renderUI(); save(); });
$('quality').addEventListener('click', () => { setQuality(s.quality === 'high' ? 'low' : 'high'); autoQ.done = true; save(); });
// New game is hard to hit by accident: Cancel comes first (Esc picks it), and starting over
// needs the button held for 2 seconds. The old save is kept for "Undo new game" in the menu.
$('reset').addEventListener('click', () => {
  closeOverlay('menu');
  modal('Start over?', `Your cash, upgrades, workers, bought outfits, tickets and hunts will be cleared (${fmt(s.opened)} bars opened). Hold the red button for 2 seconds to start over.`,
    [['Cancel, keep my game'], ['Hold to start over', () => { newGame(); log('New game started. Changed your mind? Choose Undo new game in the menu.'); }, true, true]]);
});
$('undo').addEventListener('click', () => {
  const d = undoSave(); if (!d) return;
  closeOverlay('menu');
  modal('Undo new game?', `Bring back your old game with ${fmt(d.opened || 0)} bars opened, ${money(d.money || 0)} and ${d.hunts | 0} hunt${(d.hunts | 0) === 1 ? '' : 's'} done? This game will be replaced.`,
    [['Cancel'], ['Bring it back', undoNewGame]]);
});

/* ================= main loop ================= */
const camPos = new T.Vector3(), camLook = new T.Vector3();
const autoQ = { t: 0, frames: 0, done: false };
function tryAct(agent, st) {
  const act = st && actionFor(agent, st);
  if (!act) return false;
  agent.busy = { act, t: 0, st };
  face(agent, st.center[0], st.center[1]);
  return true;
}
function stepBusy(a, dt) {
  const b = a.busy;
  b.t += dt;
  if (b.t >= b.act.dur) { a.busy = null; b.act.done(); return true; }
  return false;
}
function updatePlayer(dt) {
  const p = player.g.position;
  let ix = stickX, iy = stickY;
  for (const k of keys) { ix += MOVE[k][0]; iy += MOVE[k][1]; }
  const len = Math.hypot(ix, iy);
  if (len > 1) { ix /= len; iy /= len; }
  const moving = len > .12;
  if (moving && player.busy) player.busy = null; // walking away cancels the job
  const sp = WALK * (1 + .15 * s.up.shoes);
  const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
  const tx = (fx * iy + rx * ix) * sp, tz = (fz * iy + rz * ix) * sp;
  const k = Math.min(1, dt * 14);
  player.vel.x += (tx - player.vel.x) * k; player.vel.z += (tz - player.vel.z) * k;
  p.x += player.vel.x * dt; p.z += player.vel.z * dt;
  collide(p, .45);
  player.speed = Math.hypot(player.vel.x, player.vel.z);
  if (player.speed > .3) player.face = Math.atan2(player.vel.x, player.vel.z);
  turn(player, dt);
  const near = nearestStation(p);
  if (player.busy) {
    if (stepBusy(player, dt) && actHeld) tryAct(player, near);
  } else if (actPressed || actHeld) {
    if (near && near.id === 'board' && actPressed) openOverlay('panel');
    else if (!tryAct(player, near) && actPressed) {
      sfx.nope();
      if (near) { setHint(`Nothing to do at the ${near.name} right now. ${playerHint(null)}`); ui.hintHold = 1.6; }
    }
  }
  actPressed = false;
  const pr = $('prog');
  if (player.busy) {
    pr.hidden = false;
    $('progLbl').textContent = player.busy.act.label;
    $('progBar').style.width = Math.min(100, player.busy.t / player.busy.act.dur * 100) + '%';
  } else pr.hidden = true;
  M.animate(player.g, dt, player.speed, player.carry.kind !== 'none', !!player.busy);
  // arrow + ring at the next station; the arrow hides once you are there
  const nx = STATIONS[nextStation(player)], t = performance.now() / 1000;
  arrow.visible = near !== nx;
  arrow.position.set(nx.front[0], 3 + Math.sin(t * 4) * .25, nx.front[1]);
  arrow.rotation.y = t * 2;
  ring.position.x = nx.front[0]; ring.position.z = nx.front[1];
  ring.material.opacity = .45 + Math.sin(t * 5) * .25;
  if (ui.hintHold > 0) ui.hintHold -= dt; else setHint(playerHint(near));
  return nx;
}
// park: a spot to walk to and wait at instead of working (the Robo helper's dock)
function updateWorker(w, dt, park) {
  const p = w.g.position;
  if (w.busy) { stepBusy(w, dt); w.speed = 0; M.animate(w.g, dt, 0, w.carry.kind !== 'none', true); turn(w, dt); return; }
  const st = park ? null : STATIONS[nextStation(w)];
  const off = SLOT_OFF[w.slot % SLOT_OFF.length];
  const tx = park ? park[0] : st.front[0] + (st.id === 'pack' ? 0 : off), tz = park ? park[1] : st.front[1] + (st.id === 'pack' ? off : 0);
  const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
  if (park ? d < .2 : d < .25 || (d < 1.2 && distToStation(p, st) < 1.3)) {
    w.vel.set(0, 0, 0);
    if (park) { w.speed = 0; w.face = 0; } // waiting: stand still and face the camera
    else if (!tryAct(w, st)) w.speed = 0;
  } else {
    // keep heading for the detour corner we picked until we reach it
    if (w.wp && Math.hypot(w.wp[0] - p.x, w.wp[1] - p.z) < .3) { w.lastWp = w.wp; w.wp = null; }
    if (!w.wp) {
      const c = steer(p, tx, tz, .42, w.lastWp);
      if (c[0] !== tx || c[1] !== tz) w.wp = c; else w.lastWp = null;
    }
    const [wx, wz] = w.wp || [tx, tz];
    const ex = wx - p.x, ez = wz - p.z, ed = Math.hypot(ex, ez) || 1;
    const sp = Math.min(crewWalk(), d * 4);
    w.vel.set(ex / ed * sp, 0, ez / ed * sp);
    p.x += w.vel.x * dt; p.z += w.vel.z * dt;
    collide(p, .42);
    w.face = Math.atan2(ex, ez);
  }
  for (const o of agents()) {
    if (o === w) continue;
    const ox = p.x - o.g.position.x, oz = p.z - o.g.position.z, od = Math.hypot(ox, oz);
    if (od < .75 && od > 1e-4) { p.x += ox / od * (.75 - od) * .5; p.z += oz / od * (.75 - od) * .5; }
  }
  w.speed = Math.hypot(w.vel.x, w.vel.z);
  turn(w, dt);
  M.animate(w.g, dt, w.speed, w.carry.kind !== 'none', false);
}
function updateEffects(dt) {
  const t = performance.now() / 1000;
  sealFlash = Math.max(0, sealFlash - dt);
  sealerLight.material.color.set(sealFlash > 0 ? '#7CFC00' : (Math.sin(t * 3) > 0 ? '#ff3b3b' : '#5a1010'));
  STATIONS.seal.model.userData.press.position.y = 1.55 - (sealFlash > 0 ? Math.sin(sealFlash * Math.PI * 2) * .25 : 0);
  // sold boxes slide across the counter into the customer's hands
  for (let i = sales.length - 1; i >= 0; i--) {
    const q = sales[i]; q.t += dt;
    const k = Math.min(1, q.t / .9);
    if (k < .5) q.m.position.lerpVectors(q.from, q.mid, k * 2);
    else q.m.position.lerpVectors(q.mid, q.to, (k - .5) * 2);
    q.m.position.y += Math.sin(k * Math.PI) * .4;
    if (k >= 1) {
      scene.remove(q.m); sales.splice(i, 1);
      if (q.cust && customers.includes(q.cust)) { q.cust.box.visible = true; q.cust.state = 'out'; q.cust.hop = 1; }
    }
  }
  if (confT > 0) {
    confT -= dt;
    for (let i = 0; i < CONF; i++) {
      confVel[i * 3 + 1] -= 12 * dt;
      for (let j = 0; j < 3; j++) confPos[i * 3 + j] += confVel[i * 3 + j] * dt;
      if (confPos[i * 3 + 1] < .05) { confPos[i * 3 + 1] = .05; confVel[i * 3] *= .8; confVel[i * 3 + 2] *= .8; confVel[i * 3 + 1] = 0; }
    }
    confGeo.attributes.position.needsUpdate = true;
    if (confT <= 0) confPts.visible = false;
  }
}
function updateCamera(dt) {
  const p = player.g.position;
  const narrow = innerWidth < innerHeight;
  const dist = narrow ? 14.5 : 13.5, hgt = narrow ? 15 : 12;
  camPos.set(p.x + Math.sin(camYaw) * dist, hgt, p.z + Math.cos(camYaw) * dist);
  const k = Math.min(1, dt * 5);
  camera.position.lerp(camPos, k);
  camLook.lerp(tmpV.set(p.x, 1, p.z - (narrow ? 1.5 : 1)), k);
  camera.lookAt(camLook);
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  const paused = overlayOpen();
  syncGameplay(!paused && started);
  let nx = null;
  for (let step = 0; step < simSteps && !overlayOpen(); step++) {
    s.played += dt * 1000;
    nx = updatePlayer(dt);
    for (const w of workers) updateWorker(w, dt);
    if (robo) updateRobo(dt);
    if (mach) { updateMachine(dt); for (const w of sellers) updateWorker(w, dt); }
    const pushers = agents().map(a => ({ x: a.g.position.x, z: a.g.position.z, r: .45, h: 1.2, vx: a.vel.x, vz: a.vel.z }));
    world.step(dt, pushers);
    updateCustomers(dt);
    updateRush(dt);
    updateEffects(dt);
    if (!autoQ.done && s.quality === 'high') {
      autoQ.t += dt; autoQ.frames++;
      if (autoQ.t > 4) { autoQ.done = true; if (autoQ.frames / autoQ.t < 40) { setQuality('low'); log('Graphics set to low to keep the game smooth.'); } }
    }
  }
  updateCamera(paused ? 0 : dt);
  if (nx) updateEdge(nx); else $('edge').style.display = 'none';
  if (ui.dirty) renderUI();
  if (ui.handsDirty) { ui.handsDirty = false; renderHands(); }
  ui.fxT -= dt;
  if (ui.fxT <= 0) { ui.fxT = .25; renderEffects(); if ($('bonus').classList.contains('show')) renderBonus(); }
  renderer.render(scene, camera);
}

/* ================= start ================= */
load();
buildFactory();
player = makeAgent({});
player.carry = s.carry;
player.g.position.set(s.pos[0], 0, s.pos[1]);
dressPlayer();
refreshCarry(player);
syncWorkers();
syncRobo();
syncMachine();
updateTrophies();
setQuality(s.quality || 'high');
for (let i = 0; i < 2; i++) spawnCustomer();
customers.forEach((c, i) => { c.g.position.set(SLOTS[i][0], 0, SLOTS[i][1]); c.state = 'wait'; c.g.rotation.y = 0; c.face = 0; });
camera.position.set(player.g.position.x, 12, player.g.position.z + 13.5);
camLook.set(player.g.position.x, 1, player.g.position.z);
if ((s.opened || s.boxes) && $('play')) $('play').textContent = 'Continue';
renderUI();
setHint(playerHint(null));
setInterval(() => { if (document.visibilityState === 'visible') saveNow(); }, 5000);
addEventListener('pagehide', saveNow);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => rushSign.userData.set('RUSH!')).then(() => labels.forEach(o => o.l.userData.set(o.l === lotSign ? 'LOT M' : o.text, o.l === lotSign ? fmt(s.lot) + ' bars' : o.sub)));
requestAnimationFrame(frame);
$('play').focus();
// first visit to the website: tell the player about the ideas form and its gift
if (WEB && !s.giftSeen) { s.giftSeen = true; save(); openGift(true); }

// saves from before the Ticket office opened: tell players who already hold all 5 tickets
if (s.tickets >= TICKETS) log('The Ticket office now buys golden tickets! Sell your 5 at the Upgrade board.');

// small hook for automated tests, only on a local test server: it can edit and speed up the game
if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) window.CTH = { get s() { return s; }, get robo() { return robo; }, get mach() { return mach; }, sellers, roboWorking, DOCK, player, workers, customers, rush, world, STATIONS, OFFERS,
  setSteps(n) { simSteps = Math.max(1, n | 0); },
  refresh() { ui.dirty = true; renderUI(); }, // redraw after a test edits the save directly
  // god mode for testing: unlock and max everything, build the machine, optionally speed time up
  god(speed = 1) {
    s.money = 1e9; s.hunts = Math.max(s.hunts, 10); s.stars = 999;
    for (const u of UP) s.up[u.id] = u.max;
    for (const g of GOLD) { if (!s.gold.includes(g.id)) s.gold.push(g.id); if (g.kind && !s.wardrobe.own.includes(g.id)) s.wardrobe.own.push(g.id); }
    for (const x of [...APRONS, ...HATS]) if (!x.gift && !s.wardrobe.own.includes(x.id)) s.wardrobe.own.push(x.id);
    s.fac.built = true; for (const u of FAC_UP) s.fac[u.id] = u.max;
    syncWorkers(); syncMachine(); dressPlayer();
    simSteps = Math.max(1, speed | 0);
    ui.dirty = true; renderUI(); save();
    return { workers: workers.length, sellers: sellers.length, machine: !!mach, rank: rankOf(s.hunts), barsPerSec: +facRate().toFixed(2), chance: '1 in ' + Math.round(1 / (baseChance() || 1e-9)) };
  },
  teleport(id) { const f = STATIONS[id].front; player.g.position.set(f[0], 0, f[1]); player.vel.set(0, 0, 0); },
  // move like the joystick (x right, y forward, -1..1) and hold the Action button (for scripted demos)
  input(x, y, act) {
    stickX = x; stickY = y;
    const m = stick.getBoundingClientRect().width / 2 * .75;
    $('knob').style.transform = x || y ? `translate(${x * m}px,${-y * m}px)` : '';
    if (act !== undefined) { if (act && !actHeld) actPressed = true; actHeld = !!act; actBtn.classList.toggle('on', !!act); }
  } };
})();
