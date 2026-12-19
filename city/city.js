'use strict';
// Neon City: build a rainy wa-cyberpunk district for one night at a time.
// Where you place things decides who can live there; yatai alleys feed people, and each alley has a rush you can serve yourself.
const N = 24, SAVE_KEY = 'neoncity_proto_v4' + (new URLSearchParams(location.search).get('slot') || '').replace(/\W/g, '').slice(0, 12); // ?slot=x keeps a separate save (for testing)
const B = {
  road:    { cost: 10,   name: 'Road' },
  house:   { cost: 100,  name: 'Housing' },
  power:   { cost: 300,  name: 'Power' },
  yatai:   { cost: 250,  name: 'Yatai Alley' },
  neon:    { cost: 700,  name: 'Neon Sign' },
  station: { cost: 2500, name: 'Station' },
  park:    { cost: 60,   name: 'Sakura Park' },
  sento:   { cost: 450,  name: 'Sento' },
  arcade:  { cost: 600,  name: 'Arcade' },
  shrine:  { cost: 800,  name: 'Shrine' },
  office:  { cost: 1500, name: 'Office Tower' },
  konbini: { cost: 350,  name: 'Konbini' },
  catcafe: { cost: 500,  name: 'Cat Café' },
  substation: { cost: 1100, name: 'Substation' },
  karaoke: { cost: 900,  name: 'Karaoke Tower' },
  holo:    { cost: 1600, name: 'Holo Billboard' },
  capsule: { cost: 1300, name: 'Capsule Hotel' },
  pagoda:  { cost: 5000, name: 'Pagoda' },
  koban:   { cost: 400,  name: 'Koban' },
  yagura:  { cost: 0,    name: 'Festival Yagura' }, // won at a festival, never bought
  find:    { cost: 0,    name: 'Landmark' },        // found in the fog when new land opens
};
const REACH_R = { power: 3, yatai: 2, neon: 2, station: 3, park: 1, sento: 2, arcade: 3, shrine: 2, office: 3, yagura: 2, konbini: 1, catcafe: 2, substation: 4, karaoke: 3, holo: 3, capsule: 3, pagoda: 3, koban: 3 };
const LAND0 = 12; // the open square in the middle; goals open more land around it
const SKY_STEPS = [ // the skyline changes as the district grows
  { pop: 60,   k: 'drones', t: 'Delivery drones now fly over your district.' },
  { pop: 200,  k: 'cars',   t: 'Flying cars found your district. Look at the sky!' },
  { pop: 400,  k: 'koi',    t: 'A giant hologram koi swims above the rooftops.' },
  { pop: 700,  k: 'blimp',  t: 'An advertising blimp now circles the district.' },
];
const RANKS = [[0, 'Back Alley'], [60, 'Yokocho'], [200, 'Downtown'], [450, 'Neon Ward'], [800, 'Nightless City']];
const DISHES = ['ramen', 'yakitori', 'oden', 'takoyaki', 'gyoza', 'taiyaki', 'kakigori', 'tea'];
const DISH_NAME = { ramen: 'Ramen', yakitori: 'Yakitori', oden: 'Oden', takoyaki: 'Takoyaki', gyoza: 'Gyoza', taiyaki: 'Taiyaki', kakigori: 'Kakigori', tea: 'Matcha' };
const NEON_WORDS = ['食', '酒', '夜', '電', '麺', '湯', '宿', '福'];
const SUB_CAP = 16, KONBINI_CAP = 16;
// how each newer building is drawn: picture width, glow, and a lit box with one sign letter until the picture loads
const NEWK = {
  konbini:    { w: 0.9,  glow: 'rgba(160,255,220,0.25)', pow: 1, h: 0.9, g: 'コ', edge: '#7dffc8', c: ['#dfe9ee', '#9fb4c0', '#7a8e9a'] },
  catcafe:    { w: 0.88, glow: 'rgba(255,160,200,0.25)', pow: 0, h: 1.3, g: '猫', edge: '#ff9fd0', c: ['#6a4a3a', '#4a3226', '#3a261c'] },
  substation: { w: 0.95, glow: 'rgba(47,243,255,0.25)', pow: 0, h: 0.9, g: '⚡', edge: '#2ff3ff', c: ['#5a6470', '#3e4650', '#2e343c'] },
  karaoke:    { w: 0.78, glow: 'rgba(255,90,209,0.3)',  pow: 1, h: 3.2, g: '♪', edge: '#ff5ad1', c: ['#3a1f4a', '#25142f', '#1a0e22'] },
  holo:       { w: 0.85, glow: 'rgba(160,120,255,0.3)', pow: 1, h: 4.2, g: '◇', edge: '#b48cff', c: ['#2a2f3a', '#1c2029', '#14171e'] },
  capsule:    { w: 0.86, glow: 'rgba(255,211,140,0.25)', pow: 1, h: 4.6, g: '眠', edge: '#ffd38c', c: ['#c8ccd2', '#8c929a', '#6a7078'] },
  koban:      { w: 0.85, glow: 'rgba(120,170,255,0.25)', pow: 0, h: 1.2, g: '警', edge: '#7fb0ff', c: ['#d8dce6', '#9aa2b4', '#767e90'] },
  pagoda:     { w: 0.9,  glow: 'rgba(255,190,90,0.3)',  pow: 0, h: 5.2, g: '塔', edge: '#ffbe5a', c: ['#4a2a22', '#341c16', '#26140f'] },
};
// what each building does to nearby homes: [reach, amount]. Noise and trouble make people unhappy; a konbini or koban keeps streets safe
const NOISE = { power: [1, 1], substation: [1, 1.5], station: [1, 1], arcade: [2, 1], karaoke: [2, 1.5], holo: [2, 1], neon: [1, 0.5], yatai: [1, 0.5], office: [1, 0.5] };
const CRIME = { yatai: [1, 0.5], arcade: [2, 1], karaoke: [2, 1], capsule: [2, 1], konbini: [2, -1], koban: [3, -2] };
const MOOD0 = 2, LOUD_WHEN_LIT = ['arcade', 'karaoke', 'holo', 'neon', 'office'];
const BIZ = { arcade: { pow: 2, r: 3, k: 0.06, max: 150 }, office: { pow: 3, r: 3, k: 0.1, max: 250 }, karaoke: { pow: 2, r: 3, k: 0.04, max: 200 }, capsule: { pow: 2, r: 0, k: 0, max: 0 } };
const POWER_R = 3, POWER_CAP = 6, FOOD_R = 2, FOOD_CAP = 40, HYPE_R = 2, STATION_R = 3;
const CAPS = [0, 8, 20, 40]; // residents per housing level: 1 = walk-up, 2 = neon block (needs a sign), 3 = tower (sign + station)
const YATAI_PAY = 0.2, RENT = 0.02, UNIT_UPKEEP = 0.3, NEON_UPKEEP = 0.3; // a plant only costs for the units it actually sends out
const COST_GROW = 1.07; // each extra building of the same kind costs 7% more (roads excepted)
const NIGHT_SEC = 360, NIGHT_MIN = 660, LT0 = 330, LT1 = 390; // 18:00 -> 05:00 in 6 minutes; last train 23:30-0:30
const GOALS = [
  { pop: 20,   r: 200,   t: 'Reach 20 residents' },
  { rush: 1,   r: 300,   t: 'Tap a yatai alley and serve its rush', unlock: 'konbini' },
  { pop: 40,   r: 400,   t: 'Reach 40 residents', unlock: 'neon' },
  { lvl: 2,    r: 600,   t: 'Grow a neon block (full housing near a lit sign)', unlock: 'sento' },
  { pop: 80,   r: 800,   t: 'Reach 80 residents', unlock: 'arcade', land: 16 },
  { pop: 120,  r: 1500,  t: 'Reach 120 residents', unlock: 'station' },
  { pop: 160,  r: 1800,  t: 'Reach 160 residents', unlock: 'catcafe' },
  { lvl: 3,    r: 2500,  t: 'Raise a tower (neon + station nearby)', unlock: 'shrine' },
  { dawn: 1,   r: 2000,  t: 'Keep the district open until dawn', unlock: 'substation' },
  { pop: 250,  r: 4000,  t: 'Reach 250 residents', unlock: 'office', land: 20 },
  { pop: 400,  r: 8000,  t: 'Reach 400 residents', land: 24, unlock: 'karaoke' },
  { pop: 600,  r: 15000, t: 'Reach 600 residents', unlock: 'holo' },
  { pop: 900,  r: 30000, t: 'Reach 900 residents', unlock: 'capsule' },
  { pop: 1300, r: 50000, t: 'Reach 1,300 residents', unlock: 'pagoda' },
  { pop: 1800, r: 80000, t: 'Reach 1,800 residents' },
];
const goalReward = g => Math.max(g.r, Math.round(Math.max(0, rate) * 45)); // rewards keep up with a growing city
const $ = id => document.getElementById(id);
const cv = $('city'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1, tw = 64, th = 32, ox = 0, oy = 0;
let tool = 'house', hover = null, painting = false, lastPaint = null, pending = null;
const cam = { z: 1, x: 0, y: 0 };

// ---------- Art ----------
const IMG = {};
for (const d of DISHES) { IMG['stall_' + d] = new Image(); IMG['stall_' + d].src = 'assets/stall_' + d + '.webp'; IMG['icon_' + d] = new Image(); IMG['icon_' + d].src = 'assets/icon_' + d + '.webp'; }
const WALKERS = ['cust_a', 'cust_b', 'w_salaryman', 'w_courier', 'w_musician'];
for (const k of WALKERS) { IMG[k] = new Image(); IMG[k].src = 'assets/' + k + '.webp'; }
// painted buildings (Midjourney, cut out): three variants per kind so a street doesn't look copy-pasted
const ART = { walkup: ['a', 'b', 'c', 'd', 'e', 'f'], machiya: ['a', 'b', 'c', 'd', 'e', 'f'], neon: ['a', 'b', 'c', 'd', 'e', 'f'], tower: ['a', 'b', 'c'], power: ['a'], office: ['a'], station: ['a'], sento: ['a'], arcade: ['a'], shrine: ['a'],
  konbini: ['a'], catcafe: ['a'], substation: ['a'], karaoke: ['a'], holo: ['a'], capsule: ['a'], pagoda: ['a'] };
for (const k in ART) for (const v of ART[k]) { const n = 'b_' + k + '_' + v; IMG[n] = new Image(); IMG[n].src = 'assets/' + n + '.webp'; }
function artFor(kind, sd) { const vs = ART[kind]; if (!vs || !vs.length) return null; const im = IMG['b_' + kind + '_' + vs[sd % vs.length]]; return ok(im) ? im : null; }
const DARK = new Map();
function darkOf(im, k) { // a darker copy of a picture (empty homes, unpowered shops), made once and kept
  const key = im.src + k; let c = DARK.get(key); if (c) return c;
  c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
  const g = c.getContext('2d'); g.drawImage(im, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(8,4,22,' + k + ')'; g.fillRect(0, 0, c.width, c.height);
  DARK.set(key, c); return c;
}
let hits = []; // where each picture was drawn this frame, back to front, so a tap on a tall building picks that building
function drawArt(im, x, y, wMul, sd, dim) { // bottom-centre of the picture sits on the front corner of the square
  const w = tw * wMul, h = w * im.naturalHeight / im.naturalWidth * (0.93 + (sd % 5) * 0.035), cx = sx(x, y), by = sy(x, y) + th * 0.98;
  const src = dim ? darkOf(im, dim) : im;
  ctx.save(); ctx.translate(cx, by); if (((sd / 7) | 0) % 2) ctx.scale(-1, 1); /* not sd % 2: that would tie the mirror to the variant */ ctx.drawImage(src, -w / 2, -h, w, h); ctx.restore();
  hits.push({ x, y, l: cx - w * 0.36, r: cx + w * 0.36, t: by - h * 0.95, b: by - th * 0.4 });
  return { top: by - h, cx, by, w, h };
}
function pickTap(px, py, p) { // the front-most picture under the pointer wins over the floor square behind it
  for (let k = hits.length - 1; k >= 0; k--) {
    const h = hits[k];
    if (px >= h.l && px <= h.r && py >= h.t && py <= h.b) return !p || h.x + h.y >= p.x + p.y ? { x: h.x, y: h.y } : p;
  }
  return p;
}
const ok = im => im && im.complete && im.naturalWidth > 0;

// ---------- State ----------
function fresh() {
  const s = { money: 500, goal: 0, land: LAND0, grid: Array.from({ length: N * N }, () => ({ t: null, pop: 0, lv: 1 })), tips: {}, unlocked: { look: 1, road: 1, house: 1, power: 1, yatai: 1, park: 1, koban: 1 },
    nt: { m: 0, n: 0, e: 0, rush: 0 }, rushes: 0, best: 0, fest: null, ev: null, evN: -1, wishes: [], wishT: 25, yagura: 0, joys: 0 };
  // a first street is already open, so the district is alive within seconds
  const o = (N - LAND0) / 2, put = (t, x, y, extra) => Object.assign(s.grid[(y + o) * N + x + o], { t }, extra || {});
  for (let x = 1; x <= 9; x++) put('road', x, 6);
  put('yatai', 4, 5, { dish: 'ramen' }); put('house', 3, 5, { pop: 4 }); put('house', 5, 5, { pop: 4 }); put('power', 4, 7); put('park', 6, 5);
  s.ter = makeTerrain(M.district); fitTerrain(s);
  hideFinds(s);
  return s;
}
// ---------- Lasting progress: the Night Notebook and moving to new districts ----------
const SLOT = (new URLSearchParams(location.search).get('slot') || '').replace(/\W/g, '').slice(0, 12), META_KEY = 'neoncity_meta' + SLOT;
function loadMeta() {
  const m = { district: 1, lanterns: 0, perks: {}, got: {}, c: {} };
  try { const d = JSON.parse(localStorage.getItem(META_KEY)); if (d && typeof d === 'object') { for (const k of ['district', 'lanterns']) if (Number.isFinite(d[k])) m[k] = d[k]; for (const k of ['perks', 'got', 'c']) if (d[k] && typeof d[k] === 'object') m[k] = d[k]; } } catch (e) {}
  return m;
}
const M = loadMeta();
const saveMeta = () => { try { localStorage.setItem(META_KEY, JSON.stringify(M)); } catch (e) {} };
const cnt = k => M.c[k] || 0;
function bump(k, v) { M.c[k] = Math.max(cnt(k), 0) + (v == null ? 1 : v); checkNotes(); saveMeta(); }
function best(k, v) { if (v > cnt(k)) { M.c[k] = v; checkNotes(); } } // saved with the next autosave
const DISTRICTS = ['Kagerou Alley', 'Harbor Ward', 'Onsen Hill', 'Canal Quarter', 'Old Lantern Town', 'Skyline Heights', 'Moonlit Docks', 'Neon Summit'];
const districtName = () => DISTRICTS[(M.district - 1) % DISTRICTS.length] + (M.district > DISTRICTS.length ? ' ' + (1 + Math.floor((M.district - 1) / DISTRICTS.length)) : '');
// every page of the notebook gives stars; every star is +1% income in every district
const NOTES = [
  ['pop100', 'Home for 100', 'Reach 100 residents in one district', () => cnt('pop') >= 100, 1],
  ['pop500', 'Neon Ward', 'Reach 500 residents in one district', () => cnt('pop') >= 500, 2],
  ['pop1000', 'Nightless City', 'Reach 1,000 residents in one district', () => cnt('pop') >= 1000, 3],
  ['pop2000', 'Megacity', 'Reach 2,000 residents in one district', () => cnt('pop') >= 2000, 3],
  ['rush10', 'Quick Hands', 'Serve 10 in one rush', () => cnt('rushBest') >= 10, 1],
  ['rush15', 'Yatai Master', 'Serve 15 in one rush', () => cnt('rushBest') >= 15, 2],
  ['rush20', 'Legend of the Alley', 'Serve 20 in one rush', () => cnt('rushBest') >= 20, 3],
  ['rushes50', 'Regular Cook', 'Serve 50 rushes in total', () => cnt('rushes') >= 50, 2],
  ['fest1', 'First Fireworks', 'Win a festival', () => cnt('fests') >= 1, 1],
  ['fest5', 'Festival Town', 'Win 5 festivals', () => cnt('fests') >= 5, 2],
  ['fest15', 'Matsuri Legend', 'Win 15 festivals', () => cnt('fests') >= 15, 3],
  ['vip1', 'Star Spotter', 'Spot a celebrity', () => cnt('vips') >= 1, 1],
  ['vip10', 'Paparazzi', 'Spot 10 celebrities', () => cnt('vips') >= 10, 2],
  ['fix5', 'Night Electrician', 'Fix 5 blackouts', () => cnt('fixes') >= 5, 1],
  ['wish5', 'Good Neighbour', 'Grant 5 wishes', () => cnt('wishes') >= 5, 1],
  ['wish30', 'Wish Keeper', 'Grant 30 wishes', () => cnt('wishes') >= 30, 2],
  ['wish100', 'Guardian of the Street', 'Grant 100 wishes', () => cnt('wishes') >= 100, 3],
  ['finds', 'Fog Explorer', 'Find all four kinds of landmark', () => ['relic', 'pier', 'ruin', 'cargo'].every(k => cnt('find_' + k)), 2],
  ['tower1', 'First Tower', 'Raise a tower', () => cnt('towers') >= 1, 1],
  ['tower10', 'Skyline', 'Raise 10 towers in total', () => cnt('towers') >= 10, 2],
  ['hashigo', 'Hashigo Night', 'An alley with three different dishes around it', () => cnt('hashigo3') >= 1, 2],
  ['architect', 'Architect', 'Build every kind of building at least once', () => BUILDABLE.every(k => cnt('built_' + k)), 3],
  ['nights10', 'Night Owl', 'See 10 dawns', () => cnt('dawns') >= 10, 1],
  ['nights50', 'Never Sleeps', 'See 50 dawns', () => cnt('dawns') >= 50, 2],
  ['bridge', 'River Crossing', 'Build a bridge over water', () => cnt('bridges') >= 1, 1],
  ['calm', 'Quiet Streets', '300 residents with nobody unhappy', () => cnt('calm') >= 1, 2],
  ['move1', 'New Streets', 'Move to a second district', () => M.district >= 2, 2],
  ['move5', 'City Maker', 'Build 5 districts', () => M.district >= 5, 3],
];
const BUILDABLE = ['road', 'house', 'power', 'yatai', 'park', 'neon', 'sento', 'arcade', 'station', 'shrine', 'office', 'konbini', 'catcafe', 'substation', 'karaoke', 'holo', 'capsule', 'pagoda', 'koban'];
const stars = () => NOTES.reduce((s, n) => s + (M.got[n[0]] ? n[4] : 0), 0), maxStars = NOTES.reduce((s, n) => s + n[4], 0);
function checkNotes() {
  for (const n of NOTES) if (!M.got[n[0]] && n[3]()) { M.got[n[0]] = 1; noteToast(n); }
}
let noteQ = [];
function noteToast(n) { noteQ.push(n); sfx('goal'); }
// perks bought with Legend Lanterns (earned when you move on), kept in every district
const PERKS = [
  ['fame', 'Night Market Fame', 'All income +10% per level', 10, l => 2 + l * 2],
  ['inv', 'Neon Investors', 'Start each district with +¥600 per level', 5, l => 1 + l],
  ['guild', 'Builders\' Guild', 'Buildings cost 5% less per level', 5, l => 2 + l * 2],
  ['fest', 'Festival Spirit', 'Festival targets 10% lower, prizes +25% per level', 3, l => 3 + l * 2],
  ['wish', 'Wish Keeper', 'One more wish at a time, thank-yous +25% per level', 3, l => 3 + l * 2],
];
const perk = k => M.perks[k] || 0;
const META_MUL = () => (1 + 0.01 * stars()) * (1 + 0.1 * perk('fame'));
const lanternsFor = () => Math.floor(Math.sqrt(Math.max(0, totalPop())) / 3) + Math.floor(S.goal / 3);
const canMove = () => totalPop() >= 450;
function moveDistrict() {
  if (!canMove()) return;
  const got = lanternsFor(); M.lanterns += got; M.district++; best('pop', totalPop());
  S = fresh(); undoQ = null; S.money += 600 * perk('inv'); saveMeta(); save(); solve(); cam.set = false; layout(); walkers = []; hud(true);
  tip('Welcome to ' + districtName() + ', a district with ' + TER_KIND[(M.district - 1) % 4] + '! You brought ' + got + ' Legend Lanterns: spend them in the Notebook on perks that last forever.', 10);
  checkNotes();
}

// ---------- Land: rivers, hills and the sea change from district to district ----------
const TER_KIND = ['a river', 'the sea', 'hills', 'canals'];
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function makeTerrain(d) { // 0 land, 1 river (roads cross as bridges), 2 hill (dearer, nice views), 3 sea (nothing)
  const T = new Array(N * N).fill(0), rnd = rng(d * 7919 + 13), kind = (d - 1) % 4;
  const river = (vert, base, ph) => { const c = k => Math.round(base + 1.4 * Math.sin(k * 0.45 + ph)); for (let k = 0; k < N; k++) for (let v = Math.min(c(k), c(k + 1)); v <= Math.max(c(k), c(k + 1)); v++) if (v >= 0 && v < N) T[vert ? k * N + v : v * N + k] = 1; };
  const hill = (cx, cy, rad, v) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (Math.hypot(x - cx, y - cy) <= rad && !T[y * N + x]) T[y * N + x] = v; };
  if (kind === 0) { river(true, 16 + Math.floor(rnd() * 2), rnd() * 6); hill(5 + rnd() * 3, 17 + rnd() * 3, 2.2, 2); }
  if (kind === 1) { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (x >= 19 + Math.round(Math.sin(y * 0.6 + d) * 1.2)) T[y * N + x] = 3; river(false, 5 + Math.floor(rnd() * 2), rnd() * 6); hill(4 + rnd() * 3, 16 + rnd() * 3, 2, 2); }
  if (kind === 2) { for (let k = 0; k < 4; k++) hill(3 + rnd() * 18, 3 + rnd() * 18, 2 + rnd() * 1.5, 2); hill(8 + rnd() * 8, 8 + rnd() * 8, 1, 1); }
  if (kind === 3) { river(true, 6 + Math.floor(rnd() * 2), rnd() * 6); river(false, 16 + Math.floor(rnd() * 2), rnd() * 6); }
  return T;
}
function fitTerrain(s) { // buildings never stand in water; an old road over water becomes a bridge
  if (!Array.isArray(s.ter) || s.ter.length !== N * N) s.ter = makeTerrain(M.district);
  s.ter = s.ter.map(v => ([0, 1, 2, 3].includes(v) ? v : 0));
  s.grid.forEach((c, i) => { if (c.t && c.t !== 'road' && (s.ter[i] === 1 || s.ter[i] === 3)) s.ter[i] = 0; if (c.t === 'road' && s.ter[i] === 3) s.ter[i] = 1; });
}
const terAt = (x, y) => (x < 0 || y < 0 || x >= N || y >= N ? 0 : S.ter[y * N + x]);
const wet = (x, y) => { const v = terAt(x, y); return v === 1 || v === 3; };
const costAt = (t, x, y) => Math.round(costOf(t) * (terAt(x, y) === 2 ? 1.5 : wet(x, y) && t === 'road' ? 5 : 1));

// ---------- Landmarks hidden in the fog ----------
const FINDS = {
  relic: { name: 'Moss Shrine', jp: '社', col: '#ff6a5a', what: 'homes within 2 are very pleasant (rent +50%)' },
  pier:  { name: 'Lantern Pier', jp: '舟', col: '#ffb04a', what: 'yatai alleys within 2 earn +30%' },
  ruin:  { name: 'Ghost Station', jp: '駅', col: '#9ff6ff', what: 'homes within 3 fit 15% more people' },
  cargo: { name: 'Lost Cargo', jp: '箱', col: '#ffd35a', what: 'a crate of old stock: sold on the spot' },
};
function hideFinds(s) { // a few landmarks wait in each ring of land that goals open later
  const ring = (lo, hi) => { const a = [], o1 = (N - hi) / 2, o0 = (N - lo) / 2; for (let y = o1; y < o1 + hi; y++) for (let x = o1; x < o1 + hi; x++) if (!(x >= o0 && y >= o0 && x < o0 + lo && y < o0 + lo)) a.push([x, y]); return a; };
  const kinds = ['relic', 'cargo', 'pier', 'ruin', 'relic', 'pier', 'cargo'];
  let k = 0;
  for (const [lo, hi, n] of [[LAND0, 16, 2], [16, 20, 2], [20, 24, 3]]) {
    const spots = ring(lo, hi).filter(([x, y]) => !s.grid[y * N + x].t && !(s.ter && (s.ter[y * N + x] === 1 || s.ter[y * N + x] === 3))).sort(() => Math.random() - 0.5), took = [];
    for (const [x, y] of spots) { if (took.length >= n) break; if (took.some(([a, b]) => Math.max(Math.abs(a - x), Math.abs(b - y)) < 3)) continue; took.push([x, y]); Object.assign(s.grid[y * N + x], { t: 'find', k: kinds[k++ % kinds.length], pop: 0, lv: 1 }); }
  }
  s.findsHidden = 1;
}
function revealFinds() { // called when land opens: the fog lifts off whatever was waiting there
  for (let i = 0; i < N * N; i++) {
    const c = S.grid[i], x = i % N, y = Math.floor(i / N);
    if (c.t !== 'find' || c.seen || !isOpen(x, y)) continue;
    c.seen = 1; const F = FINDS[c.k]; lvlFlash.push({ x, y, t: 0 }); bump('find_' + c.k);
    if (c.k === 'cargo') { const v = Math.max(300, Math.round(Math.max(1, rate) * 60)); S.money += v; floatAt(x, y, '+' + yen(v), '#ffd35a'); Object.assign(c, { t: null }); delete c.k; delete c.seen; tip('The fog lifted! You found ' + F.name + ': ' + F.what + ' for ' + yen(v) + '.', 8); }
    else tip('The fog lifted! You found a ' + F.name + ': ' + F.what + '.', 8);
    sfx('goal');
  }
}
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (!d || !Array.isArray(d.grid) || d.grid.length !== N * N) return null;
    const f = fresh(), s = Object.assign(f, d);
    s.nt = Object.assign(fresh().nt, d.nt || {});
    s.unlocked = Object.assign(fresh().unlocked, d.unlocked || {});
    s.tips = d.tips && typeof d.tips === 'object' ? d.tips : {};
    s.grid = d.grid.map(c => { const o = Object.assign({ t: null, pop: 0, lv: 1 }, c || {}); if (!B[o.t] || (o.t === 'find' && !FINDS[o.k])) o.t = null; o.pop = Number.isFinite(o.pop) ? o.pop : 0; o.lv = [1, 2, 3].includes(o.lv) ? o.lv : 1; return o; });
    for (const k of ['money', 'goal', 'rushes', 'best', 'land']) if (!Number.isFinite(s[k])) s[k] = f[k];
    s.land = Math.max(LAND0, Math.min(N, s.land));
    fitTerrain(s);
    if (!s.findsHidden) hideFinds(s);
    if (!Array.isArray(s.wishes)) s.wishes = []; s.wishes = s.wishes.filter(w => w && Number.isFinite(w.x) && Number.isFinite(w.y));
    for (const k of ['wishT', 'yagura', 'evN', 'joys']) if (!Number.isFinite(s[k])) s[k] = f[k];
    if (s.ev && !['blackout', 'vip', 'rain'].includes(s.ev.k)) s.ev = null;
    for (const k of ['m', 'n', 'e', 'rush']) if (!Number.isFinite(s.nt[k])) s.nt[k] = 0;
    return s;
  } catch (e) { return null; }
}
let S = load() || fresh();
const save = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {} saveMeta(); };
const count = t => S.grid.reduce((n, c) => n + (c.t === t ? 1 : 0), 0);
const costOf = t => t === 'road' ? B.road.cost : Math.round(B[t].cost * Math.pow(COST_GROW, count(t)) * (1 - 0.05 * perk('guild')));
const isOpen = (x, y) => { const o = (N - S.land) / 2; return x >= o && y >= o && x < o + S.land && y < o + S.land; };
const at = (x, y) => (x < 0 || y < 0 || x >= N || y >= N ? null : S.grid[y * N + x]);
const dist = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)); // square reach, easy to read on a grid
const yen = v => '¥' + (v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e4 ? (v / 1e3).toFixed(1) + 'K' : v < 10 && v % 1 ? v.toFixed(1) : Math.floor(v).toLocaleString('en-US'));
const lastTrain = () => S.nt.m >= LT0 && S.nt.m < LT1;
const clockStr = () => { const t = 18 * 60 + Math.floor(S.nt.m); return String(Math.floor(t / 60) % 24).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };

// ---------- Simulation ----------
let info = [], rate = 0, tiles = [];
function roadNext(x, y) { return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const c = at(x + dx, y + dy); return c && c.t === 'road'; }); }
let cov = {}, noiseF = new Float32Array(N * N), crimeF = new Float32Array(N * N);
function solve() {
  tiles = S.grid.map((c, i) => ({ c, x: i % N, y: Math.floor(i / N), i }));
  info = tiles.map(({ x, y }) => ({ road: roadNext(x, y), power: false, food: false, hype: false, station: false, allow: 1, alley: null, grow: false, beauty: 0, capMul: 1, busy: 0 }));
  const of = t => tiles.filter(o => o.c.t === t);
  const plants = of('power').map(o => ({ ...o, left: POWER_CAP, cap: POWER_CAP, r: POWER_R })).concat(of('substation').map(o => ({ ...o, left: SUB_CAP, cap: SUB_CAP, r: 4 })));
  const nearPlant = o => plants.filter(p => dist(p, o) <= p.r).sort((a, b) => dist(a, o) - dist(b, o));
  const usePower = (o, units) => { const p = nearPlant(o).find(p => p.left >= units); if (p) { p.left -= units; return true; } return false; };
  // signs light up first: an unlit sign brings nobody
  const signs = of('neon').concat(of('holo'));
  for (const s of signs) info[s.i].power = usePower(s, s.c.t === 'holo' ? 2 : 1);
  const station = tiles.find(o => o.c.t === 'station' && info[o.i].road);
  const houses = of('house'), parks = of('park'), shrines = of('shrine'), sentos = of('sento').filter(o => info[o.i].road), yaguras = of('yagura');
  const cafes = of('catcafe').filter(o => info[o.i].road), pagodas = of('pagoda');
  const finds = k => tiles.filter(o => o.c.t === 'find' && o.c.k === k && o.c.seen), relics = finds('relic'), ruins = finds('ruin'), piers = finds('pier');
  if (S.ev && S.ev.k === 'blackout') { const p = plants.find(p => p.x === S.ev.x && p.y === S.ev.y); if (p) p.left = 0; } // the plant that went dark sends nothing
  for (const h of houses) {
    const f = info[h.i];
    f.hype = signs.some(s => info[s.i].power && dist(s, h) <= (s.c.t === 'holo' ? 3 : HYPE_R));
    f.station = !!station && dist(station, h) <= STATION_R;
    f.allow = f.hype ? (f.station ? 3 : 2) : 1;
    // parks and shrines make a street pleasant: higher rent, and walk-ups turn into wooden machiya
    f.beauty = Math.min(6, parks.filter(p => dist(p, h) <= 1).length + 2 * shrines.filter(p => dist(p, h) <= 2).length + 2 * yaguras.filter(p => dist(p, h) <= 2).length + 2 * relics.filter(p => dist(p, h) <= 2).length
      + cafes.filter(p => dist(p, h) <= 2).length + 2 * pagodas.filter(p => dist(p, h) <= 3).length);
    f.capMul = (sentos.some(p => dist(p, h) <= 2) ? 1.25 : 1) * (ruins.some(p => dist(p, h) <= 3) ? 1.15 : 1); // a public bath nearby lets more people share a home
  }
  // homes closest to a plant are served first, so it is easy to see who loses power
  const pd = h => { const p = nearPlant(h)[0]; return p ? dist(p, h) : 99; };
  for (const h of houses.slice().sort((a, b) => pd(a) - pd(b) || a.i - b.i)) info[h.i].power = usePower(h, Math.min(h.c.lv, info[h.i].allow));
  const biz = tiles.filter(o => BIZ[o.c.t]);
  for (const b of biz) info[b.i].power = info[b.i].road && usePower(b, BIZ[b.c.t].pow);
  for (const k of of('konbini')) info[k.i].power = info[k.i].road && usePower(k, 1);
  const alleys = of('yatai').filter(o => info[o.i].road).map(o => ({ ...o, left: FOOD_CAP, served: 0, r: FOOD_R }));
  const konbinis = of('konbini').filter(o => info[o.i].road && info[o.i].power).map(o => ({ ...o, left: KONBINI_CAP, served: 0, r: 1, kon: true }));
  const feeders = alleys.concat(konbinis);
  for (const h of houses) {
    const need = Math.max(1, h.c.pop);
    const a = feeders.filter(a => a.left >= need && dist(a, h) <= a.r).sort((p, q) => (p.kon - q.kon) || dist(p, h) - dist(q, h))[0]; // alleys first, the konbini takes who is left
    if (a) { a.left -= need; a.served += h.c.pop; info[h.i].food = true; info[h.i].alley = a; }
  }
  // noise and trouble spread from buildings; people weigh them against a pleasant street and a view
  noiseF = new Float32Array(N * N); crimeF = new Float32Array(N * N);
  const spread = (F, o, d) => { if (!d) return; const [r, v] = d; for (let y = Math.max(0, o.y - r); y <= Math.min(N - 1, o.y + r); y++) for (let x = Math.max(0, o.x - r); x <= Math.min(N - 1, o.x + r); x++) if (x !== o.x || y !== o.y) F[y * N + x] += v; };
  for (const o of tiles) { const t = o.c.t; if (!t) continue; if (!LOUD_WHEN_LIT.includes(t) || info[o.i].power) spread(noiseF, o, NOISE[t]); if ((t !== 'koban' || info[o.i].road) && (t !== 'konbini' || info[o.i].power)) spread(crimeF, o, CRIME[t]); }
  for (const h of houses) {
    const f = info[h.i];
    f.noise = noiseF[h.i]; f.crime = Math.max(0, crimeF[h.i]);
    f.view = terAt(h.x, h.y) === 2 ? 1 : [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => wet(h.x + dx, h.y + dy)) ? 0.5 : 0;
    f.mood = MOOD0 + Math.min(4, f.beauty) * 0.5 + f.view + (h.c.joy ? 1 : 0) - f.noise - f.crime;
  }
  // a home only grows a floor if its plant and alley have room for the extra people
  for (const h of houses) {
    const f = info[h.i]; if (!f.power || !f.food || h.c.lv >= f.allow || f.mood < 0) continue;
    f.grow = nearPlant(h).some(p => p.left >= 1) && f.alley.left >= capOf(h, h.c.lv + 1) - capOf(h, h.c.lv);
  }
  const lt = lastTrain(), arcades = biz.filter(b => b.c.t === 'arcade' && info[b.i].power);
  let inc = 0;
  for (const k of konbinis) { info[k.i].served = k.served; info[k.i].left = k.left; inc += k.served * YATAI_PAY * 0.6; }
  for (const a of alleys) {
    const f = info[a.i];
    // hashigo: different dishes within 2 squares share customers who hop between them; the same dish splits them
    let mix = 1; f.pals = []; f.rivals = [];
    for (const o of alleys) if (o !== a && dist(o, a) <= FOOD_R) { if (o.c.dish === a.c.dish) { mix *= 0.75; f.rivals.push(o.c.dish); } else { mix *= 1.15; f.pals.push(o.c.dish); } }
    f.arcade = arcades.some(b => dist(b, a) <= 2); if (f.arcade) mix *= 1.2; // gamers get hungry
    f.pier = piers.some(p => dist(p, a) <= 2); if (f.pier) mix *= 1.3;
    f.yag = yaguras.some(p => dist(p, a) <= 2); if (f.yag) mix *= 1.25;
    f.pagoda = pagodas.some(p => dist(p, a) <= 3); if (f.pagoda) mix *= 1.2;
    f.mix = Math.max(0.5, Math.min(2.4, mix));
    f.served = a.served; f.left = a.left;
    f.train = lt && !!station && dist(station, a) <= STATION_R;
    f.boost = (a.c.famous === S.nt.n + 1 ? 2 : 1) * (f.train ? 3 : 1) * f.mix * (festOn() ? 1.5 : 1) * (S.ev && S.ev.k === 'rain' ? 1.5 : 1);
    inc += a.served * YATAI_PAY * f.boost;
  }
  // businesses earn from the people living around them
  const st = tiles.find(o => o.c.t === 'station');
  for (const b of biz) {
    const f = info[b.i], d = BIZ[b.c.t]; if (!f.power) { f.earn = 0; continue; }
    const res = houses.reduce((s, h) => s + (dist(h, b) <= d.r ? h.c.pop : 0), 0);
    f.res = res; f.earn = d.k * Math.min(res, d.max);
    if (b.c.t === 'karaoke' && S.nt.m >= LT0) f.earn *= 2; // after the last train the night owls sing
    if (b.c.t === 'capsule') { f.earn = 2 + (st && dist(st, b) <= 3 ? (lt ? 12 : 4) : 0); } // travellers who missed the last train sleep here
    inc += f.earn;
  }
  for (const c of cafes) { const res = houses.reduce((s, h) => s + (dist(h, c) <= 2 ? h.c.pop : 0), 0); info[c.i].res = res; info[c.i].earn = 0.05 * Math.min(res, 120); inc += info[c.i].earn; }
  for (const o of tiles) if (o.c.t === 'road') { let p = 0; for (const h of houses) if (dist(h, o) <= 1) p += h.c.pop; info[o.i].busy = p; }
  const units = plants.reduce((s, p) => s + p.cap - p.left, 0);
  rate = META_MUL() * (inc + houses.reduce((s, h) => s + h.c.pop * RENT * (1 + 0.25 * info[h.i].beauty) * (h.c.joy ? 1.25 : 1), 0)) - units * UNIT_UPKEEP - signs.length * NEON_UPKEEP;
  for (const p of plants) info[p.i].left = p.left;
  // reach maps for drawing
  cov = {};
  for (const t in REACH_R) {
    const m = cov[t] = new Uint8Array(N * N), r = REACH_R[t];
    for (const o of tiles) if (o.c.t === t) for (let y = Math.max(0, o.y - r); y <= Math.min(N - 1, o.y + r); y++) for (let x = Math.max(0, o.x - r); x <= Math.min(N - 1, o.x + r); x++) m[y * N + x] = 1;
  }
  return houses;
}
const capOf = (h, lv) => Math.round(CAPS[lv] * ((info[h.i] && info[h.i].capMul) || 1));
function houseTarget(h) {
  const f = info[h.i]; if (!f || !f.road) return 0;
  const m = f.mood < 0 ? Math.max(0.25, 1 + 0.25 * f.mood) : 1; // unhappy homes empty out
  if (f.power && f.food) return Math.round(capOf(h, Math.min(h.c.lv, f.allow)) * m);
  return f.power || f.food ? Math.round(3 * m) : 0;
}
let lvlFlash = [], brokeT = 0, landFlash = 0;
function tick(dt) {
  const houses = solve();
  for (const h of houses) {
    const f = info[h.i];
    if (h.c.lv > f.allow) h.c.lv = f.allow;
    // a home that lost power or food shrinks back a floor once its people have left
    if (h.c.lv > 1 && (!f.power || !f.food || f.mood < -1.5) && h.c.pop <= capOf(h, h.c.lv - 1)) h.c.lv--;
    if (f.mood < 0 && !h.c.sad) { h.c.sad = 1; floatAt(h.x, h.y, f.noise >= f.crime ? '💢 too noisy' : '💢 unsafe', '#ff4b6e'); if (!S.tips.sad) { S.tips.sad = 1; tip('People are moving out: ' + (f.noise >= f.crime ? 'too noisy' : 'not safe') + '. Keep loud places away from homes, or add a park, a koban or a konbini. The Map button shows it.', 10); } }
    else if (f.mood >= 0 && h.c.sad) delete h.c.sad;
    const tgt = houseTarget(h);
    h.c.pop = h.c.pop < tgt ? Math.min(tgt, h.c.pop + dt * (1 + tgt * 0.08)) : Math.max(tgt, h.c.pop - dt * 0.8);
    if (f.grow && h.c.pop >= capOf(h, h.c.lv) - 0.01) { // full and allowed: grows a floor
      h.c.lv++; lvlFlash.push({ x: h.x, y: h.y, t: 0 }); sfx('grow'); if (h.c.lv === 3) bump('towers');
      tip(h.c.lv === 2 ? 'A neon block went up! The sign made the street popular.' : 'A tower! The station brings people from all over the city.');
    }
  }
  const earned = rate * dt;
  S.money = Math.max(0, S.money + earned);
  if (earned > 0) S.nt.e += earned;
  // stuck with no money and money going out: point at the way out
  if (S.money < 10 && rate <= 0) { if ((brokeT += dt) > 4) { brokeT = -20; tip('Out of money and losing more. Remove something (half back), or add housing next to an alley.'); } } else brokeT = 0;
  const was = S.nt.m; S.nt.m += dt * NIGHT_MIN / NIGHT_SEC;
  if (was < LT0 && S.nt.m >= LT0) { sfx('train'); tip(S.grid.some(c => c.t === 'station') ? 'Last train! Alleys near the station earn x3 until 0:30.' : 'Last train hour. A station would send this crowd to your alleys.'); }
  if (S.nt.m >= NIGHT_MIN) dawn();
  nightLife(dt);
  const pop = totalPop();
  if (pop > cnt('pop')) best('pop', pop);
  if (!cnt('hashigo3') && info.some(f => f.pals && f.pals.length >= 3)) bump('hashigo3');
  if (!cnt('calm') && pop >= 300 && houses.every(h => info[h.i].mood >= 0)) bump('calm');
  for (const st of SKY_STEPS) if (pop >= st.pop && !S.tips['sky_' + st.k]) { S.tips['sky_' + st.k] = 1; tip(st.t, 6); sfx('grow'); }
  const rk = rankOf(pop); if (S.tips.rank !== rk) { if (S.tips.rank) { tip('Your district is now a ' + rk + '!', 6); sfx('goal'); } S.tips.rank = rk; }
  checkGoal();
}
function dawn() {
  const n = S.nt, pct = Math.min(0.3, 0.1 + 0.05 * n.rush), bonus = Math.max(20, n.e * pct);
  S.money += bonus; n.n++; sfx('dawn'); bump('dawns');
  let msg = 'Dawn! Night ' + n.n + ' made ' + yen(n.e) + '. Dawn bonus +' + yen(bonus) + ' (' + Math.round(pct * 100) + '%, more with every rush you serve)';
  if (S.fest && !S.fest.done) msg = 'The festival ended at ' + yen(n.e) + ' of ' + yen(S.fest.target) + '. Next festival in 3 nights. ' + msg;
  S.fest = null; if (S.ev) endEvent(true);
  if (n.n % 3 === 2) { // every third night is a festival
    S.fest = { target: Math.max(250, Math.round(n.e * 1.4 * (1 - 0.1 * perk('fest')) / 10) * 10), done: false };
    msg = 'Tonight is a FESTIVAL! Alleys earn x1.5. Make ' + yen(S.fest.target) + ' before dawn for fireworks and a prize.';
  }
  tip(msg, 8);
  n.m = 0; n.e = 0; n.rush = 0; save();
}
const festOn = () => !!S.fest;
const festIn = () => 2 - S.nt.n % 3 || 3; // nights until the next festival
const rankOf = p => RANKS.filter(r => p >= r[0]).pop()[1];
const totalPop = () => S.grid.reduce((s, c) => s + (c.t === 'house' ? Math.floor(c.pop) : 0), 0);
const maxLv = () => S.grid.reduce((m, c) => (c.t === 'house' ? Math.max(m, c.lv) : m), 0);
function goalProg(g) {
  if (g.pop) return [totalPop(), g.pop];
  if (g.rush) return [S.rushes, g.rush];
  if (g.lvl) return [maxLv() >= g.lvl ? 1 : 0, 1];
  if (g.dawn) return [S.nt.n, g.dawn];
  return [0, 1];
}
function checkGoal() {
  const g = GOALS[S.goal]; if (!g) return;
  const [a, b] = goalProg(g); if (a < b) return;
  const r = goalReward(g);
  S.money += r; S.goal++; sfx('goal');
  let msg = 'Goal done! +' + yen(r);
  if (g.unlock) { S.unlocked[g.unlock] = 1; msg += ' · New: ' + B[g.unlock].name + '!'; newBtn = g.unlock; }
  tip(msg);
  if (g.land) { S.land = g.land; msg += ' · New land opened!'; landFlash = 1.5; layout(); tip(msg); revealFinds(); }
  save(); hud(true);
}

// ---------- Night life: festivals, one event per night, residents' wishes ----------
let sparks = [], floats = [], booms = [], fwT = 0;
function floatAt(x, y, txt, col) { floats.push({ x, y, txt, col, t: 0 }); }
function nightLife(dt) {
  // festival: reach the target and the sky fills with fireworks
  if (S.fest && !S.fest.done && S.nt.e >= S.fest.target) {
    S.fest.done = true; S.yagura++; bump('fests'); const v = Math.round(S.fest.target * 0.5 * (1 + 0.25 * perk('fest'))); S.money += v; sfx('goal'); newBtn = 'yagura';
    tip('Festival success! Fireworks over the district, +' + yen(v) + ', and you won a Festival Yagura to place for free.', 9); hud(true);
  }
  // one event a night, at a random hour (the first night's comes early so a new player sees one)
  const n = S.nt.n;
  if (S.evN !== n && !S.ev) { S.evAt = S.evAt || (n === 0 ? 150 : 90 + Math.random() * 360); if (S.nt.m >= S.evAt) { S.evN = n; S.evAt = 0; startEvent(n === 0 ? 'vip' : null); } }
  if (S.ev && (S.ev.t -= dt) <= 0) endEvent(false);
  // wishes: a resident asks for something nearby; grant it for a thank-you and happier rent
  for (const w of S.wishes.slice()) {
    w.t -= dt; const c = at(w.x, w.y);
    if (!c || c.t !== 'house') { S.wishes.splice(S.wishes.indexOf(w), 1); continue; }
    if (wishMet(w)) {
      S.wishes.splice(S.wishes.indexOf(w), 1); c.joy = 1; S.joys++; bump('wishes');
      const v = Math.round(Math.max(60, Math.max(1, rate) * 15) * (1 + 0.25 * perk('wish'))); S.money += v; floatAt(w.x, w.y, '♥ +' + yen(v), '#ff8ad0'); sfx('goal');
      tip('Wish granted! "' + wishText(w) + '" The residents thank you (+' + yen(v) + ') and happily pay 25% more rent.', 7);
    } else if (w.t <= 0) S.wishes.splice(S.wishes.indexOf(w), 1);
  }
  if ((S.wishT -= dt) <= 0) { S.wishT = 30 + Math.random() * 20; if (S.wishes.length < 2 + perk('wish')) makeWish(); }
  if (fwT > 0 || (S.fest && S.fest.done)) { if ((fwT -= dt) <= 0) { fwT = 0.5 + Math.random() * 0.8; burst(); } }
}
function startEvent(force) {
  const plants = tiles.filter(o => o.c.t === 'power' && (info[o.i].left ?? POWER_CAP) < POWER_CAP), alleys = tiles.filter(o => o.c.t === 'yatai' && info[o.i].road), roads = roadTiles();
  const can = [plants.length && 'blackout', roads.length && alleys.length && 'vip', alleys.length && 'rain'].filter(Boolean);
  const k = can.includes(force) ? force : can[Math.floor(Math.random() * can.length)]; if (!k) return;
  if (k === 'blackout') { const p = plants.sort((a, b) => (info[a.i].left ?? 0) - (info[b.i].left ?? 0))[0]; S.ev = { k, x: p.x, y: p.y, t: 45, max: 45 }; tip('BLACKOUT! A power plant went dark. Tap it to fix it before the homes empty out.', 7); sfx('bad'); }
  if (k === 'vip') { S.ev = { k, t: 40, max: 40 }; tip('Rumour: a celebrity is walking your streets in disguise. Find the one with the gold glow and tap them!', 8); sfx('train'); }
  if (k === 'rain') { S.ev = { k, t: 60, max: 60 }; tip('Downpour! Everyone crowds under the yatai awnings: alleys x1.5, and a rush now pays double tips.', 7); sfx('train'); }
  solve();
}
function endEvent(quiet, won) {
  const e = S.ev; S.ev = null; solve(); if (quiet || !e) return;
  if (won) return;
  if (e.k === 'blackout') tip('The plant came back on by itself, but the homes lost people while it was dark.', 6);
  if (e.k === 'vip') tip('The celebrity slipped away without being noticed.', 6);
  if (e.k === 'rain') tip('The rain eased off.', 4);
}
function fixBlackout() { bump('fixes'); const v = Math.max(50, Math.round(Math.max(1, rate) * 10)); S.money += v; floatAt(S.ev.x, S.ev.y, '⚡ +' + yen(v), '#2ff3ff'); sfx('grow'); tip('Fixed! The lights are back on (+' + yen(v) + ').', 5); endEvent(false, true); }
function catchVip() {
  bump('vips');
  const v = Math.max(200, Math.round(Math.max(1, rate) * 30)); S.money += v; sfx('goal');
  const w = walkers.find(w => w.vip), al = tiles.filter(o => o.c.t === 'yatai' && info[o.i].road).sort((a, b) => dist(a, w) - dist(b, w))[0];
  if (al) al.c.famous = S.nt.n + 1;
  floatAt(Math.round(w.x), Math.round(w.y), '★ +' + yen(v), '#ffd35a');
  tip('You spotted the celebrity! +' + yen(v) + (al ? ', and their post made the ' + DISH_NAME[al.c.dish] + ' alley famous x2 tonight.' : '.'), 8);
  walkers = walkers.filter(x => !x.vip); endEvent(false, true);
}
const WISHES = {
  park:   { t: 'A sakura park next door, please!', ok: (w) => near(w, 'park', 1) },
  dish:   { t: '', ok: (w) => tiles.some(o => o.c.t === 'yatai' && o.c.dish === w.dish && dist(o, w) <= 2) },
  neon:   { t: 'A lit neon sign on our street!', ok: (w) => tiles.some(o => o.c.t === 'neon' && info[o.i].power && dist(o, w) <= 2), need: 'neon' },
  sento:  { t: 'A sento to soak in after work.', ok: (w) => near(w, 'sento', 2), need: 'sento' },
  shrine: { t: 'A shrine nearby to pray at.', ok: (w) => near(w, 'shrine', 2), need: 'shrine' },
};
const near = (w, t, r) => tiles.some(o => o.c.t === t && dist(o, w) <= r);
const wishText = w => w.k === 'dish' ? 'We want ' + DISH_NAME[w.dish] + ' within 2 squares!' : WISHES[w.k].t;
function wishMet(w) { return WISHES[w.k] ? WISHES[w.k].ok(w) : true; }
function makeWish() {
  const hs = tiles.filter(o => o.c.t === 'house' && o.c.pop >= 3 && info[o.i].road && !S.wishes.some(w => w.x === o.x && w.y === o.y) && isOpen(o.x, o.y));
  if (!hs.length) return;
  const h = hs[Math.floor(Math.random() * hs.length)], opts = [];
  for (const k in WISHES) {
    if (WISHES[k].need && !S.unlocked[WISHES[k].need]) continue;
    if (k === 'dish') { const d = DISHES.filter(d => !tiles.some(o => o.c.t === 'yatai' && o.c.dish === d && dist(o, h) <= 2)); if (d.length) opts.push({ k, dish: d[Math.floor(Math.random() * d.length)] }); continue; }
    if (!WISHES[k].ok(h)) opts.push({ k });
  }
  if (!opts.length) return;
  const w = Object.assign({ x: h.x, y: h.y, t: 150 }, opts[Math.floor(Math.random() * opts.length)]);
  S.wishes.push(w); sfx('ok');
  if (!S.tips.wish) { S.tips.wish = 1; tip('A resident made a wish (the bubble over a home). Tap the home to read it, then grant it for a thank-you.', 8); }
}
function burst() { // one firework over the district
  const x = W * (0.15 + Math.random() * 0.7), y = 90 + Math.random() * H * 0.25, col = ['#ff3fa4', '#2ff3ff', '#ffd35a', '#ff8a3c', '#b98aff'][Math.floor(Math.random() * 5)];
  for (let q = 0; q < 48; q++) { const a = q / 48 * Math.PI * 2, v = 70 + Math.random() * 60; sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1.4 + Math.random() * 0.6, col }); }
  booms.push({ x, y, col, t: 0 });
  if (sparks.length > 600) sparks.splice(0, sparks.length - 600);
  sfx('pop');
}

// ---------- Building ----------
function place(x, y, drag) {
  const c = at(x, y); if (!c) return;
  if (tool === 'look') { if (c.t === 'yatai') openRush(x, y); else if (c.t) describe(x, y); return; }
  if (tool === 'bull') {
    if (!c.t) return;
    if (c.t === 'find') { if (!drag) tip('Landmarks found in the fog stay where they are.'); return; }
    const back = Math.floor(costOf(c.t) / COST_GROW / 2); rec(y * N + x, back); S.money += back; Object.assign(c, { t: null, pop: 0, lv: 1 });
    for (const k of ['dish', 'word', 'rushN', 'famous', 'joy', 'sad']) delete c[k];
    sfx('remove'); save(); solve(); return;
  }
  if (!isOpen(x, y)) { if (!drag) tip('This land is not open yet. Goals open more land around the district.'); return; }
  if (c.t) { if (!drag && c.t !== tool) tip('Something is already here. Use Remove first.'); return; }
  if (terAt(x, y) === 3) { if (!drag) tip('That is the sea. Nothing can be built on it.'); return; }
  if (terAt(x, y) === 1 && tool !== 'road') { if (!drag) tip('That is water. Only a road can cross it, as a bridge.'); return; }
  if (tool === 'station' && S.grid.some(o => o.t === 'station')) { tip('One station per district.'); return; }
  if (tool === 'yagura') { if (S.yagura < 1) { tip('Win a festival to get a Festival Yagura.'); return; } rec(y * N + x, 0); if (undoQ) undoQ.yag++; S.yagura--; Object.assign(c, { t: 'yagura', pop: 0, lv: 1 }); sfx('build'); solve(); explain(x, y); if (S.yagura < 1) tool = 'look'; save(); hud(); return; }
  const cost = costAt(tool, x, y); if (S.money < cost) { if (!drag || tool !== 'road') tip('Not enough money yet: ' + B[tool].name + ' costs ' + yen(cost) + '.'); return; }
  rec(y * N + x, -cost); S.money -= cost; Object.assign(c, { t: tool, pop: 0, lv: 1 }); if (!cnt('built_' + tool)) bump('built_' + tool);
  if (tool === 'road' && wet(x, y)) { bump('bridges'); if (!S.tips.bridge) { S.tips.bridge = 1; tip('A bridge! Roads can cross water (5x the price).', 6); } }
  if (tool === 'yatai') { // a new alley prefers a dish its neighbours don't sell, so hashigo pairs come naturally
    const near = tiles.filter(o => o.c.t === 'yatai' && dist(o, { x, y }) <= FOOD_R).map(o => o.c.dish);
    const pool = DISHES.filter(d => !near.includes(d));
    c.dish = (pool.length ? pool : DISHES)[Math.floor(Math.random() * (pool.length || DISHES.length))];
    const wish = S.wishes.find(w => w.k === 'dish' && dist(w, { x, y }) <= 2 && !near.includes(w.dish)); if (wish) c.dish = wish.dish; // the cooks listen to the neighbours
  }
  if (tool === 'neon') c.word = NEON_WORDS[Math.floor(Math.random() * NEON_WORDS.length)];
  sfx(tool === 'road' ? 'road' : 'build'); save(); solve(); if (!drag) explain(x, y);
}
// undo: the last tap or drag can be taken back for a short while, money and all
let undoQ = null, undoNew = false;
const undoStart = () => { undoNew = true; };
function rec(i, money) {
  if (undoNew) { undoQ = { cells: new Map(), money: 0, yag: 0, t: 20 }; undoNew = false; }
  if (!undoQ) return;
  if (!undoQ.cells.has(i)) undoQ.cells.set(i, JSON.stringify(S.grid[i]));
  undoQ.money += money; undoQ.t = 20;
}
function undo() {
  if (!undoQ || undoQ.t <= 0) return;
  if (S.money < undoQ.money) { tip('Not enough money to undo that removal.'); return; }
  for (const [i, c] of undoQ.cells) S.grid[i] = JSON.parse(c);
  S.money -= undoQ.money; S.yagura += undoQ.yag; undoQ = null;
  sfx('remove'); solve(); save(); hud(); tip('Undone.', 2);
}
function explain(x, y) {
  const i = y * N + x, f = info[i], c = at(x, y);
  if (c.t === 'house' && !f.road) tip('Housing needs a road right next to it.');
  else if (c.t === 'house' && !f.power) tip('No power here. A power plant feeds homes within 3 squares.');
  else if (c.t === 'house' && !f.food) tip('No food nearby. People want a yatai alley within 2 squares.');
  else if (c.t === 'yatai' && !f.road) tip('A yatai alley needs a road next to it, or nobody can reach it.');
  else if (c.t === 'yatai') tip(DISH_NAME[c.dish] + ' alley is open. Tap it any time to serve its rush.' + (f.pals && f.pals.length ? ' Hashigo with ' + f.pals.map(d => DISH_NAME[d]).join(' & ') + ': +' + Math.round((f.mix - 1) * 100) + '%' : ''));
  else if (c.t === 'neon' && !f.power) tip('The sign is dark. It needs power within 3 squares.');
  else if (c.t === 'neon') tip('The sign is lit! Full housing within 2 squares grows into a neon block.');
  else if (c.t === 'station' && !f.road) tip('The station needs a road next to it.');
  else if (c.t === 'station') tip('Station open. Neon blocks within 3 squares can become towers, and the last train fills nearby alleys.');
  else if (c.t === 'house') tip('Power, food and a road: people are moving in!');
  else if (c.t === 'yagura') tip('Festival Yagura: homes within 2 are very pleasant and alleys within 2 earn +25%.');
  else if (c.t === 'park') tip('Sakura park: homes next to it are nicer (rent +25%). Two parks or a shrine turn walk-ups into wooden machiya.');
  else if (c.t === 'shrine') tip('Shrine: homes within 2 squares count as very pleasant (rent +50%, machiya style).');
  else if (c.t === 'sento' && !f.road) tip('The sento needs a road next to it.');
  else if (c.t === 'sento') tip('Sento open: homes within 2 squares fit 25% more people.');
  else if ((c.t === 'arcade' || c.t === 'office') && !f.road) tip('It needs a road next to it.');
  else if (c.t === 'arcade' && !f.power) tip('The arcade is dark: it needs 2 units of power within 3 squares.');
  else if (c.t === 'office' && !f.power) tip('The office is dark: it needs 3 units of power within 3 squares.');
  else if (c.t === 'arcade') tip('Arcade open: earns from residents within 3 squares, and yatai alleys within 2 get +20%.');
  else if (c.t === 'office') tip('Office tower open: earns from residents within 3 squares (up to 250).');
  else if (NEWK[c.t] && NEWK[c.t].pow && !f.road && c.t !== 'holo') tip('It needs a road next to it.');
  else if (NEWK[c.t] && NEWK[c.t].pow && !f.power) tip('It is dark: it needs power within 3 squares (or 4 from a substation).');
  else if (HELP[c.t]) tip(HELP[c.t]);
}
function describe(x, y) {
  const i = y * N + x, f = info[i], c = at(x, y);
  if (c.t === 'find') { const F = FINDS[c.k]; tip(F.name + ' (found in the fog): ' + F.what + '.', 7); return; }
  if (c.t === 'yagura') { tip('Festival Yagura, won at a festival: homes within 2 are very pleasant, alleys within 2 earn +25%.', 7); return; }
  if (c.t === 'house') {
    const miss = [!f.road && 'a road', !f.power && 'power', !f.food && 'food'].filter(Boolean);
    const next = f.allow > c.lv ? (f.grow ? ' Growing a floor when full.' : ' Could grow, but its power plant or alley is full.') : c.lv === 1 ? ' A lit neon sign within 2 would let it grow.' : c.lv === 2 ? ' A station within 3 would make it a tower.' : '';
    const extra = (f.beauty ? ' Pleasant street: rent +' + f.beauty * 25 + '%.' : '') + (f.capMul > 1 ? ' Sento nearby: +25% room.' : '')
      + ' Mood: ' + (f.mood >= 2 ? 'happy' : f.mood >= 0 ? 'okay' : 'unhappy, moving out') + (f.noise > 0 ? ' · noise -' + f.noise : '') + (f.crime > 0 ? ' · trouble -' + f.crime : '') + (f.view ? ' · view +' + f.view : '') + '.';
    tip([f.beauty >= 2 ? 'Machiya' : 'Walk-up', 'Neon block', 'Tower'][c.lv - 1] + ': ' + Math.floor(c.pop) + ' / ' + capOf({ i }, Math.min(c.lv, f.allow)) + ' residents.' + (miss.length ? ' Missing ' + miss.join(' and ') + '.' : next) + extra, 7);
  } else if (c.t === 'power') tip('Power plant: ' + (f.left != null ? f.left : POWER_CAP) + ' of ' + POWER_CAP + ' units free. Walk-ups use 1, neon blocks 2, towers 3. Each unit in use costs ¥' + UNIT_UPKEEP + '/sec.', 7);
  else if (c.t === 'neon') tip(f.power ? 'The ' + c.word + ' sign is lit.' : 'The sign is dark: no power within 3 squares.', 7);
  else if (c.t === 'substation') tip('Substation: ' + (f.left != null ? f.left : SUB_CAP) + ' of ' + SUB_CAP + ' units free, within 4 squares.', 7);
  else if (c.t === 'konbini' && f.power && f.road) tip('Konbini feeds ' + Math.floor(f.served || 0) + ' / ' + KONBINI_CAP + ' residents next to it who have no alley, earning ' + yen((f.served || 0) * YATAI_PAY * 0.6) + ' / sec.', 7);
  else if (c.t === 'catcafe' && f.road) tip('Cat Café: homes within 2 are nicer, and ' + Math.floor(f.res || 0) + ' neighbours drop in (' + yen(f.earn || 0) + ' / sec).', 7);
  else if (c.t === 'capsule' && f.power) tip('Capsule Hotel: ' + yen(f.earn || 0) + ' / sec. Near a station, travellers who miss the last train pay much more.', 7);
  else if ((c.t === 'arcade' || c.t === 'office' || c.t === 'karaoke') && f.power) tip(B[c.t].name + ': ' + Math.floor(f.res || 0) + ' residents within 3 squares, earning ' + yen(f.earn || 0) + ' / sec.', 7);
  else if (c.t === 'yatai' && f.road) {
    const parts = [DISH_NAME[c.dish] + ' alley feeds ' + Math.floor(f.served || 0) + ' / ' + FOOD_CAP];
    if (f.arcade) parts.push('arcade crowd +20%');
    if (f.pals.length) parts.push('hashigo with ' + f.pals.map(d => DISH_NAME[d]).join(' & '));
    if (f.rivals.length) parts.push('splits customers with another ' + DISH_NAME[c.dish] + ' alley');
    tip(parts.join(' · ') + ' (x' + f.mix.toFixed(2) + ')', 7);
  } else explain(x, y);
}
let tipT = 0;
function tip(msg, sec) { $('tip').textContent = msg; $('tip').classList.add('on'); tipT = sec || 5; }

// ---------- Drawing ----------
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight;
  cv.width = W * DPR; cv.height = H * DPR;
  layout();
}
function layout() {
  const portrait = W < 600, toolsH = ($('tools') && $('tools').offsetHeight) || 60;
  document.documentElement.style.setProperty('--toolsH', toolsH + 'px');
  const top = portrait ? 140 : 76, bottom = toolsH + 30, L = S.land;
  const base = Math.min((W - 16) / L, ((H - top - bottom) / L) * 2 * 0.82);
  if (!cam.set) { cam.z = portrait ? 1.3 : 1.2; cam.set = true; }
  tw = base * cam.z; th = tw / 2;
  const cx = W / 2, cy = top + (H - top - bottom) / 2;
  // keep the board's centre within reach of the screen
  const lim = L * tw / 2;
  cam.x = Math.max(-lim, Math.min(lim, cam.x)); cam.y = Math.max(-lim / 2, Math.min(lim / 2, cam.y));
  ox = cx + cam.x; oy = cy - N * th / 2 + th * 0.4 + cam.y;
}
function zoomAt(f, px, py) {
  const z = Math.max(0.8, Math.min(2.6, cam.z * f)), k = z / cam.z;
  cam.x = (cam.x + W / 2 - px) * k - (W / 2 - px); cam.y = (cam.y - py + H / 2) * k + py - H / 2;
  cam.z = z; layout();
}
const sx = (x, y) => ox + (x - y) * tw / 2, sy = (x, y) => oy + (x + y) * th / 2;
const onScreen = (x, y) => { const cx = sx(x, y), cy = sy(x, y); return cx > -tw && cx < W + tw && cy < H + th && cy > -th * 2; }; // buildings rise above their square, never below it
function pick(px, py) {
  const a = (px - ox) / (tw / 2), b = (py - oy) / (th / 2);
  const x = Math.floor((a + b) / 2), y = Math.floor((b - a) / 2);
  return x >= 0 && y >= 0 && x < N && y < N ? { x, y } : null;
}
function diamond(x, y) {
  const cx = sx(x, y), cy = sy(x, y);
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + tw / 2, cy + th / 2); ctx.lineTo(cx, cy + th); ctx.lineTo(cx - tw / 2, cy + th / 2); ctx.closePath();
}
function box(x, y, h, inset, top, left, right, edge) {
  const cx = sx(x, y), cy = sy(x, y) + th / 2, hw = tw / 2 * (1 - inset), hh = th / 2 * (1 - inset);
  const T = [cx, cy - hh - h], R = [cx + hw, cy - h], Bm = [cx, cy + hh - h], L = [cx - hw, cy - h];
  ctx.fillStyle = left; ctx.beginPath(); ctx.moveTo(L[0], L[1]); ctx.lineTo(Bm[0], Bm[1]); ctx.lineTo(Bm[0], Bm[1] + h); ctx.lineTo(L[0], L[1] + h); ctx.fill();
  ctx.fillStyle = right; ctx.beginPath(); ctx.moveTo(R[0], R[1]); ctx.lineTo(Bm[0], Bm[1]); ctx.lineTo(Bm[0], Bm[1] + h); ctx.lineTo(R[0], R[1] + h); ctx.fill();
  ctx.fillStyle = top; ctx.beginPath(); ctx.moveTo(T[0], T[1]); ctx.lineTo(R[0], R[1]); ctx.lineTo(Bm[0], Bm[1]); ctx.lineTo(L[0], L[1]); ctx.closePath(); ctx.fill();
  if (h > 4) {
    const k = Math.min(h, th * 0.7);
    ctx.fillStyle = 'rgba(255,80,170,0.12)'; ctx.beginPath(); ctx.moveTo(L[0], L[1] + h - k); ctx.lineTo(Bm[0], Bm[1] + h - k); ctx.lineTo(Bm[0], Bm[1] + h); ctx.lineTo(L[0], L[1] + h); ctx.fill();
    ctx.fillStyle = 'rgba(255,150,70,0.09)'; ctx.beginPath(); ctx.moveTo(R[0], R[1] + h - k); ctx.lineTo(Bm[0], Bm[1] + h - k); ctx.lineTo(Bm[0], Bm[1] + h); ctx.lineTo(R[0], R[1] + h); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(L[0], L[1]); ctx.lineTo(Bm[0], Bm[1]); ctx.lineTo(R[0], R[1]); ctx.moveTo(Bm[0], Bm[1]); ctx.lineTo(Bm[0], Bm[1] + h); ctx.stroke();
  }
  if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = 1.5; ctx.shadowColor = edge; ctx.shadowBlur = 8; ctx.stroke(); ctx.shadowBlur = 0; }
  return { L, R, Bm, T, cx, cy, hw, hh, h };
}
const rain = Array.from({ length: 110 }, () => ({ x: Math.random(), y: Math.random(), v: 0.6 + Math.random() * 0.6 }));
const SKY = Array.from({ length: 22 }, (_, k) => ({ h: 40 + ((k * 73) % 110), win: (k * 37) % 5 }));
function skyTint() {
  const m = S.nt.m;
  if (m < 80) return ['255,120,60', '200,60,140', 1 - m / 80];
  if (m > 570) return ['120,170,255', '255,150,180', (m - 570) / 90];
  return null;
}
// the sky changes as the district grows: drones, flying cars, a hologram koi, a blimp
const DRONES = Array.from({ length: 9 }, (_, k) => ({ p: k / 9, h: 0.1 + (k * 37 % 30) / 100, s: 0.02 + (k % 4) * 0.008 }));
const CARS = Array.from({ length: 7 }, (_, k) => ({ p: k / 7, lane: k % 3, s: 0.05 + (k % 3) * 0.02, c: ['#ff3fa4', '#2ff3ff', '#ffd35a'][k % 3] }));
function drawSky(t) {
  const pop = totalPop(), top = 70;
  if (pop >= 60) for (const d of DRONES) {
    const x = ((d.p + t * d.s) % 1) * (W + 40) - 20, y = top + d.h * H * 0.5 + Math.sin(t * 2 + d.p * 9) * 4;
    ctx.fillStyle = 'rgba(30,20,50,0.9)'; ctx.fillRect(x - 5, y - 1, 10, 2);
    ctx.fillStyle = Math.sin(t * 6 + d.p * 20) > 0 ? '#ff4b6e' : '#2ff3ff'; ctx.beginPath(); ctx.arc(x, y + 2, 1.6, 0, 7); ctx.fill();
  }
  if (pop >= 200) for (const c of CARS) {
    const dir = c.lane % 2 ? -1 : 1, u = (c.p + t * c.s) % 1, x = dir > 0 ? u * (W + 80) - 40 : W + 40 - u * (W + 80), y = top + 30 + c.lane * 26;
    const g = ctx.createLinearGradient(x - dir * 40, y, x, y); g.addColorStop(0, hexA(c.c, 0)); g.addColorStop(1, hexA(c.c, 0.8));
    ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - dir * 40, y); ctx.lineTo(x, y); ctx.stroke();
    ctx.fillStyle = '#1b1530'; ctx.beginPath(); ctx.ellipse(x, y, 7, 3, 0, 0, 7); ctx.fill(); ctx.fillStyle = c.c; ctx.fillRect(x + dir * 5 - 1, y - 1, 2, 2);
  }
  if (pop >= 400) { // the koi
    const kx = W * (0.5 + 0.35 * Math.sin(t * 0.13)), ky = top + 60 + 25 * Math.sin(t * 0.31), ang = Math.cos(t * 0.13) > 0 ? 0 : Math.PI, wag = Math.sin(t * 3) * 0.35;
    ctx.save(); ctx.translate(kx, ky); ctx.rotate(ang); ctx.globalAlpha = 0.55; ctx.shadowColor = '#ff8ad0'; ctx.shadowBlur = 20;
    ctx.fillStyle = '#ffb3d9'; ctx.beginPath(); ctx.ellipse(0, 0, 46, 15, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#ff5a3c'; ctx.beginPath(); ctx.ellipse(10, -3, 14, 7, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(-14, 3, 10, 5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#9ff6ff'; ctx.beginPath(); ctx.moveTo(-40, 0); ctx.lineTo(-70, -18 + wag * 20); ctx.lineTo(-62, 0); ctx.lineTo(-70, 18 + wag * 20); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  if (pop >= 700) {
    const bx = ((t * 0.012) % 1) * (W + 300) - 150, by = top + 140;
    ctx.fillStyle = '#2a2244'; ctx.beginPath(); ctx.ellipse(bx, by, 70, 20, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(10,5,20,0.9)'; ctx.fillRect(bx - 36, by - 8, 72, 16);
    ctx.fillStyle = ['#ff3fa4', '#2ff3ff', '#ffd35a'][Math.floor(t / 2) % 3]; ctx.font = '900 12px "Hiragino Sans","Yu Gothic","Meiryo",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(['夜市 NIGHT MARKET', 'ラーメン RAMEN', '不夜城'][Math.floor(t / 2) % 3], bx, by);
  }
}
function draw(t, dt) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#140a2c'); g.addColorStop(1, '#05030b');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const tint = skyTint();
  if (tint) { const k = ctx.createLinearGradient(0, 0, 0, H * 0.6); k.addColorStop(0, 'rgba(' + tint[0] + ',' + 0.4 * tint[2] + ')'); k.addColorStop(1, 'rgba(' + tint[1] + ',0)'); ctx.fillStyle = k; ctx.fillRect(0, 0, W, H * 0.6); }
  // far skyline: two layers, a broadcast tower and searchlights, all growing with the district
  const pop = totalPop(), grow = Math.min(1, pop / 600), bw = W / SKY.length, base = Math.max(120, oy - th * 2) + 60;
  const moon = ctx.createRadialGradient(W * 0.78, 90, 4, W * 0.78, 90, 70); moon.addColorStop(0, 'rgba(255,220,240,0.35)'); moon.addColorStop(0.25, 'rgba(255,190,220,0.12)'); moon.addColorStop(1, 'rgba(255,190,220,0)');
  ctx.fillStyle = moon; ctx.fillRect(W * 0.78 - 70, 20, 140, 140);
  SKY.forEach((b, k) => { // back layer
    const h = (b.h * 0.8 + 30) * (0.8 + grow * 0.9), x = ((k + 0.5) * bw * 1.3) % (W + bw) - bw, y = base - h - 30;
    ctx.fillStyle = 'rgba(40,22,80,0.55)'; ctx.fillRect(x, y, bw * 1.1, h + 300);
  });
  if (pop >= 120) { // searchlights sweep the clouds
    for (let q = 0; q < 2; q++) {
      const a = Math.sin(t * 0.35 + q * 2.1) * 0.5, x0 = W * (0.25 + q * 0.5), y0 = base;
      const g2 = ctx.createLinearGradient(x0, y0, x0 + Math.sin(a) * H, y0 - Math.cos(a) * H); g2.addColorStop(0, 'rgba(200,220,255,0.12)'); g2.addColorStop(1, 'rgba(200,220,255,0)');
      ctx.fillStyle = g2; ctx.beginPath(); ctx.moveTo(x0 - 3, y0); ctx.lineTo(x0 + Math.sin(a - 0.06) * H, y0 - Math.cos(a - 0.06) * H); ctx.lineTo(x0 + Math.sin(a + 0.06) * H, y0 - Math.cos(a + 0.06) * H); ctx.lineTo(x0 + 3, y0); ctx.fill();
    }
  }
  { // broadcast tower
    const tx0 = W * 0.18, th0 = 120 + grow * 90, ty = base - th0;
    ctx.strokeStyle = 'rgba(60,40,110,0.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(tx0 - 14, base); ctx.lineTo(tx0, ty); ctx.lineTo(tx0 + 14, base); ctx.moveTo(tx0 - 9, base - th0 * 0.35); ctx.lineTo(tx0 + 9, base - th0 * 0.35); ctx.moveTo(tx0 - 5, base - th0 * 0.65); ctx.lineTo(tx0 + 5, base - th0 * 0.65); ctx.stroke();
    ctx.fillStyle = 'rgba(60,40,110,0.9)'; ctx.fillRect(tx0 - 7, base - th0 * 0.7, 14, 6);
    if (Math.sin(t * 2) > 0) glowDot(tx0, ty, 2.5, '#ff4b6e', 10);
    for (let q = 0; q < 4; q++) { ctx.fillStyle = 'hsla(' + ((t * 50 + q * 90) % 360) + ',90%,65%,0.6)'; ctx.fillRect(tx0 - 6 + q * 3, base - th0 * 0.7 + 1.5, 2, 3); }
  }
  SKY.forEach((b, k) => { // front layer with lit windows and the odd rooftop sign
    const h = b.h * (0.7 + grow * 1.1), x = k * bw, y = base - h;
    ctx.fillStyle = 'rgba(70,35,130,0.42)'; ctx.fillRect(x, y, bw - 4, h + 300);
    if (grow > 0.05) for (let w = 0; w < 10; w++) { if ((w * 7 + k) % 10 >= grow * 10) continue; ctx.fillStyle = (w + b.win) % 3 ? 'rgba(255,63,164,0.4)' : 'rgba(47,243,255,0.4)'; ctx.fillRect(x + 5 + (w % 3) * (bw / 3 - 3), y + 10 + Math.floor(w / 3) * 13, 3, 5); }
    if (k % 5 === 2 && grow > 0.2) { ctx.fillStyle = ['rgba(255,63,164,0.55)', 'rgba(47,243,255,0.55)', 'rgba(255,211,90,0.55)'][k % 3]; ctx.fillRect(x + 3, y - 10, bw - 10, 7); }
  });
  // ground mist where the skyline meets the district
  const mist = ctx.createLinearGradient(0, base - 40, 0, base + 40); mist.addColorStop(0, 'rgba(120,60,160,0)'); mist.addColorStop(0.5, 'rgba(120,60,160,0.18)'); mist.addColorStop(1, 'rgba(120,60,160,0)');
  ctx.fillStyle = mist; ctx.fillRect(0, base - 40, W, 80);
  drawSky(t);
  if (sparks.length || booms.length) { ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; for (const p of sparks) { const px = p.x, py = p.y; p.vy += 55 * dt; p.vx *= 0.985; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; const a = Math.max(0, Math.min(1, p.life)); ctx.strokeStyle = hexA(p.col, a); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(px - p.vx * 0.06, py - p.vy * 0.06); ctx.lineTo(p.x, p.y); ctx.stroke(); } ctx.lineCap = 'butt';
    for (const b of booms) { b.t += dt; const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, 90); g.addColorStop(0, hexA(b.col, 0.35 * Math.max(0, 1 - b.t * 2))); g.addColorStop(1, hexA(b.col, 0)); ctx.fillStyle = g; ctx.fillRect(b.x - 90, b.y - 90, 180, 180); } booms = booms.filter(b => b.t < 0.5); ctx.globalCompositeOperation = 'source-over'; sparks = sparks.filter(p => p.life > 0); }
  const showReach = !!REACH_R[tool] || tool === 'house';
  const hv = hover && showReach ? hover : null;
  const R = REACH_R[tool];
  const rcOf = t => RC[t] || 'rgba(200,180,255,0.22)';
  const RC = { power: 'rgba(47,243,255,0.22)', yatai: 'rgba(255,160,60,0.26)', neon: 'rgba(255,63,164,0.24)', station: 'rgba(255,211,90,0.2)', park: 'rgba(255,158,200,0.26)', shrine: 'rgba(255,90,90,0.22)', sento: 'rgba(120,200,255,0.24)', arcade: 'rgba(190,120,255,0.24)', office: 'rgba(120,170,255,0.22)' };
  later = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    if (!onScreen(x, y)) continue;
    if (!isOpen(x, y)) { // land not opened yet: dark canal water fading into the night
      const o = (N - S.land) / 2, d = Math.max(o - x, o - y, x - (o + S.land - 1), y - (o + S.land - 1));
      if (d > 3) continue;
      ctx.globalAlpha = 1 - (d - 1) / 3; diamond(x, y); ctx.fillStyle = (x + y) % 2 ? '#0a1124' : '#0b1328'; ctx.fill(); ctx.globalAlpha = 1;
      { const cx = sx(x, y), cy = sy(x, y) + th / 2, u = Math.sin(t * 0.4 + x * 1.7 + y); ctx.fillStyle = 'rgba(170,150,220,' + (0.07 + 0.04 * u) * (1 - (d - 1) / 3) + ')'; ctx.beginPath(); ctx.ellipse(cx + u * tw * 0.1, cy - th * 0.2, tw * 0.55, th * 0.45, 0, 0, 7); ctx.fill(); } // fog
      const fc = at(x, y); if (fc.t === 'find' && !fc.seen) { const cx = sx(x, y), cy = sy(x, y) + th / 2 - th * 0.6 + Math.sin(t * 2 + x) * 3; later.push(() => { glowDot(cx, cy, Math.max(7, tw * 0.13), 'rgba(255,211,90,0.25)', 14); ctx.fillStyle = '#ffd35a'; ctx.font = '900 ' + Math.max(11, Math.round(tw * 0.2)) + 'px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('?', cx, cy + 1); }); }
      if ((x * 7 + y * 3) % 11 === 0) { const cx = sx(x, y), cy = sy(x, y) + th / 2; ctx.strokeStyle = 'rgba(47,243,255,' + (0.06 + 0.05 * Math.sin(t + x)) + ')'; ctx.beginPath(); ctx.moveTo(cx - tw * 0.2, cy); ctx.lineTo(cx + tw * 0.2, cy); ctx.stroke(); }
      continue;
    }
    const tr = S.ter[i];
    diamond(x, y); ctx.fillStyle = tr === 1 ? '#0a2638' : tr === 3 ? '#061a30' : tr === 2 ? '#211740' : '#120c22'; ctx.fill(); ctx.strokeStyle = tr === 2 ? 'rgba(190,150,255,0.22)' : 'rgba(140,100,255,0.16)'; ctx.lineWidth = 1; ctx.stroke();
    if (tr === 1 || tr === 3) { const cx = sx(x, y), cy = sy(x, y) + th / 2, u = Math.sin(t * 1.4 + x * 1.3 + y * 0.7); ctx.strokeStyle = 'rgba(120,220,255,' + (0.14 + 0.1 * u) + ')'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx - tw * 0.22 + u * 3, cy - th * 0.05); ctx.lineTo(cx + tw * 0.05 + u * 3, cy - th * 0.05); ctx.moveTo(cx - tw * 0.05 - u * 3, cy + th * 0.15); ctx.lineTo(cx + tw * 0.2 - u * 3, cy + th * 0.15); ctx.stroke(); if ((x * 5 + y * 3) % 4 === 0) { ctx.fillStyle = 'rgba(255,63,164,' + (0.1 + 0.06 * u) + ')'; ctx.beginPath(); ctx.ellipse(cx, cy, tw * 0.16, th * 0.1, 0, 0, 7); ctx.fill(); } }
    if (tr === 2) { const cx = sx(x, y), cy = sy(x, y) + th / 2; ctx.strokeStyle = 'rgba(190,150,255,0.14)'; ctx.beginPath(); ctx.ellipse(cx, cy, tw * 0.3, th * 0.3, 0, 0, 7); ctx.ellipse(cx, cy, tw * 0.15, th * 0.15, 0, 0, 7); ctx.stroke(); }
    if (showReach && cov.yatai) {
      if (cov.yatai[i]) { diamond(x, y); ctx.fillStyle = 'rgba(255,160,60,0.13)'; ctx.fill(); }
      if (cov.power[i]) { diamond(x, y); ctx.fillStyle = 'rgba(47,243,255,0.08)'; ctx.fill(); }
      if (R && tool !== 'power' && tool !== 'yatai' && cov[tool][i]) { diamond(x, y); ctx.fillStyle = rcOf(tool).replace(/[\d.]+\)$/, '0.1)'); ctx.fill(); }
    }
    if (hv && R && dist(hv, { x, y }) <= R) { diamond(x, y); ctx.fillStyle = rcOf(tool); ctx.fill(); }
    const nz = hv && (NOISE[tool] || CRIME[tool]); // where this building would bring noise or trouble (red) or safety (blue)
    if (nz && (x !== hv.x || y !== hv.y)) { const n = NOISE[tool], c2 = CRIME[tool], bad = (n && dist(hv, { x, y }) <= n[0]) || (c2 && c2[1] > 0 && dist(hv, { x, y }) <= c2[0]), good = c2 && c2[1] < 0 && dist(hv, { x, y }) <= c2[0]; if (bad || good) { diamond(x, y); ctx.strokeStyle = bad ? 'rgba(255,75,110,0.7)' : 'rgba(120,170,255,0.7)'; ctx.lineWidth = 1.5; ctx.stroke(); } }
    if (mapMode) { const v = mapCol(i); if (v) { diamond(x, y); ctx.fillStyle = v; ctx.fill(); } }
  }
  if (landFlash > 0) { landFlash -= dt; ctx.fillStyle = 'rgba(255,211,90,' + Math.max(0, landFlash) * 0.15 + ')'; ctx.fillRect(0, 0, W, H); }
  badgeNear = hover;
  const badSpot = p => tool === 'bull' || !isOpen(p.x, p.y) || terAt(p.x, p.y) === 3 || (terAt(p.x, p.y) === 1 && tool !== 'road');
  if (hover && tool !== 'look') { diamond(hover.x, hover.y); ctx.strokeStyle = badSpot(hover) ? '#ff4b6e' : '#ffd35a'; ctx.lineWidth = 2; ctx.stroke(); }
  canalBoats(t);
  stepWalkers(dt);
  hits = [];
  for (let s = 0; s < N * 2 - 1; s++) {
    for (let y = 0; y < N; y++) { const x = s - y; if (x >= 0 && x < N && onScreen(x, y)) drawTile(x, y, t); }
    for (const w of walkers) if (Math.floor(w.x + 0.5) + Math.floor(w.y + 0.5) === s) drawWalker(w);
  }
  for (const f of later) f();
  if (MAPS[mapMode] === 'mood') for (const o of tiles) if (o.c.t === 'house' && onScreen(o.x, o.y) && info[o.i]) { const m = info[o.i].mood; glowDot(sx(o.x, o.y), sy(o.x, o.y) + th * 0.2, Math.max(4, tw * 0.09), m < 0 ? '#ff4b6e' : m < 2 ? '#ffd35a' : '#5aff9a', 10); }
  floats = floats.filter(f => (f.t += dt) < 1.8);
  for (const f of floats) { ctx.globalAlpha = Math.max(0, 1 - f.t / 1.8); ctx.font = '900 15px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(10,6,20,0.9)'; const fx = sx(f.x, f.y), fy = sy(f.x, f.y) - th - f.t * 34; ctx.strokeText(f.txt, fx, fy); ctx.fillStyle = f.col; ctx.fillText(f.txt, fx, fy); ctx.globalAlpha = 1; }
  if (hover && tool !== 'look') { diamond(hover.x, hover.y); ctx.strokeStyle = badSpot(hover) ? 'rgba(255,75,110,0.9)' : 'rgba(255,211,90,0.9)'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]); } // again on top, so buildings in front can't hide it
  // level-up flashes
  lvlFlash = lvlFlash.filter(f => (f.t += dt) < 1.2);
  for (const f of lvlFlash) { const cx = sx(f.x, f.y), cy = sy(f.x, f.y) + th / 2; ctx.strokeStyle = 'rgba(255,211,90,' + (1 - f.t / 1.2) + ')'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(cx, cy, tw * (0.3 + f.t), th * (0.3 + f.t), 0, 0, 7); ctx.stroke(); }
  // low drifting mist and a soft vignette
  for (let q = 0; q < 3; q++) { const fy = H * (0.45 + q * 0.13) + Math.sin(t * 0.2 + q) * 12, fg = ctx.createLinearGradient(0, fy - 30, 0, fy + 30); fg.addColorStop(0, 'rgba(150,120,200,0)'); fg.addColorStop(0.5, 'rgba(150,120,200,0.05)'); fg.addColorStop(1, 'rgba(150,120,200,0)'); ctx.fillStyle = fg; ctx.fillRect(0, fy - 30, W, 60); }
  const vg = ctx.createRadialGradient(W / 2, H * 0.5, Math.min(W, H) * 0.35, W / 2, H * 0.5, Math.max(W, H) * 0.75); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(3,1,8,0.55)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  const pour = S.ev && S.ev.k === 'rain';
  ctx.strokeStyle = pour ? 'rgba(190,210,255,0.4)' : 'rgba(190,210,255,0.22)'; ctx.lineWidth = 1; ctx.beginPath();
  for (const d of rain) { d.y += d.v * dt * (pour ? 1.6 : 0.9); if (d.y > 1) { d.y = 0; d.x = Math.random(); } const px = d.x * W, py = d.y * H; ctx.moveTo(px, py); ctx.lineTo(px - 2, py + 12); if (pour) { ctx.moveTo(px + W * 0.37 % W, (py + H * 0.5) % H); ctx.lineTo(px + W * 0.37 % W - 3, (py + H * 0.5) % H + 16); } }
  ctx.stroke();
}
function windows(b, n, lit, cols) {
  const rows = Math.ceil(n / 2);
  for (let k = 0; k < n; k++) {
    const side = k % 2, row = Math.floor(k / 2), on = k < lit;
    const u = side ? 0.65 : 0.35, base = side ? [b.Bm[0] + (b.R[0] - b.Bm[0]) * 0.5, b.Bm[1] + (b.R[1] - b.Bm[1]) * 0.5] : [b.L[0] + (b.Bm[0] - b.L[0]) * 0.5, b.L[1] + (b.Bm[1] - b.L[1]) * 0.5];
    const wy = base[1] + b.h * (0.15 + row * 0.75 / rows) - 2, wx = base[0] - (u - 0.5) * 2;
    ctx.fillStyle = on ? cols[k % cols.length] : 'rgba(255,255,255,0.05)';
    ctx.fillRect(wx - tw * 0.04, wy, Math.max(2, tw * 0.08), Math.max(2, b.h * 0.5 / rows));
  }
}
const JP = '"Hiragino Sans","Yu Gothic","Meiryo",sans-serif';
function glowDot(x, y, r, col, blur) { ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = blur || 8; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.shadowBlur = 0; }
function faceText(b, ch, col, t) { // a glyph on the building's left face
  ctx.fillStyle = col; ctx.font = '900 ' + Math.max(8, Math.round(tw * 0.16)) + 'px ' + JP; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = col; ctx.shadowBlur = 8; ctx.fillText(ch, (b.L[0] + b.Bm[0]) / 2, (b.L[1] + b.Bm[1]) / 2 + b.h * 0.45); ctx.shadowBlur = 0;
}
function roofExtras(b, sd, t) {
  const cx = b.T[0], cy = b.T[1] + th * 0.25 * (1 - 0.2);
  const k = sd % 5;
  if (k === 0) { ctx.fillStyle = '#3c3456'; ctx.fillRect(cx - tw * 0.07, cy - th * 0.45, tw * 0.14, th * 0.4); ctx.fillStyle = '#4c4470'; ctx.beginPath(); ctx.ellipse(cx, cy - th * 0.45, tw * 0.07, th * 0.07, 0, 0, 7); ctx.fill(); } // water tank
  else if (k === 1) { ctx.fillStyle = '#5a5470'; ctx.fillRect(cx - tw * 0.14, cy - th * 0.18, tw * 0.1, th * 0.14); ctx.fillRect(cx + tw * 0.03, cy - th * 0.1, tw * 0.1, th * 0.14); } // AC units
  else if (k === 2) { ctx.strokeStyle = '#6a6490'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - th * 0.8); ctx.stroke(); if (Math.sin(t * 3 + sd) > 0) glowDot(cx, cy - th * 0.8, 1.6, '#ff4b6e'); } // antenna
  else if (k === 3) { ctx.strokeStyle = 'rgba(200,190,230,0.5)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(cx - tw * 0.15, cy - th * 0.25); ctx.lineTo(cx + tw * 0.15, cy - th * 0.12); ctx.stroke(); for (let q = 0; q < 3; q++) { ctx.fillStyle = ['#ff8ad0', '#9ff6ff', '#ffe08a'][q]; ctx.fillRect(cx - tw * 0.1 + q * tw * 0.08, cy - th * 0.23 + q * th * 0.04, tw * 0.04, th * 0.12); } } // laundry
  else { const col = ['#ff3fa4', '#2ff3ff', '#ffd35a'][sd % 3]; ctx.fillStyle = 'rgba(10,5,20,0.9)'; ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.fillRect(cx - tw * 0.16, cy - th * 0.6, tw * 0.32, th * 0.32); ctx.strokeRect(cx - tw * 0.16, cy - th * 0.6, tw * 0.32, th * 0.32); ctx.fillStyle = col; ctx.font = '900 ' + Math.max(7, Math.round(tw * 0.12)) + 'px ' + JP; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(['酒', '麺', '湯', '夜', '電'][sd % 5], cx, cy - th * 0.44); } // rooftop sign
}
function drawTile(x, y, t) {
  const c = at(x, y), i = y * N + x, f = info[i] || {};
  if (!isOpen(x, y)) return;
  if (!c.t) { if (isOpen(x, y) && !wet(x, y)) lotDetails(x, y, t); return; }
  let sd = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263); sd = Math.imul(sd ^ (sd >>> 13), 1274126177); sd = ((sd ^ (sd >>> 16)) >>> 0) % 97;
  if (c.t === 'road') {
    const busy = f.busy || 0;
    diamond(x, y); ctx.fillStyle = busy > 45 ? '#33243f' : '#28233e'; ctx.fill();
    if (wet(x, y)) { ctx.strokeStyle = 'rgba(210,150,90,0.85)'; ctx.lineWidth = 2; ctx.stroke(); } // a bridge
    const cx = sx(x, y), cy = sy(x, y) + th / 2;
    ctx.strokeStyle = 'rgba(255,211,90,0.45)'; ctx.setLineDash([3, 4]); ctx.lineWidth = 1.2;
    const rx = (at(x + 1, y) || {}).t === 'road' || (at(x - 1, y) || {}).t === 'road', ry = (at(x, y + 1) || {}).t === 'road' || (at(x, y - 1) || {}).t === 'road';
    ctx.beginPath();
    if (rx || !ry) { ctx.moveTo(cx - tw / 4, cy - th / 4); ctx.lineTo(cx + tw / 4, cy + th / 4); }
    if (ry) { ctx.moveTo(cx + tw / 4, cy - th / 4); ctx.lineTo(cx - tw / 4, cy + th / 4); }
    ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,63,164,' + (0.06 + 0.04 * Math.sin(t * 1.3 + x * 2 + y)) + ')'; ctx.beginPath(); ctx.ellipse(cx + tw * 0.12, cy + th * 0.05, tw * 0.12, th * 0.08, 0, 0, 7); ctx.fill();
    // busy streets get strings of paper lanterns, the busiest a glowing neon arch
    if (busy > 12 || festOn()) {
      const dx = rx || !ry ? 1 : -1, n = busy > 45 || festOn() ? 4 : 3;
      ctx.strokeStyle = 'rgba(40,30,60,0.9)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(cx - tw * 0.3 * dx, cy - th * 0.3 - th * 0.55); ctx.quadraticCurveTo(cx, cy - th * 0.35, cx + tw * 0.3 * dx, cy + th * 0.3 - th * 0.55); ctx.stroke();
      for (let q = 1; q <= n; q++) { const u = q / (n + 1); glowDot(cx + (u - 0.5) * tw * 0.6 * dx, cy + (u - 0.5) * th * 0.6 - th * 0.55 + Math.sin(u * Math.PI) * th * 0.18, Math.max(1.5, tw * 0.03), festOn() ? ['#ff3b2f', '#fff1e0', '#ff3fa4'][(q + x + y) % 3] : (q + x) % 3 ? '#ff5a3c' : '#ffd35a', 6); }
    }
    roadProps(x, y, t, cx, cy);
    if (busy > 45 && (x + y) % 3 === 0) {
      ctx.strokeStyle = (x + y) % 2 ? '#2ff3ff' : '#ff3fa4'; ctx.lineWidth = 2; ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.moveTo(cx - tw * 0.25, cy); ctx.lineTo(cx - tw * 0.25, cy - th * 1.1); ctx.lineTo(cx + tw * 0.25, cy - th * 1.1); ctx.lineTo(cx + tw * 0.25, cy); ctx.stroke(); ctx.shadowBlur = 0;
    }
    return;
  }
  if (c.t === 'house') {
    const lv = c.lv, cap = capOf({ i }, Math.min(lv, f.allow || 1)) || 8, full = c.pop / cap;
    const wood = lv === 1 && (f.beauty || 0) >= 2;
    const art = artFor(lv === 3 ? 'tower' : lv === 2 ? 'neon' : wood ? 'machiya' : 'walkup', sd);
    if (art) {
      if (full > 0.9) lightPool(sx(x, y), sy(x, y) + th / 2, tw * 0.7, lv === 3 ? 'rgba(47,243,255,0.25)' : lv === 2 ? 'rgba(255,63,164,0.25)' : 'rgba(255,190,110,0.22)');
      const a = drawArt(art, x, y, lv === 3 ? 0.96 : lv === 2 ? 0.8 : 0.86, sd, full < 0.15 ? 0.55 : full < 0.6 ? 0.25 : 0);
      const miss = !f.road ? 'ROAD' : !f.power && !f.food ? 'POWER + FOOD' : !f.power ? 'POWER' : !f.food ? 'FOOD' : '';
      if (miss) warn(a.cx, a.top + 4, miss, x, y);
      wishBubble(x, y, a.cx + a.w * 0.22, a.top, t);
      return;
    }
    const hgt = th * [0, 1.3, 2.6, 4.4][lv] * (0.85 + (sd % 5) * 0.07);
    const pal = wood ? ['#6a4a34', '#4a3222', '#36241a'] : [null, ['#3a2d5e', '#241a40', '#1a1230'], ['#45285e', '#2c1842', '#1f1030'], ['#24334f', '#16203a', '#0f182c']][lv];
    const b = box(x, y, hgt, lv === 3 ? 0.14 : 0.18, pal[0], pal[1], pal[2], lv >= 2 && full > 0.9 ? (lv === 3 ? 'rgba(47,243,255,0.8)' : 'rgba(255,63,164,0.8)') : null);
    const nWin = [0, 4, 8, 12][lv];
    windows(b, nWin, Math.round(Math.min(1, full) * nWin), wood ? ['#ffcf7a'] : lv === 3 ? ['#2ff3ff', '#bfe9ff'] : ['#ff8ad0', '#2ff3ff', '#ffd35a']);
    if (f.road && lv < 3) storefront(b, sd, t, (x + y) % 2);
    if (!wood) wallBits(b, sd, lv);
    wires(x, y, b);
    if (wood) { // machiya: dark tiled roof and a red lantern by the door
      ctx.fillStyle = '#25212e'; ctx.beginPath(); ctx.moveTo(b.L[0] - 3, b.L[1] + 1); ctx.lineTo(b.T[0], b.T[1] - th * 0.4); ctx.lineTo(b.R[0] + 3, b.R[1] + 1); ctx.lineTo(b.Bm[0], b.Bm[1] + 3); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#3a3448'; ctx.lineWidth = 1; ctx.stroke();
      glowDot(b.Bm[0] - tw * 0.14, b.Bm[1] + b.h * 0.45, Math.max(2, tw * 0.045), '#ff3b2f', 10);
    } else if (lv < 3) roofExtras(b, sd, t);
    if (lv === 2) { // a vertical neon sign on the corner
      const col = ['#ff3fa4', '#2ff3ff', '#ffd35a'][sd % 3], w = Math.max(5, tw * 0.1), hx = b.L[0] + (b.Bm[0] - b.L[0]) * 0.25, hy = b.L[1] + (b.Bm[1] - b.L[1]) * 0.25 + b.h * 0.12;
      ctx.fillStyle = 'rgba(10,5,20,0.92)'; ctx.fillRect(hx - w / 2, hy, w, b.h * 0.7);
      ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.shadowColor = col; ctx.shadowBlur = Math.sin(t * 7 + sd) > -0.95 ? 8 : 0; ctx.strokeRect(hx - w / 2, hy, w, b.h * 0.7); ctx.shadowBlur = 0;
      ctx.fillStyle = col; ctx.font = '900 ' + Math.max(6, Math.round(w * 0.8)) + 'px ' + JP; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const word = ['居酒屋', 'カラオケ', '喫茶', '質屋', '雀荘'][sd % 5];
      [...word].forEach((ch, k) => ctx.fillText(ch, hx, hy + b.h * 0.7 * (k + 0.5) / word.length));
    }
    if (lv === 3) {
      ctx.fillStyle = 'rgba(255,63,164,' + (0.6 + 0.4 * Math.sin(t * 3 + x)) + ')'; ctx.fillRect(b.T[0] - 1, b.T[1] - th * 0.6, 2, th * 0.6); ctx.beginPath(); ctx.arc(b.T[0], b.T[1] - th * 0.6, 2.5, 0, 7); ctx.fill();
      // hologram billboard on the right face
      const hue = (t * 40 + sd * 10) % 360, mx = (b.Bm[0] + b.R[0]) / 2, my = (b.Bm[1] + b.R[1]) / 2 + b.h * 0.3;
      ctx.fillStyle = 'hsla(' + hue + ',90%,65%,0.35)'; ctx.beginPath(); ctx.moveTo(mx - tw * 0.16, my - th * 0.08 - b.h * 0.12); ctx.lineTo(mx + tw * 0.16, my - th * 0.24 - b.h * 0.12); ctx.lineTo(mx + tw * 0.16, my - th * 0.24 + b.h * 0.12); ctx.lineTo(mx - tw * 0.16, my - th * 0.08 + b.h * 0.12); ctx.closePath(); ctx.fill();
    }
    const miss = !f.road ? 'ROAD' : !f.power && !f.food ? 'POWER + FOOD' : !f.power ? 'POWER' : !f.food ? 'FOOD' : '';
    if (miss) warn(b.T[0], b.T[1] - 6, miss, x, y);
    return;
  }
  if (c.t === 'park') {
    diamond(x, y); ctx.fillStyle = '#17281f'; ctx.fill();
    const cx = sx(x, y), cy = sy(x, y) + th / 2;
    ctx.fillStyle = '#3a2420'; ctx.fillRect(cx - 1.5, cy - th * 0.9, 3, th * 0.9);
    for (const [ox2, oy2, r] of [[0, -1.1, 0.32], [-0.22, -0.85, 0.24], [0.22, -0.85, 0.24]]) { ctx.fillStyle = 'rgba(255,158,200,0.85)'; ctx.beginPath(); ctx.arc(cx + ox2 * tw * 0.5, cy + oy2 * th, r * tw * 0.5, 0, 7); ctx.fill(); }
    const gg = ctx.createRadialGradient(cx, cy - th * 0.9, 1, cx, cy - th * 0.9, tw * 0.45); gg.addColorStop(0, 'rgba(255,180,220,0.25)'); gg.addColorStop(1, 'rgba(255,180,220,0)'); ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(cx, cy - th * 0.9, tw * 0.45, 0, 7); ctx.fill();
    for (let q = 0; q < 3; q++) { const u = (t * 0.25 + q / 3 + sd / 97) % 1; ctx.fillStyle = 'rgba(255,190,220,' + (1 - u) + ')'; ctx.fillRect(cx + Math.sin(u * 6 + q) * tw * 0.3, cy - th * 1.1 + u * th * 1.2, 2, 2); }
    return;
  }
  const NK = NEWK[c.t];
  if (NK) {
    const im = artFor(c.t, 0), dark = NK.pow && !f.power;
    if (!dark) lightPool(sx(x, y), sy(x, y) + th / 2, tw * 0.7, NK.glow);
    let top, cx0;
    if (im) { const a = drawArt(im, x, y, NK.w, 2, dark ? 0.55 : 0); top = a.top; cx0 = a.cx; }
    else { const b = box(x, y, th * NK.h, 0.16, NK.c[0], NK.c[1], NK.c[2], dark ? null : NK.edge); faceText(b, NK.g, dark ? 'rgba(150,130,180,0.6)' : NK.edge, t); top = b.T[1]; cx0 = b.T[0]; }
    if (c.t === 'holo' && !dark) { const hue = (t * 40 + sd * 30) % 360; ctx.fillStyle = 'hsla(' + hue + ',95%,65%,0.16)'; ctx.beginPath(); ctx.ellipse(cx0, top + tw * 0.25, tw * 0.3, tw * 0.18, 0, 0, 7); ctx.fill(); }
    if (c.t === 'karaoke' && !dark && S.nt.m >= LT0 && Math.sin(t * 4 + sd) > 0) { ctx.fillStyle = '#ff5ad1'; ctx.font = '900 ' + Math.round(tw * 0.16) + 'px system-ui'; ctx.textAlign = 'center'; ctx.fillText('♪', cx0 + tw * 0.22, top + 6 - (t * 20 % 14)); }
    if (c.t === 'substation' && Math.sin(t * 6 + sd) > 0.6) glowDot(cx0 + (sd % 3 - 1) * tw * 0.1, top + 8, 2.5, '#2ff3ff', 14);
    if (!f.road && c.t !== 'pagoda' && c.t !== 'holo' && c.t !== 'substation') warn(cx0, top + 4, 'ROAD', x, y); else if (dark) warn(cx0, top + 4, 'POWER', x, y);
    return;
  }
  const SP = { shrine: [0.95, 'rgba(255,90,90,0.22)'], sento: [0.95, 'rgba(120,200,255,0.22)'], arcade: [0.92, 'rgba(190,120,255,0.3)'], office: [0.86, 'rgba(47,243,255,0.22)'], station: [1.15, 'rgba(255,211,90,0.25)'] }[c.t];
  const spArt = SP && artFor(c.t, 0);
  if (spArt) {
    const needPow = c.t === 'arcade' || c.t === 'office', dark = needPow && !f.power;
    if (!dark) lightPool(sx(x, y), sy(x, y) + th / 2, tw * 0.7, c.t === 'station' && lastTrain() ? 'rgba(255,63,164,0.35)' : SP[1]);
    if (c.t === 'sento') for (let q = 0; q < 3; q++) { const u = (t * 0.3 + q / 3) % 1; ctx.fillStyle = 'rgba(220,230,255,' + (0.3 * (1 - u)) + ')'; ctx.beginPath(); ctx.arc(sx(x, y) + tw * 0.12 + u * tw * 0.2, sy(x, y) - th * 1.6 - u * th * 1.2, 3 + u * tw * 0.12, 0, 7); ctx.fill(); }
    const a = drawArt(spArt, x, y, SP[0], 2, dark ? 0.55 : 0);
    if (!f.road) warn(a.cx, a.top + 4, 'ROAD', x, y); else if (dark) warn(a.cx, a.top + 4, 'POWER', x, y);
    return;
  }
  if (c.t === 'shrine') {
    diamond(x, y); ctx.fillStyle = '#2a2632'; ctx.fill();
    const b = box(x, y, th * 0.6, 0.38, '#4a3030', '#3a2020', '#2a1616', null);
    ctx.fillStyle = '#2a2230'; ctx.beginPath(); ctx.moveTo(b.L[0] - 4, b.L[1] + 1); ctx.lineTo(b.T[0], b.T[1] - th * 0.35); ctx.lineTo(b.R[0] + 4, b.R[1] + 1); ctx.lineTo(b.Bm[0], b.Bm[1] + 3); ctx.closePath(); ctx.fill();
    const cx = sx(x, y), cy = sy(x, y) + th * 0.92, w = tw * 0.22, h = th * 0.95;
    ctx.strokeStyle = '#ff3b2f'; ctx.lineWidth = Math.max(2, tw * 0.035); ctx.shadowColor = '#ff3b2f'; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.moveTo(cx - w, cy); ctx.lineTo(cx - w, cy - h); ctx.moveTo(cx + w, cy); ctx.lineTo(cx + w, cy - h); ctx.moveTo(cx - w * 1.4, cy - h); ctx.lineTo(cx + w * 1.4, cy - h); ctx.moveTo(cx - w * 1.1, cy - h * 0.78); ctx.lineTo(cx + w * 1.1, cy - h * 0.78); ctx.stroke(); ctx.shadowBlur = 0;
    return;
  }
  if (c.t === 'sento') {
    const b = box(x, y, th * 1.0, 0.14, '#2f4a5e', '#1f3346', '#15253a', null);
    const chx = b.T[0] + tw * 0.12, chy = b.T[1] + th * 0.2;
    ctx.fillStyle = '#3a4656'; ctx.fillRect(chx - 2.5, chy - th * 1.6, 5, th * 1.6);
    for (let q = 0; q < 3; q++) { const u = (t * 0.3 + q / 3) % 1; ctx.fillStyle = 'rgba(220,230,255,' + (0.35 * (1 - u)) + ')'; ctx.beginPath(); ctx.arc(chx + u * tw * 0.2, chy - th * 1.6 - u * th * 1.2, 3 + u * tw * 0.12, 0, 7); ctx.fill(); }
    faceText(b, '♨', '#9fd8ff', t);
    if (!f.road) warn(b.T[0], b.T[1] - 6, 'ROAD', x, y);
    return;
  }
  if (c.t === 'arcade') {
    const hue = (t * 60) % 360, on = f.power;
    const b = box(x, y, th * 1.2, 0.12, '#3a1f4a', '#25142f', '#1a0e22', on ? 'hsl(' + hue + ',90%,60%)' : null);
    if (on) for (let q = 0; q < 3; q++) { ctx.strokeStyle = 'hsl(' + ((hue + q * 120) % 360) + ',90%,60%)'; ctx.lineWidth = 1.5; const k = 0.3 + q * 0.2; ctx.beginPath(); ctx.moveTo(b.L[0], b.L[1] + b.h * k); ctx.lineTo(b.Bm[0], b.Bm[1] + b.h * k); ctx.stroke(); }
    faceText(b, 'ゲ', on ? '#ffd35a' : 'rgba(150,130,180,0.6)', t);
    if (!f.road) warn(b.T[0], b.T[1] - 6, 'ROAD', x, y); else if (!on) warn(b.T[0], b.T[1] - 6, 'POWER', x, y);
    return;
  }
  if (c.t === 'office') {
    const on = f.power, b = box(x, y, th * 6.2, 0.2, '#1f2d4d', '#142038', '#0e182a', on ? 'rgba(47,243,255,0.5)' : null);
    windows(b, 16, on ? 13 + (sd % 4) : 0, ['#9ff6ff', '#2ff3ff', '#bfe9ff']);
    if (on) {
      const hue = (t * 30 + sd * 20) % 360, mx = (b.Bm[0] + b.R[0]) / 2, my = (b.Bm[1] + b.R[1]) / 2 + b.h * 0.25;
      ctx.fillStyle = 'hsla(' + hue + ',90%,62%,0.4)'; ctx.fillRect(mx - tw * 0.12, my - b.h * 0.12, tw * 0.24, b.h * 0.24);
      if (Math.sin(t * 2.5 + sd) > 0) glowDot(b.T[0], b.T[1] - 3, 2.5, '#ff4b6e', 12);
    }
    if (!f.road) warn(b.T[0], b.T[1] - 6, 'ROAD', x, y); else if (!on) warn(b.T[0], b.T[1] - 6, 'POWER', x, y);
    return;
  }
  if (c.t === 'power') {
    const art = artFor('power', sd);
    if (art) {
      lightPool(sx(x, y), sy(x, y) + th / 2, tw * 0.6, 'rgba(47,243,255,' + (0.12 + 0.08 * Math.sin(t * 4 + x)) + ')');
      const out = S.ev && S.ev.k === 'blackout' && S.ev.x === x && S.ev.y === y;
      const a = drawArt(art, x, y, 0.92, sd, out ? 0.6 : 0);
      if (out) { badge(a.cx, a.top + 2, '⚡ FIX! tap', '#ff4b6e', Math.sin(t * 8) > 0); fixAt = [a.cx, a.top - 7]; return; }
      later.push(() => { const p = 0.6 + 0.4 * Math.sin(t * 4 + x), r = Math.max(6, tw * 0.1); ctx.fillStyle = 'rgba(6,20,30,0.9)'; ctx.strokeStyle = 'rgba(47,243,255,' + p + ')'; ctx.lineWidth = 1.5; ctx.shadowColor = '#2ff3ff'; ctx.shadowBlur = 10 * p; ctx.beginPath(); ctx.arc(a.cx, a.top + r, r, 0, 7); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0; ctx.fillStyle = '#ffe14a'; ctx.font = '900 ' + Math.round(r * 1.3) + 'px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('⚡', a.cx, a.top + r + 1); });
      return;
    }
    const b = box(x, y, th * 0.6, 0.12, '#1f5f7a', '#133e52', '#0d2c3c', '#2ff3ff');
    const p = 0.5 + 0.5 * Math.sin(t * 4 + x), cx = b.T[0], cy = b.T[1] + th * 0.35, ch = th * 1.3;
    ctx.fillStyle = '#0f3446'; ctx.fillRect(cx - tw * 0.08, cy - ch, tw * 0.16, ch);
    ctx.strokeStyle = 'rgba(47,243,255,' + (0.55 + 0.45 * p) + ')'; ctx.lineWidth = 2; ctx.shadowColor = '#2ff3ff'; ctx.shadowBlur = 12;
    for (let k = 1; k <= 3; k++) { ctx.beginPath(); ctx.ellipse(cx, cy - ch * k / 3.4, tw * 0.13, tw * 0.05, 0, 0, 7); ctx.stroke(); }
    ctx.shadowBlur = 0;
    return;
  }
  if (c.t === 'neon') {
    const cx = sx(x, y), cy = sy(x, y) + th / 2, lit = f.power, hgt = th * 2.2, w = tw * 0.26;
    ctx.fillStyle = '#1a1028'; ctx.fillRect(cx - 1.5, cy - hgt, 3, hgt);
    const col = ['#ff3fa4', '#2ff3ff', '#ffd35a'][(x + y) % 3];
    ctx.fillStyle = 'rgba(10,5,20,0.9)'; ctx.strokeStyle = lit ? col : 'rgba(150,130,180,0.5)'; ctx.lineWidth = 2;
    if (lit && Math.sin(t * 9 + x * 5) > -0.97) { ctx.shadowColor = col; ctx.shadowBlur = 16; }
    ctx.beginPath(); ctx.roundRect(cx - w / 2, cy - hgt, w, hgt * 0.6, 4); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
    ctx.fillStyle = lit ? col : 'rgba(150,130,180,0.6)'; ctx.font = '900 ' + Math.round(w * 0.75) + 'px "Hiragino Sans","Yu Gothic","Meiryo",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(c.word || '夜', cx, cy - hgt * 0.7);
    if (lit) { const gg = ctx.createRadialGradient(cx, cy, 2, cx, cy, tw * 0.6); gg.addColorStop(0, hexA(col, 0.25)); gg.addColorStop(1, hexA(col, 0)); ctx.fillStyle = gg; ctx.beginPath(); ctx.ellipse(cx, cy, tw * 0.6, th * 0.6, 0, 0, 7); ctx.fill(); }
    else warn(cx, cy - hgt - 4, 'POWER', x, y);
    return;
  }
  if (c.t === 'station') {
    const b = box(x, y, th * 1.1, 0.04, '#4a4266', '#2e2744', '#221c34', 'rgba(255,211,90,0.8)');
    ctx.fillStyle = '#5a1f2a'; ctx.beginPath(); ctx.moveTo(b.L[0] - 4, b.L[1] + 2); ctx.lineTo(b.T[0], b.T[1] - th * 0.35); ctx.lineTo(b.R[0] + 4, b.R[1] + 2); ctx.lineTo(b.Bm[0], b.Bm[1] + th * 0.2); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = lastTrain() ? '#ff3fa4' : 'rgba(255,211,90,0.7)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = lastTrain() ? '#ff3fa4' : '#ffd35a'; ctx.font = '900 ' + Math.round(tw * 0.17) + 'px "Hiragino Sans","Yu Gothic","Meiryo",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 10; ctx.fillText('駅', (b.L[0] + b.Bm[0]) / 2, (b.L[1] + b.Bm[1]) / 2 + b.h * 0.5); ctx.shadowBlur = 0;
    if (!f.road) warn(b.T[0], b.T[1] - 6, 'ROAD', x, y);
    return;
  }
  if (c.t === 'find') {
    const F = FINDS[c.k], cx = sx(x, y), cy = sy(x, y) + th / 2;
    lightPool(cx, cy, tw * 0.6, hexA(F.col, 0.22));
    if (c.k === 'relic') { // a small mossy shrine behind a red torii
      diamond(x, y); ctx.fillStyle = '#1d2a1e'; ctx.fill();
      const b = box(x, y, th * 0.7, 0.36, '#3a4a32', '#2a3624', '#1e281a', null);
      ctx.fillStyle = '#26302a'; ctx.beginPath(); ctx.moveTo(b.L[0] - 4, b.L[1] + 1); ctx.lineTo(b.T[0], b.T[1] - th * 0.4); ctx.lineTo(b.R[0] + 4, b.R[1] + 1); ctx.lineTo(b.Bm[0], b.Bm[1] + 3); ctx.closePath(); ctx.fill();
      for (let q = 0; q < 5; q++) glowDot(cx + Math.cos(q * 1.3 + sd) * tw * 0.3, cy + Math.sin(q * 1.7) * th * 0.25, 1.4, 'rgba(160,255,170,' + (0.4 + 0.3 * Math.sin(t * 2 + q)) + ')', 6); // fireflies
      const ty = cy + th * 0.32, w = tw * 0.18, h = th * 0.9; ctx.strokeStyle = '#ff3b2f'; ctx.lineWidth = Math.max(2, tw * 0.03); ctx.shadowColor = '#ff3b2f'; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.moveTo(cx - w, ty); ctx.lineTo(cx - w, ty - h); ctx.moveTo(cx + w, ty); ctx.lineTo(cx + w, ty - h); ctx.moveTo(cx - w * 1.4, ty - h); ctx.lineTo(cx + w * 1.4, ty - h); ctx.stroke(); ctx.shadowBlur = 0;
    } else if (c.k === 'pier') { // a wooden landing with a lantern boat tied up
      diamond(x, y); ctx.fillStyle = '#0c1630'; ctx.fill();
      box(x, y, th * 0.18, 0.2, '#6a4a30', '#4a3222', '#36241a', null);
      ctx.fillStyle = '#2a1e18'; ctx.beginPath(); ctx.ellipse(cx + tw * 0.22, cy + th * 0.18, tw * 0.2, th * 0.09, -0.45, 0, 7); ctx.fill();
      for (let q = 0; q < 3; q++) glowDot(cx - tw * 0.2 + q * tw * 0.2, cy - th * 0.55 - (q === 1 ? 3 : 0), Math.max(2, tw * 0.04), q === 1 ? '#ffd35a' : '#ff5a3c', 10);
    } else { // ghost station: an old platform and a flickering sign
      const b = box(x, y, th * 0.35, 0.08, '#3a3a4a', '#2a2a36', '#1e1e28', null);
      ctx.strokeStyle = '#5a5a6a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(b.L[0] + tw * 0.1, b.L[1]); ctx.lineTo(b.L[0] + tw * 0.1, b.L[1] - th); ctx.lineTo(b.R[0] - tw * 0.1, b.R[1] - th); ctx.lineTo(b.R[0] - tw * 0.1, b.R[1]); ctx.stroke();
      if (Math.sin(t * 13 + sd) > -0.7) { ctx.fillStyle = F.col; ctx.shadowColor = F.col; ctx.shadowBlur = 10; ctx.font = '900 ' + Math.max(9, Math.round(tw * 0.16)) + 'px ' + JP; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('駅', b.T[0], b.T[1] - th * 0.75); ctx.shadowBlur = 0; }
    }
    hits.push({ x, y, l: cx - tw * 0.35, r: cx + tw * 0.35, t: cy - th * 1.6, b: cy });
    if (tw >= 70 || tool === 'look') badge(cx, cy - th * 1.3, F.jp + ' ' + F.name, F.col);
    return;
  }
  if (c.t === 'yagura') { // the festival tower: drum platform on four legs, red-white bunting, lantern strings to the corners
    const cx = sx(x, y), cy = sy(x, y) + th / 2, top = cy - th * 1.9;
    lightPool(cx, cy, tw * 0.8, 'rgba(255,120,60,0.3)');
    ctx.strokeStyle = '#5a3a24'; ctx.lineWidth = Math.max(2, tw * 0.035);
    ctx.beginPath(); for (const [a, b2] of [[-0.3, 0], [0.3, 0], [0, -0.17], [0, 0.17]]) { ctx.moveTo(cx + a * tw, cy + b2 * th * 2); ctx.lineTo(cx + a * tw * 0.7, top + th * 0.3 + b2 * th * 1.2); } ctx.stroke();
    ctx.fillStyle = '#7a4a2a'; ctx.beginPath(); ctx.ellipse(cx, top + th * 0.3, tw * 0.26, th * 0.26, 0, 0, 7); ctx.fill();
    for (let q = 0; q < 8; q++) { ctx.fillStyle = q % 2 ? '#fff1e0' : '#e0283a'; const a0 = Math.PI * (0.05 + q * 0.1125); ctx.beginPath(); ctx.moveTo(cx + Math.cos(a0) * tw * 0.26, top + th * 0.3 + Math.sin(a0) * th * 0.26); ctx.lineTo(cx + Math.cos(a0 + 0.35) * tw * 0.26, top + th * 0.3 + Math.sin(a0 + 0.35) * th * 0.26); ctx.lineTo(cx + Math.cos(a0 + 0.17) * tw * 0.26, top + th * 0.62 + Math.sin(a0 + 0.17) * th * 0.26); ctx.fill(); }
    ctx.fillStyle = '#3a2418'; ctx.beginPath(); ctx.moveTo(cx - tw * 0.3, top + th * 0.05); ctx.lineTo(cx, top - th * 0.45); ctx.lineTo(cx + tw * 0.3, top + th * 0.05); ctx.closePath(); ctx.fill();
    glowDot(cx, top - th * 0.1, Math.max(2.5, tw * 0.05), '#ffd35a', 12);
    for (const [ex, ey] of [[-0.5, 0], [0.5, 0], [0, -0.5], [0, 0.5]]) for (let q = 1; q <= 3; q++) { const u = q / 4; glowDot(cx + ex * tw * u, top + th * 0.3 + (cy + ey * th - top - th * 0.3) * u * 0.55 + Math.sin(u * Math.PI) * th * 0.25, Math.max(1.5, tw * 0.025), q % 2 ? '#ff3b2f' : '#fff1e0', 6); }
    hits.push({ x, y, l: cx - tw * 0.3, r: cx + tw * 0.3, t: top - th * 0.5, b: cy });
    return;
  }
  if (c.t === 'yatai') {
    const im = IMG['stall_' + (c.dish || 'ramen')], cx = sx(x, y), cy = sy(x, y) + th * 0.78;
    const glow = ctx.createRadialGradient(cx, cy - th * 0.2, 2, cx, cy - th * 0.2, tw * 0.7);
    glow.addColorStop(0, f.boost > 1 ? 'rgba(255,63,164,0.45)' : 'rgba(255,150,60,0.3)'); glow.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.ellipse(cx, cy - th * 0.2, tw * 0.7, th * 0.7, 0, 0, 7); ctx.fill();
    if (ok(im)) { const w = tw * 0.95, h = w * im.naturalHeight / im.naturalWidth; ctx.drawImage(im, cx - w / 2, cy - h, w, h); hits.push({ x, y, l: cx - w * 0.4, r: cx + w * 0.4, t: cy - h, b: cy - th * 0.3 }); }
    else box(x, y, th * 0.6, 0.22, '#5a2a1a', '#3a1a10', '#2a120a', null);
    for (let q = 0; q < 3; q++) { const u = (t * 0.4 + q / 3 + x * 0.1) % 1; ctx.fillStyle = 'rgba(230,230,255,' + 0.22 * (1 - u) + ')'; ctx.beginPath(); ctx.arc(cx + Math.sin(u * 5 + q) * tw * 0.08, cy - tw * 0.55 - u * th * 1.4, 2 + u * tw * 0.1, 0, 7); ctx.fill(); }
    if (!f.road) warn(cx, cy - tw * 0.95, 'ROAD', x, y);
    else if (c.famous === S.nt.n + 1) badge(cx, cy - tw * 0.95, '★ FAMOUS x2', '#ffd35a');
    else if (c.rushN !== S.nt.n + 1) {
      badge(cx, cy - tw * 0.95, tw >= 70 || tool === 'look' ? 'RUSH! tap' : 'RUSH!', '#2ff3ff', Math.sin(t * 5) > 0);
    }
    return;
  }
}
// map overlays: what reaches each square
const MAPS = ['', 'power', 'food', 'noise', 'safety', 'mood'];
const MAP_NAME = { power: 'Power', food: 'Food', noise: 'Noise', safety: 'Safety', mood: 'Mood' };
const MAP_HELP = { power: 'Power map: blue squares get power.', food: 'Food map: orange squares are fed by an alley, green by a konbini.', noise: 'Noise map: the redder, the louder. Homes there get unhappy.', safety: 'Safety map: red is trouble, blue is safe (koban, konbini).', mood: 'Mood map: green happy, yellow okay, red moving out.' };
let mapMode = 0;
function mapCol(i) {
  const m = MAPS[mapMode];
  if (m === 'power') return (cov.power && cov.power[i]) || (cov.substation && cov.substation[i]) ? 'rgba(47,243,255,0.3)' : '';
  if (m === 'food') return cov.yatai && cov.yatai[i] ? 'rgba(255,160,60,0.32)' : cov.konbini && cov.konbini[i] ? 'rgba(120,255,180,0.25)' : '';
  if (m === 'noise') return noiseF[i] > 0 ? 'rgba(255,75,110,' + Math.min(0.65, 0.16 * noiseF[i]) + ')' : '';
  if (m === 'safety') return crimeF[i] > 0 ? 'rgba(255,75,110,' + Math.min(0.6, 0.2 * crimeF[i]) + ')' : crimeF[i] < 0 ? 'rgba(90,150,255,' + Math.min(0.5, 0.15 * -crimeF[i]) + ')' : '';
  if (m === 'mood') return 'rgba(0,0,0,0.25)';
  return '';
}
function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; }
let badgeNear = null;
let later = []; // drawn after all buildings
function warn(...a) { later.push(() => warnNow(...a)); }
function badge(...a) { later.push(() => badgeNow(...a)); }
function warnNow(x, y, txt, tx, ty) {
  if (photo) return;
  const full = tw >= 70 || tool === 'look' || (badgeNear && Math.abs(badgeNear.x - tx) + Math.abs(badgeNear.y - ty) <= 2);
  if (full) { if (badgeNear && Math.abs(badgeNear.x - tx) + Math.abs(badgeNear.y - ty) <= 1) { diamond(tx, ty); ctx.strokeStyle = 'rgba(255,75,110,0.8)'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(sx(tx, ty), sy(tx, ty) + th / 2); ctx.stroke(); } return badgeNow(x, y, txt, '#ff4b6e'); } // near the pointer: show which square it belongs to
  ctx.fillStyle = '#ff4b6e'; ctx.beginPath(); ctx.arc(x, y - 8, 5.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '900 9px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt === 'ROAD' ? 'R' : txt === 'POWER' ? '⚡' : txt === 'FOOD' ? 'F' : '!', x, y - 7.5);
}
function wishBubble(x, y, bx, by, t) {
  const w = S.wishes.find(w => w.x === x && w.y === y); if (!w) return;
  later.push(() => {
    const r = Math.max(10, tw * 0.15) * (1 + 0.06 * Math.sin(t * 4)), cy = by - r - 2;
    ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.shadowColor = '#ff8ad0'; ctx.shadowBlur = 10; ctx.beginPath(); ctx.arc(bx, cy, r, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.moveTo(bx - r * 0.5, cy + r * 0.7); ctx.lineTo(bx - r * 0.9, cy + r * 1.4); ctx.lineTo(bx - r * 0.05, cy + r * 0.9); ctx.fill();
    const im = w.k === 'dish' && IMG['icon_' + w.dish];
    if (im && ok(im)) ctx.drawImage(im, bx - r * 0.8, cy - r * 0.8, r * 1.6, r * 1.6);
    else { ctx.fillStyle = { park: '#e0508a', neon: '#c0206a', sento: '#2a7ab0', shrine: '#c02a2a' }[w.k] || '#333'; ctx.font = '900 ' + Math.round(r * 1.1) + 'px ' + JP; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText({ park: '桜', neon: '光', sento: '♨', shrine: '社' }[w.k] || '?', bx, cy + 1); }
    if (w.t < 30) { ctx.strokeStyle = 'rgba(255,75,110,0.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(bx, cy, r + 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * w.t / 30); ctx.stroke(); } // running out
  });
}
function badgeNow(x, y, txt, col, pulse) {
  ctx.font = '800 12px system-ui, sans-serif';
  const w = ctx.measureText(txt).width + 12;
  ctx.fillStyle = 'rgba(10,6,20,0.88)'; ctx.strokeStyle = col; ctx.lineWidth = pulse ? 2 : 1;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - 18, w, 17, 8); ctx.fill(); ctx.stroke();
  ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x, y - 9.5);
}

// ---------- Small street details ----------
const faceP = (b, side, u, v) => { // a point on a wall: u along the wall (0 = outer corner, 1 = front corner), v up from the ground (0..1)
  const a = side ? b.R : b.L; return [a[0] + (b.Bm[0] - a[0]) * u, a[1] + (b.Bm[1] - a[1]) * u + b.h * (1 - v)];
};
function wallQuad(b, side, u0, u1, v0, v1, col) {
  const p = [faceP(b, side, u0, v0), faceP(b, side, u1, v0), faceP(b, side, u1, v1), faceP(b, side, u0, v1)];
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); for (let k = 1; k < 4; k++) ctx.lineTo(p[k][0], p[k][1]); ctx.closePath(); ctx.fill();
  return p;
}
function storefront(b, sd, t, side) { // the lit ground floor shop of a walk-up or neon block
  const fl = Math.min(0.32, th * 0.5 / b.h), kind = sd % 4;
  if (kind === 3) { wallQuad(b, side, 0.15, 0.85, 0.02, fl, '#2c2838'); ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 0.8; for (let q = 1; q < 4; q++) { const a = faceP(b, side, 0.15, fl * q / 4), c = faceP(b, side, 0.85, fl * q / 4); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.stroke(); } return; } // shutter down
  const col = ['rgba(255,214,140,0.85)', 'rgba(255,140,200,0.8)', 'rgba(160,240,255,0.8)'][kind];
  wallQuad(b, side, 0.15, 0.85, 0.02, fl, col);
  const nc = ['#2b3f8f', '#8f1f3a', '#1f5f4f'][sd % 3]; // noren curtain
  for (let q = 0; q < 3; q++) wallQuad(b, side, 0.2 + q * 0.21, 0.38 + q * 0.21, fl * 0.5, fl * 0.98, nc);
  const g = faceP(b, side, 0.5, 0); ctx.fillStyle = col.replace(/[\d.]+\)$/, '0.12)'); ctx.beginPath(); ctx.ellipse(g[0], g[1] + th * 0.12, tw * 0.22, th * 0.14, 0, 0, 7); ctx.fill(); // light spill on the pavement
}
function wallBits(b, sd, lv) {
  if (b.h < th * 1.1) return;
  for (let q = 0; q < (lv === 2 ? 3 : 1); q++) { if ((sd + q) % 3 === 0) continue; wallQuad(b, 1, 0.25 + (q % 2) * 0.35, 0.4 + (q % 2) * 0.35, 0.45 + q * 0.17, 0.53 + q * 0.17, '#8a86a0'); } // AC units
  if (lv === 2) { ctx.strokeStyle = 'rgba(200,190,230,0.25)'; ctx.lineWidth = 1; for (let q = 1; q <= 3; q++) { const a = faceP(b, 1, 0.1, 0.25 * q + 0.05), c = faceP(b, 1, 0.9, 0.25 * q + 0.05); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.stroke(); } } // balconies
}
function wires(x, y, b) { // sagging cables to the next building down the row
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const n = at(x + dx, y + dy); if (!n || !['house', 'arcade', 'sento'].includes(n.t)) continue;
    const p0 = dx ? b.R : b.L, cx2 = sx(x + dx, y + dy), cy2 = sy(x + dx, y + dy) + th / 2;
    const p1 = [cx2 + (dx ? -tw * 0.35 : tw * 0.35), cy2 - th * 0.9];
    ctx.strokeStyle = 'rgba(20,14,32,0.85)'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(p0[0], p0[1] + 2); ctx.quadraticCurveTo((p0[0] + p1[0]) / 2, Math.max(p0[1], p1[1]) + th * 0.25, p1[0], p1[1]); ctx.stroke();
  }
}
function lightPool(cx, cy, r, col) {
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cx, cy, r, r / 2, 0, 0, 7); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
}
function roadProps(x, y, t, cx, cy) {
  const sd = (x * 5 + y * 3) % 7;
  if (sd === 0) { // street lamp
    const lx = cx - tw * 0.3, ly = cy - th * 0.05;
    lightPool(lx + tw * 0.1, ly + th * 0.05, tw * 0.45, 'rgba(255,200,140,0.22)');
    ctx.strokeStyle = '#2a2440'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx, ly - th * 1.3); ctx.lineTo(lx + tw * 0.08, ly - th * 1.3); ctx.stroke();
    glowDot(lx + tw * 0.08, ly - th * 1.25, 2, '#ffe0b0', 10);
  } else if (sd === 4) { // vending machine
    const vx = cx + tw * 0.28, vy = cy - th * 0.08, w = Math.max(4, tw * 0.09), h = th * 0.55, col = (x + y) % 2 ? '#bfe9ff' : '#ff9ec8';
    ctx.fillStyle = '#e8eef8'; ctx.fillRect(vx - w / 2, vy - h, w, h);
    ctx.fillStyle = col; ctx.fillRect(vx - w / 2 + 1, vy - h + 1, w - 2, h * 0.55);
    lightPool(vx, vy, tw * 0.25, col === '#bfe9ff' ? 'rgba(150,220,255,0.25)' : 'rgba(255,150,200,0.25)');
  }
}
function lotDetails(x, y, t) { // empty land is not a blank tile: weeds, puddles, crates, a bike
  const k = (x * 31 + y * 17) % 13, cx = sx(x, y), cy = sy(x, y) + th / 2;
  if (k === 0) { ctx.fillStyle = 'rgba(80,120,255,' + (0.1 + 0.05 * Math.sin(t + x)) + ')'; ctx.beginPath(); ctx.ellipse(cx, cy, tw * 0.18, th * 0.1, 0, 0, 7); ctx.fill(); }
  else if (k === 3) { ctx.fillStyle = '#4a3a2a'; ctx.fillRect(cx - tw * 0.08, cy - th * 0.22, tw * 0.14, th * 0.22); ctx.fillStyle = '#5a4834'; ctx.fillRect(cx - tw * 0.02, cy - th * 0.34, tw * 0.1, th * 0.14); }
  else if (k === 6 || k === 9) { ctx.strokeStyle = 'rgba(90,150,110,0.5)'; ctx.lineWidth = 1; ctx.beginPath(); for (let q = 0; q < 4; q++) { const wx = cx + (q - 1.5) * tw * 0.06; ctx.moveTo(wx, cy); ctx.lineTo(wx + (q % 2 ? 2 : -2), cy - th * 0.18); } ctx.stroke(); }
  else if (k === 11) { ctx.strokeStyle = 'rgba(160,170,200,0.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx - tw * 0.07, cy - th * 0.08, th * 0.08, 0, 7); ctx.arc(cx + tw * 0.07, cy - th * 0.08, th * 0.08, 0, 7); ctx.moveTo(cx - tw * 0.07, cy - th * 0.08); ctx.lineTo(cx, cy - th * 0.22); ctx.lineTo(cx + tw * 0.07, cy - th * 0.08); ctx.stroke(); }
}
function canalBoats(t) { // lantern boats drift along the canal around the open land
  if (S.land >= N) return;
  const o = (N - S.land) / 2;
  for (let q = 0; q < 4; q++) {
    const u = ((t * 0.02 + q / 4) % 1) * (S.land + 2) - 1, side = q % 2;
    const bx = side ? o - 1 : o + u, by = side ? o + u : o - 1;
    if (bx < 0 || by < 0) continue;
    const cx = sx(bx + 0.5, by + 0.5), cy = sy(bx + 0.5, by + 0.5);
    ctx.fillStyle = '#2a1e18'; ctx.beginPath(); ctx.ellipse(cx, cy, tw * 0.2, th * 0.1, side ? 0.45 : -0.45, 0, 7); ctx.fill();
    glowDot(cx, cy - th * 0.25, 2.2, '#ff7a3c', 10);
    lightPool(cx, cy + th * 0.1, tw * 0.3, 'rgba(255,120,60,0.18)');
  }
}

// ---------- People walking the streets ----------
let walkers = [];
function roadTiles() { return tiles.filter(o => o.c.t === 'road'); }
function stepWalkers(dt) {
  const roads = roadTiles();
  const want = Math.min(70, Math.floor(totalPop() / 6) + (lastTrain() ? 12 : 0));
  walkers = walkers.filter(w => { const c = at(Math.round(w.tx), Math.round(w.ty)); return c && c.t === 'road'; });
  while (walkers.length < want && roads.length) {
    const r = roads[Math.floor(Math.random() * roads.length)];
    walkers.push({ x: r.x, y: r.y, tx: r.x, ty: r.y, spr: WALKERS[Math.floor(Math.random() * WALKERS.length)], sp: 0.7 + Math.random() * 0.6, o: Math.random() });
  }
  if (S.ev && S.ev.k === 'vip' && !walkers.some(w => w.vip) && roads.length) { const r = roads[Math.floor(Math.random() * roads.length)]; walkers.unshift({ x: r.x, y: r.y, tx: r.x, ty: r.y, spr: 'w_musician', sp: 0.45, o: 0.5, vip: true }); }
  if (!(S.ev && S.ev.k === 'vip')) walkers = walkers.filter(w => !w.vip);
  const miko = !!(S.fest && S.fest.done);
  if (miko && !walkers.some(w => w.miko) && roads.length) { const r = roads[Math.floor(Math.random() * roads.length)]; walkers.unshift({ x: r.x, y: r.y, tx: r.x, ty: r.y, spr: 'cust_a', sp: 0.35, o: 0.5, miko: true }); }
  if (!miko) walkers = walkers.filter(w => !w.miko);
  if (walkers.length > want + 4) walkers.length = Math.max(want, walkers.filter(w => w.vip || w.miko).length);
  for (const w of walkers) {
    const dx = w.tx - w.x, dy = w.ty - w.y, d = Math.hypot(dx, dy);
    if (d < 0.02) {
      const opts = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [w.tx + a, w.ty + b]).filter(([a, b]) => (at(a, b) || {}).t === 'road');
      if (opts.length) { const o = opts[Math.floor(Math.random() * opts.length)]; w.tx = o[0]; w.ty = o[1]; w.flip = o[0] - w.x + (o[1] - w.y) * -1 < 0; }
    } else { const s = Math.min(d, dt * w.sp); w.x += dx / d * s; w.y += dy / d * s; }
  }
}
function drawWalker(w) {
  if (w.miko) { // the festival mikoshi: a golden portable shrine on poles, bobbing down the street
    const cx = sx(w.x, w.y), cy = sy(w.x, w.y) + th * 0.5 + Math.sin(performance.now() / 160) * 2, s = tw * 0.22;
    lightPool(cx, cy + th * 0.2, tw * 0.6, 'rgba(255,200,80,0.3)');
    ctx.strokeStyle = '#5a3a24'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx - s * 1.8, cy - s * 0.4); ctx.lineTo(cx + s * 1.8, cy - s * 0.4); ctx.stroke();
    ctx.fillStyle = '#c8902a'; ctx.fillRect(cx - s * 0.6, cy - s * 1.3, s * 1.2, s * 0.9);
    ctx.fillStyle = '#ffd35a'; ctx.shadowColor = '#ffd35a'; ctx.shadowBlur = 12; ctx.beginPath(); ctx.moveTo(cx - s, cy - s * 1.3); ctx.lineTo(cx, cy - s * 2); ctx.lineTo(cx + s, cy - s * 1.3); ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;
    glowDot(cx, cy - s * 2.15, 2.5, '#fff1e0', 10);
    return;
  }
  const im = IMG[w.spr]; if (!ok(im)) return;
  const cx = sx(w.x, w.y) + (w.o - 0.5) * tw * 0.3, cy = sy(w.x, w.y) + th * 0.55 + (w.o - 0.5) * th * 0.3, h = th * 1.25, wd = h * im.naturalWidth / im.naturalHeight;
  if (w.vip) { w.sx = cx; w.sy = cy; const p = 0.6 + 0.4 * Math.sin(performance.now() / 180); lightPool(cx, cy, tw * 0.45, 'rgba(255,211,90,' + 0.45 * p + ')'); later.push(() => { ctx.fillStyle = '#ffd35a'; ctx.shadowColor = '#ffd35a'; ctx.shadowBlur = 10; ctx.font = '900 ' + Math.max(12, Math.round(tw * 0.18)) + 'px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('★', cx, cy - h - 8 - 3 * p); ctx.shadowBlur = 0; }); }
  ctx.save(); ctx.globalAlpha = 0.95; ctx.translate(cx, cy); if (w.flip) ctx.scale(-1, 1); ctx.drawImage(im, -wd / 2, -h, wd, h); ctx.restore();
}

// ---------- Yatai rush: the old street game, now a 20-second minigame inside each alley ----------
// The street around the alley shapes the rush: the stalls are the dishes of nearby alleys, bigger homes nearby bring a richer crowd,
// and at the last train an alley by the station gets a faster, bigger rush.
const RUSH = { on: false, alley: null, stalls: [], want: null, left: 0, wait: 0, waitMax: 0, served: 0, combo: 0, lock: 0, crowd: 1, fast: 1 };
function openRush(x, y) {
  const c = at(x, y), f = info[y * N + x];
  if (!f.road) { tip('This alley needs a road first.'); return; }
  if (c.rushN === S.nt.n + 1) { tip('This alley already had its rush tonight. Come back after dawn.'); return; }
  const near = tiles.filter(o => o.c.t === 'yatai' && o.c.dish !== c.dish && dist(o, { x, y }) <= 3).sort((a, b) => dist(a, { x, y }) - dist(b, { x, y })).map(o => o.c.dish);
  const others = [...new Set(near)].slice(0, 2);
  for (const d of DISHES.slice().sort(() => Math.random() - 0.5)) if (others.length < 2 && d !== c.dish && !others.includes(d)) others.push(d);
  const floors = tiles.filter(o => o.c.t === 'house' && dist(o, { x, y }) <= FOOD_R).reduce((s, o) => s + o.c.lv - 1, 0);
  RUSH.crowd = Math.min(2.5, 1 + 0.25 * floors) * (f.train ? 2 : 1); RUSH.fast = f.train ? 0.75 : 1;
  RUSH.alley = { x, y }; RUSH.stalls = [c.dish, ...others].sort(() => Math.random() - 0.5);
  RUSH.served = 0; RUSH.combo = 0; RUSH.on = false;
  $('rushTitle').textContent = DISH_NAME[c.dish] + ' Alley Rush';
  $('rushScore').textContent = '0 served';
  const why = [floors ? 'neon blocks nearby: richer crowd' : '', f.train ? 'last-train crowd: faster, tips x2' : ''].filter(Boolean).join(' · ');
  $('rushHelp').innerHTML = 'Twenty seconds of hungry customers. Tap the stall with the dish they want (or press <b>1 2 3</b>). Serve 10 or more and the alley is <b>famous x2</b> until dawn.' + (why ? '<br><b>' + why + ' (tips x' + RUSH.crowd.toFixed(2) + ')</b>' : '');
  $('rushStalls').innerHTML = RUSH.stalls.map((d, k) => '<button data-k="' + k + '" aria-label="' + (k + 1) + ': ' + DISH_NAME[d] + '" disabled><img src="assets/stall_' + d + '.webp" alt=""><div>' + (k + 1) + ' · ' + DISH_NAME[d] + '</div></button>').join('');
  $('rushDish').src = 'assets/icon_' + c.dish + '.webp'; $('rushWant').textContent = DISH_NAME[c.dish]; $('rushWait').style.width = '100%'; $('rushTime').style.width = '100%';
  $('rushGo').textContent = 'Start the rush'; $('rushGo').classList.remove('hidden'); $('rushNo').classList.remove('hidden');
  $('rush').classList.remove('hidden'); setInert(true); $('rushGo').focus();
}
// ---------- The Notebook panel ----------
let moveArm = false;
function openBook() { moveArm = false; renderBook(); $('book').classList.remove('hidden'); setInert(true); $('bookClose').focus(); }
function closeBook() { $('book').classList.add('hidden'); setInert(false); hud(true); }
function renderBook() {
  const st = stars();
  $('bookHead').innerHTML = '<b>' + districtName() + '</b> · district ' + M.district + '<br>★ ' + st + ' / ' + maxStars + ' (income +' + st + '%) · <span class="lan">🏮 ' + M.lanterns + ' Legend Lanterns</span>';
  $('bookNotes').innerHTML = NOTES.map(n => '<li class="' + (M.got[n[0]] ? 'got' : '') + '"><span class="st">' + '★'.repeat(n[4]) + '</span><b>' + n[1] + '</b><small>' + n[2] + '</small></li>').join('');
  $('bookPerks').innerHTML = PERKS.map(([k, name, what, max, price]) => { const l = perk(k), c = price(l), full = l >= max; return '<li><b>' + name + ' <span class="lv">' + l + '/' + max + '</span></b><small>' + what + '</small><button data-p="' + k + '"' + (full || M.lanterns < c ? ' disabled' : '') + '>' + (full ? 'Max' : 'Buy 🏮' + c) + '</button></li>'; }).join('');
  const mv = $('bookMove');
  mv.disabled = !canMove();
  mv.textContent = !canMove() ? 'Move to a new district (needs 450 residents, now ' + totalPop() + ')' : moveArm ? 'Tap again to move: this district stays behind, you get 🏮' + lanternsFor() : 'Move to a new district: earn 🏮' + lanternsFor() + ' Legend Lanterns';
}
$('btnBook').addEventListener('click', openBook);
$('bookClose').addEventListener('click', closeBook);
$('bookPerks').addEventListener('click', e => {
  const b = e.target.closest('button[data-p]'); if (!b || b.disabled) return;
  const p = PERKS.find(p => p[0] === b.dataset.p), l = perk(p[0]), c = p[4](l);
  if (l >= p[3] || M.lanterns < c) return;
  M.lanterns -= c; M.perks[p[0]] = l + 1; saveMeta(); solve(); sfx('goal'); renderBook();
});
$('bookMove').addEventListener('click', () => { if (!canMove()) return; if (!moveArm) { moveArm = true; renderBook(); return; } closeBook(); moveDistrict(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('book').classList.contains('hidden')) closeBook(); });
function setInert(on) { for (const id of ['tools', 'hud', 'city']) { const el = $(id); if (on) el.setAttribute('inert', ''); else el.removeAttribute('inert'); } }
function closeRush() { if (RUSH.on) return; $('rush').classList.add('hidden'); setInert(false); hud(true); }
function startRush() {
  RUSH.on = true; RUSH.left = 20; RUSH.lock = 0; $('rushGo').classList.add('hidden'); $('rushNo').classList.add('hidden');
  document.querySelectorAll('#rushStalls button').forEach(b => { b.disabled = false; });
  nextOrder(); document.querySelector('#rushStalls button').focus();
}
function nextOrder() {
  RUSH.want = RUSH.stalls[Math.floor(Math.random() * 3)];
  RUSH.waitMax = Math.max(1.1, 2.4 - RUSH.served * 0.08) * RUSH.fast; RUSH.wait = RUSH.waitMax;
  $('rushDish').src = 'assets/icon_' + RUSH.want + '.webp'; $('rushWant').textContent = DISH_NAME[RUSH.want];
  $('rushCust').src = 'assets/' + (Math.random() < 0.5 ? 'cust_a' : 'cust_b') + '.webp';
}
function serve(k) {
  if (!RUSH.on || RUSH.lock > 0) return;
  const o = $('rushDish').closest('.rorder');
  o.classList.remove('ok', 'bad'); void o.offsetWidth;
  if (RUSH.stalls[k] === RUSH.want) { RUSH.served++; RUSH.combo++; o.classList.add('ok'); sfx('ok'); }
  else { RUSH.combo = 0; o.classList.add('bad'); RUSH.left = Math.max(0, RUSH.left - 1.5); RUSH.lock = 0.45; sfx('bad'); } // a wrong dish costs time and a short pause, so mashing doesn't pay
  $('rushScore').textContent = RUSH.served + ' served' + (RUSH.combo >= 3 ? ' · combo ' + RUSH.combo : '');
  nextOrder();
}
function stepRush(dt) {
  if (!RUSH.on) return;
  RUSH.left -= dt; RUSH.wait -= dt; RUSH.lock -= dt;
  if (RUSH.wait <= 0) { RUSH.combo = 0; nextOrder(); }
  $('rushTime').style.width = Math.max(0, RUSH.left / 20 * 100) + '%';
  $('rushWait').style.width = Math.max(0, RUSH.wait / RUSH.waitMax * 100) + '%';
  $('rushStalls').classList.toggle('lock', RUSH.lock > 0);
  if (RUSH.left <= 0) endRush();
}
function endRush() {
  RUSH.on = false; $('rushStalls').classList.remove('lock');
  const c = at(RUSH.alley.x, RUSH.alley.y), n = RUSH.served, famous = n >= 10;
  c.rushN = S.nt.n + 1; if (famous) c.famous = S.nt.n + 1;
  const pay = Math.round(Math.max(30, Math.max(1, rate) * Math.min(n, 20) * RUSH.crowd) * (S.ev && S.ev.k === 'rain' ? 2 : 1)); // at most about the 20 seconds you spent, times the crowd (double in a downpour)
  S.money += pay; S.rushes++; S.nt.rush++; S.best = Math.max(S.best, n); bump('rushes'); best('rushBest', n); save(); sfx(famous ? 'goal' : 'build');
  document.querySelectorAll('#rushStalls button').forEach(b => { b.disabled = true; });
  $('rushHelp').innerHTML = 'Served <b>' + n + '</b> (best ' + S.best + ') · tips <b>+' + yen(pay) + '</b>' + (famous ? ' · the alley is <b>famous x2</b> until dawn!' : ' · serve 10 to make it famous.');
  $('rushGo').textContent = 'Back to the district'; $('rushGo').classList.remove('hidden'); $('rushGo').focus();
}
$('rushGo').addEventListener('click', () => { if (!RUSH.on && $('rushGo').textContent.startsWith('Start')) startRush(); else closeRush(); });
$('rushNo').addEventListener('click', closeRush);
$('rushStalls').addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.disabled) serve(+b.dataset.k); });
addEventListener('keydown', e => {
  if ($('rush').classList.contains('hidden')) return;
  if (e.key === 'Escape') { closeRush(); return; }
  if (e.repeat) return;
  if (RUSH.on && ['1', '2', '3'].includes(e.key)) { e.preventDefault(); serve(+e.key - 1); }
});

// ---------- Sound: tiny synth blips, no files ----------
let AC = null, muted = localStorage.getItem('neoncity_mute') === '1';
function sfx(k) {
  if (muted) return;
  try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
  if (AC.state === 'suspended') AC.resume();
  const notes = { build: [[523, 0.08]], road: [[392, 0.04]], remove: [[220, 0.1]], grow: [[659, 0.1], [880, 0.14]], goal: [[523, 0.1], [659, 0.1], [784, 0.18]],
    dawn: [[392, 0.2], [523, 0.2], [659, 0.35]], ok: [[880, 0.06]], bad: [[150, 0.14]], train: [[740, 0.15], [587, 0.25]], pop: [[180 + Math.random() * 120, 0.12]] }[k] || [];
  let t = AC.currentTime;
  for (const [f, d] of notes) {
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = k === 'bad' ? 'sawtooth' : 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.08, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(AC.destination); o.start(t); o.stop(t + d + 0.02); t += d * 0.8;
  }
}

// ---------- HUD ----------
let newBtn = null;
function hud(force) {
  $('money').textContent = yen(S.money);
  $('rate').textContent = (rate < 0 ? '-' : '+') + yen(Math.abs(rate)) + ' / sec';
  $('rate').style.color = rate < 0 ? '#ff4b6e' : '';
  const p = totalPop(); $('pop').textContent = p; $('rank').textContent = 'residents · ' + rankOf(p);
  $('clock').textContent = clockStr();
  $('clockSub').textContent = speed === 0 ? 'PAUSED' : lastTrain() ? 'LAST TRAIN' : S.fest ? (S.fest.done ? 'FEST ★ done!' : 'FEST ' + yen(S.nt.e) + '/' + yen(S.fest.target)) : 'night ' + (S.nt.n + 1) + ' · fest ' + (festIn() === 1 ? 'next' : 'in ' + festIn());
  $('clockBox').classList.toggle('lt', lastTrain()); $('clockBox').classList.toggle('fest', !!S.fest && !lastTrain());
  const ev = S.ev; $('ev').classList.toggle('hidden', !ev);
  if (ev) { $('ev').className = 'ev ' + ev.k; $('ev').textContent = { blackout: '⚡ Blackout! tap the dark plant', vip: '★ Celebrity in town! find the gold glow', rain: '☂ Downpour: alleys x1.5, rush tips x2' }[ev.k] + ' · ' + Math.ceil(ev.t) + 's'; }
  const g = GOALS[S.goal];
  if (g) { const [a, b] = goalProg(g); $('goalText').textContent = g.t + ' (+' + yen(goalReward(g)) + ')'; $('goalBar').style.width = Math.min(100, a / b * 100) + '%'; }
  else { $('goalText').textContent = 'All goals done. Keep building!'; $('goalBar').style.width = '100%'; }
  document.querySelectorAll('#tools button').forEach(b => {
    const t = b.dataset.t, bb = B[t];
    b.classList.toggle('hidden', t === 'yagura' ? S.yagura < 1 : t !== 'bull' && !S.unlocked[t]);
    b.classList.toggle('on', t === tool);
    if (t === 'yagura') b.querySelector('small').textContent = 'free x' + S.yagura;
    else if (bb) { const c = costOf(t); b.querySelector('small').textContent = yen(c); b.classList.toggle('poor', S.money < c); }
    if (force && t === newBtn) { b.classList.add('new'); setTimeout(() => b.classList.remove('new'), 3500); }
  });
  $('btnMute').textContent = muted ? 'Sound off' : 'Sound on';
  $('btnSpeed').textContent = ['⏸ Paused', '▶ x1', '▶▶ x2', '▶▶▶ x3'][speed];
  $('btnMap').textContent = mapMode ? 'Map: ' + MAP_NAME[MAPS[mapMode]] : 'Map';
  $('btnUndo').classList.toggle('hidden', !undoQ || undoQ.t <= 0);
  $('btnBook').textContent = '📖 ' + stars() + '★' + (canMove() ? ' · Move!' : '');
  if (canMove() && !S.tips.move) { S.tips.move = 1; tip('Your district is famous! Open the Notebook to move to a new district and earn Legend Lanterns (perks that last forever).', 9); }
  if (force) { newBtn = null; layout(); }
}

// ---------- Input ----------
const HELP = {
  look: 'Look: tap a building to see what it needs. Drag to move around, pinch or use + and - to zoom.',
  road: 'Roads: drag to draw. Everything else must touch a road.',
  house: 'Housing fills up with a road, power and food nearby.',
  power: 'Power feeds 6 units within 3 squares (a walk-up uses 1). Each unit in use costs ¥' + UNIT_UPKEEP + ' / sec.',
  yatai: 'A yatai alley feeds 40 residents within 2 squares. Different dishes close together share customers (hashigo bonus); the same dish splits them.',
  neon: 'A lit neon sign lets full housing within 2 squares grow into a neon block (20 residents).',
  station: 'The station turns neon blocks within 3 squares into towers, and at the last train nearby alleys earn x3.',
  park: 'A sakura park makes the homes next to it nicer: more rent, and wooden machiya where parks cluster.',
  sento: 'A sento (public bath) lets homes within 2 squares fit 25% more people.',
  arcade: 'An arcade earns from residents within 3 squares and makes yatai alleys within 2 busier (+20%). Uses 2 power.',
  shrine: 'A shrine makes homes within 2 squares very pleasant: rent +50% and machiya style.',
  office: 'An office tower earns from up to 250 residents within 3 squares. Uses 3 power.',
  bull: 'Remove gives half the price back. Drag to remove several.',
  yagura: 'Festival Yagura (free, won at a festival): homes within 2 are very pleasant and alleys within 2 earn +25%.',
  konbini: 'A konbini feeds up to 16 residents next to it that no alley reaches. Uses 1 power.',
  catcafe: 'A cat café makes homes within 2 nicer (rent up) and earns a little from neighbours.',
  substation: 'A substation feeds 16 units of power within 4 squares.',
  karaoke: 'A karaoke tower earns from residents within 3 squares, double after the last train. Uses 2 power.',
  holo: 'A holo billboard is a big neon sign: housing within 3 squares can grow. Uses 2 power.',
  capsule: 'A capsule hotel earns a little, and a lot within 3 of a station after the last train. Uses 2 power.',
  pagoda: 'A pagoda makes homes within 3 very pleasant and alleys within 3 earn +20%.',
  koban: 'A koban (police box) keeps streets within 3 safe, so homes near alleys and arcades stay happy.',
};
const REACH = { house: 1, power: 1, yatai: 1, neon: 1, station: 1, park: 1, sento: 1, arcade: 1, shrine: 1, office: 1, konbini: 1, catcafe: 1, substation: 1, karaoke: 1, holo: 1, capsule: 1, pagoda: 1, koban: 1 };
document.querySelectorAll('#tools button').forEach(b => b.addEventListener('click', () => {
  tool = b.dataset.t; pending = null;
  if (!S.tips[tool]) { S.tips[tool] = 1; tip(HELP[tool] + (NOISE[tool] || (CRIME[tool] && CRIME[tool][1] > 0) ? ' It is loud: homes close by get unhappy (red outline).' : ''), 8); }
  hud();
}));
// speed, map, undo and photo mode
let speed = 1, photo = false;
$('btnSpeed').addEventListener('click', () => { speed = (speed + 1) % 4; hud(); });
$('btnMap').addEventListener('click', () => { mapMode = (mapMode + 1) % MAPS.length; if (mapMode) tip(MAP_HELP[MAPS[mapMode]], 5); hud(); });
$('btnUndo').addEventListener('click', undo);
function setPhoto(on) { photo = on; document.body.classList.toggle('photo', on); hover = null; pending = null; if (on) { mapMode = 0; $('photoDone').focus(); } else hud(true); }
$('btnPhoto').addEventListener('click', () => setPhoto(true));
$('photoDone').addEventListener('click', () => setPhoto(false));
$('photoSave').addEventListener('click', () => cv.toBlob(b => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'neon-city.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }));
addEventListener('keydown', e => {
  if (!$('rush').classList.contains('hidden') || !$('book').classList.contains('hidden')) return;
  if (e.key === ' ' && e.target === document.body) { e.preventDefault(); speed = speed ? 0 : 1; hud(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  else if (e.key === 'Escape' && photo) setPhoto(false);
});
$('btnMute').addEventListener('click', () => { muted = !muted; localStorage.setItem('neoncity_mute', muted ? '1' : '0'); hud(); });
$('btnZin').addEventListener('click', () => zoomAt(1.25, W / 2, H / 2));
$('btnZout').addEventListener('click', () => zoomAt(0.8, W / 2, H / 2));
const pts = new Map(); let down = null, pinch = 0, panned = false;
const local = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function paintLine(a, b) { // fill every square between two drag points, so fast strokes leave no gaps
  const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  for (let k = 1; k <= n; k++) place(Math.round(a.x + (b.x - a.x) * k / n), Math.round(a.y + (b.y - a.y) * k / n), true);
}
function tapAt(p, e) {
  if (photo) return;
  const c = at(p.x, p.y);
  if (S.ev && S.ev.k === 'blackout' && p.x === S.ev.x && p.y === S.ev.y) { fixBlackout(); return; } // events answer to any tool
  if (c.t === 'yatai' && tool !== 'bull') { openRush(p.x, p.y); return; } // alleys open their rush from any tool
  const w = S.wishes.find(w => w.x === p.x && w.y === p.y); if (w && tool !== 'bull') { tip('Wish: "' + wishText(w) + '" Grant it for a thank-you and 25% more rent.', 7); return; }
  // on touch there is no hover: the first tap previews the reach, the second builds
  if (e.pointerType === 'touch' && REACH[tool] && !c.t && !wet(p.x, p.y) && !(pending && pending.x === p.x && pending.y === p.y)) { pending = p; hover = p; tip('Tap again to build ' + B[tool].name + ' here (' + yen(costAt(tool, p.x, p.y)) + ').', 4); return; }
  pending = null; undoStart(); place(p.x, p.y);
}
let fixAt = null; // where the FIX badge was drawn, so tapping the badge works even when a stall stands in front of the plant
function vipAt(px, py) { const v = walkers.find(w => w.vip); if (!v || !v.sx) return false; return Math.hypot(px - v.sx, py - (v.sy - th * 0.6)) < Math.max(22, tw * 0.4); }
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, local(e));
  if (pts.size === 1 && !photo && S.ev && S.ev.k === 'vip') { const [vx, vy] = local(e); if (vipAt(vx, vy)) { catchVip(); hud(); return; } }
  if (pts.size === 1 && !photo && S.ev && S.ev.k === 'blackout' && fixAt) { const [vx, vy] = local(e); if (Math.abs(vx - fixAt[0]) < 50 && Math.abs(vy - fixAt[1]) < 16) { fixBlackout(); fixAt = null; hud(); return; } }
  if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); painting = false; down = null; return; }
  const [px, py] = local(e), p0 = pick(px, py), p = tool === 'road' || tool === 'bull' ? p0 : pickTap(px, py, p0); hover = p; panned = false;
  down = { x: px, y: py, cx: cam.x, cy: cam.y, p };
  painting = !photo && !!p && (tool === 'road' || tool === 'bull') && !(at(p.x, p.y).t === 'yatai' && tool === 'road');
  if (painting) { lastPaint = p; undoStart(); place(p.x, p.y); hud(); }
});
cv.addEventListener('pointermove', e => {
  if (pts.has(e.pointerId)) pts.set(e.pointerId, local(e));
  if (pts.size === 2 && pinch) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); zoomAt(d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = d; return; }
  const [px, py] = local(e), p0 = pick(px, py), p = tool === 'road' || tool === 'bull' ? p0 : pickTap(px, py, p0);
  if (e.buttons === 0 && e.pointerType === 'mouse') { painting = false; down = null; }
  if (painting) { if (p && lastPaint && (p.x !== lastPaint.x || p.y !== lastPaint.y)) { paintLine(lastPaint, p); lastPaint = p; hud(); } hover = p; return; }
  if (down && Math.hypot(px - down.x, py - down.y) > 8) { panned = true; cam.x = down.cx + px - down.x; cam.y = down.cy + py - down.y; layout(); }
  if (e.pointerType !== 'touch' || !pending) hover = p;
});
function endPtr(e) {
  pts.delete(e.pointerId); if (pts.size < 2) pinch = 0;
  if (down && !painting && !panned && down.p && e.type === 'pointerup') { tapAt(down.p, e); hud(); }
  painting = false; down = null;
}
cv.addEventListener('pointerup', endPtr);
cv.addEventListener('pointercancel', endPtr);
cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hover = null; });
cv.addEventListener('wheel', e => { e.preventDefault(); const [px, py] = local(e); zoomAt(e.deltaY < 0 ? 1.12 : 0.89, px, py); }, { passive: false });
addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

// ---------- Loop ----------
let last = performance.now(), saveT = 0, hudT = 0;
function frame(now) {
  const dt = Math.min(0.25, (now - last) / 1000); last = now;
  if (!$('rush').classList.contains('hidden')) stepRush(dt); // the district waits while you cook
  else for (let k = 0; k < speed; k++) tick(dt);
  if (undoQ && (undoQ.t -= dt) <= 0) { undoQ = null; hud(); }
  if ((hudT += dt) > 0.2) { hudT = 0; hud(); }
  if ((saveT += dt) > 5) { saveT = 0; save(); }
  if (tipT > 0 && (tipT -= dt) <= 0) $('tip').classList.remove('on');
  if (noteQ.length && !$('note').classList.contains('on')) { const n = noteQ.shift(); $('note').innerHTML = '📖 Notebook page: <b>' + n[1] + '</b> ' + '★'.repeat(n[4]) + '<small>' + n[2] + ' · income +' + n[4] + '%</small>'; $('note').classList.add('on'); setTimeout(() => $('note').classList.remove('on'), 3200); }
  draw(now / 1000, dt);
  requestAnimationFrame(frame);
}
resize(); solve(); revealFinds(); hud();
if (!S.tips.start) { S.tips.start = 1; tip('Your first street is open! Add housing next to the road, plant sakura parks, and tap the ramen alley to serve its rush.', 8); }
requestAnimationFrame(frame);
