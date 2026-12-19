/* Neon Yatai — idle food-stall tycoon on a rainy neon street. Vanilla JS + Canvas. Art in assets/ (falls back to drawn shapes). */
// Saves go through the CrazyGames SDK Data Module (same API as localStorage, synced to the player's account).
// Without the SDK (local dev, other hosts) or if init fails/stalls, plain localStorage is used.
function memStore() { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; }
let LOCAL; try { LOCAL = window.localStorage; LOCAL.getItem('x'); } catch (e) { LOCAL = memStore(); } // storage blocked in some iframes
let STORE = LOCAL, SDK = null;
const PRELOAD = ['bg_street', 'cust_a', 'cust_b', 'cust_vip', ...['ramen', 'yakitori', 'oden', 'gyoza', 'takoyaki', 'taiyaki', 'kakigori', 'tea'].flatMap(k => ['stall_' + k, 'icon_' + k])]
  .map(n => { const im = new Image(); im.src = 'assets/' + n + '.webp'; return im; }); // warm the cache while the SDK starts
setTimeout(() => { const ld = document.getElementById('loader'); if (ld) ld.remove(); }, 12000); // never let the loader cover the game for good
(async () => {
  try {
    if (window.CrazyGames && window.CrazyGames.SDK) {
      await Promise.race([window.CrazyGames.SDK.init(), new Promise((_, no) => setTimeout(() => no(new Error('sdk timeout')), 5000))]);
      SDK = window.CrazyGames.SDK;
      if (SDK.environment !== 'disabled' && SDK.data) {
        STORE = SDK.data;
        // one-time migration of a save made before the Data Module existed
        // keep whichever save is newer (a local save can exist if an earlier SDK init timed out)
        try {
          const cloud = STORE.getItem('neonYatai_v1'), old = LOCAL.getItem('neonYatai_v1');
          const ts = r => { try { return JSON.parse(r).lastSave || 0; } catch (e) { return 0; } };
          if (old && (!cloud || ts(old) > ts(cloud))) STORE.setItem('neonYatai_v1', old);
        } catch (e) {}
        try { SDK.game.loadingStart(); } catch (e) {}
      }
    }
  } catch (e) { SDK = null; STORE = LOCAL; }
  startGame();
})();
function startGame() {
'use strict';
// ?trailer&w=1920&h=1080[&rec|&frames] = scripted showcase for the hover video (no save, no UI, no cursor)
const QS = new URLSearchParams(location.search), TRAILER = QS.has('trailer');
const TW = +QS.get('w') || 1920, TH = +QS.get('h') || 1080;
const FRAMES = TRAILER && QS.has('frames'); // render frame-by-frame at a fixed 1/60 s and upload each one
let SIMCLOCK = null, DT_NOW = 1 / 60;

// ---------- Data ----------
const STALLS = [
  { id: 'ramen',    name: 'Ramen Cart',     sub: 'noodle soup',        sign: 'ラーメン', icon: '🍜', color: '#ff3fa4', base: 5,     g: 1.07, time: 1,    rev: 1,     cook: 1e3 },
  { id: 'yakitori', name: 'Yakitori Grill', sub: 'chicken skewers',    sign: '焼き鳥',   icon: '🍗', color: '#ffa02e', base: 100,   g: 1.15, time: 3,    rev: 60,    cook: 20e3 },
  { id: 'oden',     name: 'Oden Pot',       sub: 'warm hot pot',       sign: 'おでん',   icon: '🍢', color: '#2ff3ff', base: 2.5e3, g: 1.14, time: 6,    rev: 900,     cook: 300e3 },
  { id: 'takoyaki', name: 'Takoyaki Stand', sub: 'octopus balls',      sign: 'たこ焼き', icon: '🐙', color: '#a36bff', base: 60e3,  g: 1.13, time: 12,   rev: 18e3,    cook: 5e6 },
  { id: 'gyoza',    name: 'Gyoza Stall',    sub: 'crispy dumplings',   sign: '餃子',     icon: '🥟', color: '#ff4a4a', base: 1.5e6, g: 1.12, time: 24,   rev: 360e3,   cook: 90e6 },
  { id: 'taiyaki',  name: 'Taiyaki Window', sub: 'fish-shaped cakes',  sign: 'たい焼き', icon: '🐟', color: '#ffd23a', base: 40e6,  g: 1.11, time: 48,   rev: 7.68e6,  cook: 1.5e9 },
  { id: 'kakigori', name: 'Kakigori Booth', sub: 'rainbow shaved ice', sign: 'かき氷',   icon: '🍧', color: '#4aa8ff', base: 1e9,   g: 1.10, time: 96,   rev: 153.6e6, cook: 25e9 },
  { id: 'sake',     name: 'Neon Tea House', sub: 'matcha tea',         sign: 'お茶',     icon: '🍵', color: '#7be36b', base: 30e9,  g: 1.09, time: 192,  rev: 3.456e9, cook: 600e9, art: 'tea' },
];
const SPEED_AT = [10, 25, 50, 100, 150, 200, 300, 400, 500];

// Neon sign upgrades (cash). x3 profit for one stall, or all.
const UPGRADES = [];
STALLS.forEach((s, i) => {
  UPGRADES.push({ id: s.id + '_a', stall: i, mult: 3, cost: s.cook * 10, name: s.name + ' Neon Sign', desc: s.name + ' profit x3' });
  UPGRADES.push({ id: s.id + '_b', stall: i, mult: 3, cost: s.cook * 1000, name: s.name + ' Hologram', desc: s.name + ' profit x3' });
});
UPGRADES.push({ id: 'all_1', stall: -1, mult: 2, cost: 1e8, name: 'Street Lanterns', desc: 'All stalls profit x2' });
UPGRADES.push({ id: 'all_2', stall: -1, mult: 2, cost: 1e11, name: 'Rooftop Billboard', desc: 'All stalls profit x2' });
UPGRADES.push({ id: 'all_3', stall: -1, mult: 3, cost: 1e14, name: 'Sky Blimp Ad', desc: 'All stalls profit x3' });
UPGRADES.push({ id: 'off_1', off: 8, cost: 50e3, name: 'Night Shift Roster', desc: 'Offline earnings up to 8 hours' });
UPGRADES.push({ id: 'off_2', off: 12, cost: 50e6, name: 'Late-Late Shift', desc: 'Offline earnings up to 12 hours' });
UPGRADES.push({ id: 'off_3', off: 24, cost: 50e9, name: 'Never-Closing Street', desc: 'Offline earnings up to 24 hours' });
UPGRADES.sort((a, b) => a.cost - b.cost);
// Street milestones: when EVERY stall owns at least N, all profit x2 (stacks)
const STREET_AT = [10, 25, 50, 100, 150, 200, 300, 400, 500];
// Rare dishes: a stall now and then turns out a special dish. 3 per stall; each = that stall +25%, all 3 = that stall x2
const RARITY = { c: { name: 'Common', col: '#cfe8ff', w: 6 }, r: { name: 'Rare', col: '#4aa8ff', w: 3 }, l: { name: 'Legend', col: '#ffd35a', w: 1 } };
const DISHES = [
  ['Shoyu Classic', 'Black Garlic Tonkotsu', 'Golden Dragon Ramen'],
  ['Negima Skewer', 'Tsukune with Egg', 'Phoenix Skewer'],
  ['Daikon Deluxe', 'Mochi Kinchaku', 'Midnight Broth'],
  ['Classic Takoyaki', 'Cheese Bomb', 'Kraken Ball'],
  ['Pan-fried Gyoza', 'Soup Dumpling', 'Lucky Gold Gyoza'],
  ['Red Bean Taiyaki', 'Custard Taiyaki', 'Koi King Taiyaki'],
  ['Strawberry Snow', 'Matcha Mountain', 'Aurora Ice'],
  ['Sencha', 'Hojicha Latte', 'Moonlight Matcha'],
].flatMap((names, i) => names.map((name, k) => ({ id: i + '_' + k, stall: i, name, rar: 'crl'[k] })));
// District perks: pick 1 of 3 each time you move; picks stack
const PERKS = [
  { id: 'vip',     name: 'Critic Magnet',    desc: 'VIP critics come about 40% more often and pay +50% cash' },
  { id: 'cook',    name: 'Cooks Union',      desc: 'Cooks cost 75% less' },
  { id: 'start',   name: 'Head Start',       desc: 'Start each district with 25 Ramen Carts and 10 Yakitori Grills' },
  { id: 'tap',     name: 'Quick Hands',      desc: 'Taps cook 2x more and combos fade slower' },
  { id: 'lantern', name: 'Lantern Festival', desc: 'Golden lanterns float by twice as often' },
  { id: 'boost',   name: 'Long Festival',    desc: 'Festival Boosts last 50% longer' },
  { id: 'fame',    name: 'Local Legend',     desc: 'Each Fame gives +2% more income' },
  { id: 'night',   name: 'Night Owls',       desc: 'Offline earnings x2' },
];

const SAVE_KEY = 'neonYatai_v1';
const FAME_BONUS = 0.1;
const FAME_BASE = 5e8; // Fame = sqrt(earned / base)
const MIN_MOVE = 3;    // first move at ¥4.5B earned (12/19: 5 Fame / ¥25B took hours for players who only follow goals)
const TAP_SEC = 0.25;  // each tap pushes a stall's cooking forward by this many seconds
const tapPush = ct => Math.max(TAP_SEC / ct, 0.03) * Math.pow(2, perkLv('tap')); // ...but at least 3% of a cycle, so slow stalls still answer taps
const COMBO_MAX = 50, COMBO_STEP = 0.02; // combo x1.00 .. x2.00 on all income while you keep tapping

// ---------- Art ----------
const ART = {};
let artPending = 0, booted = false;
function loadArt(name, src) {
  const im = new Image(); artPending++;
  const done = () => { artPending--; if (!artPending) artReady(); };
  im.onload = () => { ART[name] = im; if (name.startsWith('stall_')) makeGlow(name, im); if (name === 'cust_a' || name === 'cust_b') makeTints(name, im); if (name === 'bg' && bgCanvas) buildBg(); done(); };
  im.onerror = done;
  im.src = src;
}
function artReady() { const ld = document.getElementById('loader'); if (ld) { ld.classList.add('done'); setTimeout(() => ld.remove(), 500); } if (TRAILER) return; try { if (SDK && SDK.game) SDK.game.loadingStop(); } catch (e) {} booted = true; gpSync(); }
// tell CrazyGames when the player is actually playing (not in a dialog, not hidden, not in an ad)
let gpOn = false, adPlaying = false;
function gpSync() {
  const want = booted && !document.hidden && !adPlaying && document.getElementById('modal').classList.contains('hidden');
  if (want === gpOn) return; gpOn = want;
  try { if (SDK && SDK.game) want ? SDK.game.gameplayStart() : SDK.game.gameplayStop(); } catch (e) {}
}
const artId = s => s.art || s.id;
loadArt('bg', 'assets/bg_street.webp');
STALLS.forEach(s => { loadArt('stall_' + artId(s), 'assets/stall_' + artId(s) + '.webp'); loadArt('icon_' + artId(s), 'assets/icon_' + artId(s) + '.webp'); });
['cust_a', 'cust_b', 'cust_vip'].forEach(k => loadArt(k, 'assets/' + k + '.webp'));
const DARK = {}, TINTS = {};
function makeDark(name, im) { // closed-lot look: the stall itself, shuttered in shadow (no ctx.filter, so it works in every browser)
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d');
  g.drawImage(im, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(8,4,20,0.74)'; g.fillRect(0, 0, c.width, c.height);
  DARK[name] = c;
}
function makeTints(name, im) { // the same customer in 3 coat colours, so two of them never look like clones
  TINTS[name] = [im, ...['rgba(47,243,255,0.26)', 'rgba(255,120,60,0.2)'].map(col => {
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d');
    g.drawImage(im, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height); return c;
  })];
}
const GLOW = {};
function makeGlow(name, im) {
  // soft colored halo behind a cut-out cart (neon light that the cut-out lost)
  const s = STALLS.find(x => 'stall_' + artId(x) === name); if (!s) return;
  const sc = 0.25, pad = 40, c = document.createElement('canvas');
  c.width = Math.round(im.width * sc) + pad * 2; c.height = Math.round(im.height * sc) + pad * 2;
  const g = c.getContext('2d');
  g.filter = 'blur(14px)'; g.drawImage(im, pad, pad, im.width * sc, im.height * sc);
  g.filter = 'none'; g.globalCompositeOperation = 'source-in'; g.fillStyle = s.color; g.fillRect(0, 0, c.width, c.height);
  GLOW[name] = { c, sc, pad };
}

// ---------- State ----------
function freshState() {
  return {
    money: 0, runEarned: 0, allEarned: 0, fame: 0, district: 1,
    stalls: STALLS.map((_, i) => ({ n: i === 0 ? 1 : 0, cook: false, prog: 0, run: false })),
    ups: [], goal: 0,
    stats: { cycles: 0, buys: 0, critics: 0, playSec: 0, taps: 0, bestCombo: 0, lanterns: 0, hashigo: 0 },
    nt: { m: 0, n: 0, e: 0, h: 0, v: 0, tk: 0, sp: null }, // tk: lucky-draw tickets, sp: tonight's special { i (-1 = all), x } // tonight: minutes since 18:00, nights done, stall sales, bar-hoppers, VIPs
    perks: [], perkOffer: null, perkPend: 0, ach: [], dishes: [], flags: {},
    daily: null, streak: 0, lastDay: '',
    boostUntil: 0, lastSave: Date.now(), mute: false, music: true, buyMode: '1',
  };
}
let S = load() || freshState();

function load() {
  if (TRAILER) return null;
  try {
    const raw = STORE.getItem(SAVE_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw), f = freshState();
    const s = Object.assign(f, d);
    s.stats = Object.assign(freshState().stats, d.stats || {});
    s.nt = Object.assign(freshState().nt, d.nt || {});
    s.stalls = STALLS.map((_, i) => Object.assign({ n: 0, cook: false, prog: 0, run: false }, (d.stalls || [])[i] || {}));
    if (typeof s.music !== 'boolean') s.music = true;
    if (!Array.isArray(s.perks)) s.perks = [];
    if (!Array.isArray(s.ach)) s.ach = [];
    if (!Array.isArray(s.dishes)) s.dishes = [];
    if (!s.flags || typeof s.flags !== 'object') s.flags = {};
    return s;
  } catch (e) { return null; }
}
let saveSoonT = 0;
function saveSoon() { if (!saveSoonT) saveSoonT = setTimeout(() => { saveSoonT = 0; save(); }, 800); } // bursts of buys -> one write
function save() {
  if (TRAILER) return;
  S.lastSave = Date.now();
  try { STORE.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* storage full or blocked */ }
}

// ---------- Combo ----------
const perfNow = () => (SIMCLOCK !== null ? SIMCLOCK : performance.now());
const combo = { n: 0, last: 0 };
const comboMult = () => 1 + Math.min(COMBO_MAX, Math.floor(combo.n)) * COMBO_STEP;

// ---------- Economy ----------
const perkLv = id => S.perks.filter(x => x === id).length;
const fameBonus = () => FAME_BONUS + 0.02 * perkLv('fame');
const fameMult = () => 1 + S.fame * fameBonus();
const ACH_BONUS = 0.02;
const achMult = () => 1 + S.ach.length * ACH_BONUS;
const permMult = () => fameMult() * achMult(); // lasts: Fame + trophies
const boostMult = () => (Date.now() < S.boostUntil ? 2 : 1);
const globalMult = () => permMult() * boostMult() * (critic.rushUntil > perfNow() ? 3 : 1) * (lantern.frenzyUntil > perfNow() ? 3 : 1) * (lantern.rainbowUntil > perfNow() ? 77 : 1) * comboMult();
function streetLevel() { let m = Infinity; for (const st of S.stalls) m = Math.min(m, st.n); let k = 0; for (const t of STREET_AT) if (m >= t) k++; return k; }
function dishMult(i) { let k = 0; for (const id of S.dishes) if (+id.split('_')[0] === i) k++; return (1 + 0.25 * k) * (k >= 3 ? 2 : 1); }
const cookCost = i => STALLS[i].cook * Math.pow(0.25, perkLv('cook'));
function stallMult(i) {
  let m = 1;
  for (const id of S.ups) { const u = UPGRADES.find(x => x.id === id); if (u && u.mult && (u.stall === i || u.stall === -1)) m *= u.mult; }
  return m * Math.pow(2, streetLevel()) * dishMult(i);
}
function speedLevel(i) { const n = S.stalls[i].n; let k = 0; for (const t of SPEED_AT) if (n >= t) k++; return k; }
const cycleTime = (i, raw = false) => STALLS[i].time / Math.pow(2, speedLevel(i)) / (!raw && lantern.speedUntil > perfNow() ? 5 : 1);
const nextSpeedAt = i => SPEED_AT.find(t => S.stalls[i].n < t);
const specialMult = i => { const p = S.nt && S.nt.sp; return p && (p.i < 0 || p.i === i) ? p.x : 1; };
const cycleRev = (i, gm = globalMult()) => STALLS[i].rev * S.stalls[i].n * stallMult(i) * specialMult(i) * gm;
function incomePerSec(onlyCooked = true, gm = globalMult(), raw = false) {
  let t = 0;
  STALLS.forEach((_, i) => { const st = S.stalls[i]; if (st.n > 0 && (st.cook || !onlyCooked)) t += cycleRev(i, gm) / cycleTime(i, raw); });
  return t;
}
const baseIncome = () => incomePerSec(false, permMult(), true); // for rewards: ignores temporary boosts
function offlineCapH() { let h = 4; for (const id of S.ups) { const u = UPGRADES.find(x => x.id === id); if (u && u.off) h = Math.max(h, u.off); } return h; }
function costFor(i, k) {
  const s = STALLS[i], n = S.stalls[i].n;
  return s.base * Math.pow(s.g, n) * (Math.pow(s.g, k) - 1) / (s.g - 1);
}
function maxAffordable(i) {
  const s = STALLS[i], n = S.stalls[i].n;
  let k = Math.floor(Math.log(S.money * (s.g - 1) / (s.base * Math.pow(s.g, n)) + 1) / Math.log(s.g));
  while (k > 0 && costFor(i, k) > S.money) k--; // float error at the boundary
  return Math.max(0, k);
}
function buyAmount(i) {
  if (S.buyMode === 'max') return Math.max(1, maxAffordable(i)); // applyIntro keeps S.buyMode to the modes unlocked so far
  return +S.buyMode;
}
function earn(v) { S.money += v; S.runEarned += v; S.allEarned += v; }
const fameGain = () => Math.floor(Math.sqrt(S.runEarned / FAME_BASE));
const nextLot = () => { for (let i = 1; i < STALLS.length; i++) if (S.stalls[i].n === 0) return S.stalls[i - 1].n > 0 ? i : -1; return -1; };

// ---------- Formatting ----------
const SUF = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
function fmt(n) {
  if (!isFinite(n)) return '∞';
  if (n < 1000) return Math.floor(n).toString();
  if (Math.floor(Math.log10(n) / 3) >= SUF.length) return n.toExponential(2).replace('e+', 'e');
  let k = Math.min(SUF.length - 1, Math.floor(Math.log10(n) / 3));
  const v = n / Math.pow(1000, k);
  return (v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.floor(v)) + SUF[k];
}
const yen = n => '¥' + fmt(n);
function fmtTime(sec) {
  if (sec < 1) return sec.toFixed(2) + 's';
  if (sec < 60) return sec.toFixed(sec < 10 ? 1 : 0) + 's';
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  if (m < 60) return m + 'm ' + s + 's';
  return Math.floor(m / 60) + 'h ' + (m % 60) + 'm';
}

// ---------- Audio: sound effects, rain and a soft lo-fi loop, all made in WebAudio ----------
const AU = { ctx: null, sfx: null, music: null, rain: null, next: 0, step: 0, timer: 0 };
function audioInit() {
  if (AU.ctx) { if (AU.ctx.state !== 'running' && !adPlaying) AU.ctx.resume().catch(() => {}); return; } // iOS only resumes inside a tap
  if (TRAILER) return;
  try {
    const C = AU.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const master = C.createGain(); master.gain.value = 0.9; master.connect(C.destination);
    AU.sfx = C.createGain(); AU.sfx.gain.value = S.mute ? 0 : 1; AU.sfx.connect(master);
    AU.music = C.createGain(); AU.music.gain.value = S.music ? 1 : 0; AU.music.connect(master);
    // echo for the plucks
    AU.delay = C.createDelay(1); AU.delay.delayTime.value = 0.36;
    const fb = C.createGain(); fb.gain.value = 0.32; const dl = C.createGain(); dl.gain.value = 0.35;
    AU.delay.connect(fb).connect(AU.delay); AU.delay.connect(dl).connect(AU.music);
    // rain: filtered noise
    const buf = C.createBuffer(1, C.sampleRate * 2, C.sampleRate), d = buf.getChannelData(0);
    for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
    const src = C.createBufferSource(); src.buffer = buf; src.loop = true;
    const bp = C.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 2400;
    const hp = C.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 500;
    const rg = C.createGain(); rg.gain.value = 0.035;
    src.connect(bp).connect(hp).connect(rg).connect(AU.music); src.start();
    AU.next = C.currentTime + 0.1;
    AU.timer = setInterval(musicTick, 100);
  } catch (e) { AU.ctx = null; }
}
let voices = 0;
function tone(freq, dur, { type = 'sine', vol = 0.1, at = 0, dest = null, attack = 0.005, cutoff = 0 } = {}) {
  const C = AU.ctx; if (!C) return;
  if (!dest && (S.mute || platformMuted() || voices > 24)) return; // sound effects: skip when muted or when too many are ringing
  if (!dest) { voices++; }
  const t = (at || C.currentTime);
  const o = C.createOscillator(), g = C.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = o;
  if (cutoff) { const f = C.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff; o.connect(f); node = f; }
  node.connect(g).connect(dest || AU.sfx); o.start(t); o.stop(t + dur + 0.05);
  if (!dest) o.onended = () => { voices--; };
}
const MIDI = m => 440 * Math.pow(2, (m - 69) / 12);
// Fmaj7 - Em7 - Dm7 - Cmaj7 (iii-ii-I feel), 4 beats each at 78 bpm
const CHORDS = [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]];
const PENTA = [72, 74, 76, 79, 81, 84];
function musicTick() {
  const C = AU.ctx; if (!C || C.state !== 'running') return;
  const beat = 60 / 78, eighth = beat / 2;
  if (!S.music || platformMuted()) { while (AU.next < C.currentTime) { AU.next += eighth; AU.step++; } return; }
  while (AU.next < C.currentTime + 0.3) {
    const k = AU.step, bar = Math.floor(k / 8) % 4, pos = k % 8, t = AU.next;
    if (pos === 0) {
      for (const m of CHORDS[bar]) tone(MIDI(m), beat * 4.2, { type: 'triangle', vol: 0.016, at: t, dest: AU.music, attack: 0.4, cutoff: 900 });
      tone(MIDI(CHORDS[bar][0] - 12), beat * 1.8, { type: 'sine', vol: 0.06, at: t, dest: AU.music, attack: 0.02 });
    }
    if (pos === 4) tone(MIDI(CHORDS[bar][0] - 12), beat * 1.5, { type: 'sine', vol: 0.045, at: t, dest: AU.music, attack: 0.02 });
    if ((pos === 2 || pos === 6)) tone(1800, 0.03, { type: 'square', vol: 0.006, at: t, dest: AU.music, cutoff: 6000 }); // soft hat
    if (Math.random() < (pos % 2 ? 0.22 : 0.38)) {
      const m = PENTA[Math.floor(Math.random() * PENTA.length)];
      tone(MIDI(m), 0.5, { type: 'triangle', vol: 0.03, at: t, dest: AU.delay, cutoff: 2600 });
      tone(MIDI(m), 0.5, { type: 'triangle', vol: 0.03, at: t, dest: AU.music, cutoff: 2600 });
    }
    AU.next += eighth; AU.step++;
  }
}
function platformMuted() { try { return !!(SDK && SDK.game && SDK.game.settings && SDK.game.settings.muteAudio); } catch (e) { return false; } }
function setVolumes() {
  if (!AU.ctx) return;
  const pm = platformMuted();
  AU.sfx.gain.value = S.mute || pm ? 0 : 1; AU.music.gain.value = S.music && !pm ? 1 : 0;
}
const sfx = {
  tap: () => { const p = 1 + Math.min(COMBO_MAX, combo.n) * 0.012; tone(520 * p, 0.09, { type: 'triangle', vol: 0.07 }); tone(1040 * p, 0.05, { vol: 0.03 }); },
  cash: () => { tone(1568, 0.09, { type: 'triangle', vol: 0.05 }); tone(2093, 0.16, { type: 'triangle', vol: 0.04, at: AU.ctx ? AU.ctx.currentTime + 0.06 : 0 }); },
  buy: () => { const t = AU.ctx ? AU.ctx.currentTime : 0; [660, 880, 1320].forEach((f, k) => tone(f, 0.12, { type: 'triangle', vol: 0.06, at: t + k * 0.05 })); },
  claim: () => { const t = AU.ctx ? AU.ctx.currentTime : 0; [784, 988, 1175, 1568].forEach((f, k) => tone(f, 0.22, { type: 'triangle', vol: 0.06, at: t + k * 0.07 })); },
  critic: () => { const t = AU.ctx ? AU.ctx.currentTime : 0; [523, 659, 784, 1046, 1318].forEach((f, k) => tone(f, 0.3, { type: 'triangle', vol: 0.07, at: t + k * 0.08 })); },
  no: () => tone(180, 0.15, { type: 'square', vol: 0.03, cutoff: 900 }),
  lantern: k => { const t = AU.ctx ? AU.ctx.currentTime : 0; (k ? [1175, 1480, 1760, 2349, 2960] : [1568, 2093]).forEach((f, j) => tone(f, k ? 0.35 : 0.7, { type: 'sine', vol: k ? 0.06 : 0.035, at: t + j * (k ? 0.06 : 0.2) })); },
  trophy: () => { const t = AU.ctx ? AU.ctx.currentTime : 0; [659, 784, 988, 1319, 1568].forEach((f, k) => tone(f, 0.3, { type: 'triangle', vol: 0.06, at: t + k * 0.09 })); },
};

// ---------- Goals (first-session guide) ----------
const own = (i, k) => k === 1 ? s => [s.stalls[i].n > 0 ? 1 : Math.min(0.99, s.money / costFor(i, 1)), 1] : s => [Math.min(s.stalls[i].n, k), k]; // 'open' goals fill as the money comes in
const hired = i => s => [s.stalls[i].cook ? 1 : Math.min(0.99, s.money / cookCost(i)), 1];
const GOALS = [
  { t: 'Tap the Ramen Cart to cook', c: s => [Math.min(s.stats.taps, 1), 1], r: 5 },
  { t: 'Own 5 Ramen Carts', c: own(0, 5), r: 10 },
  { t: 'Own 10 Ramen Carts — cooks 2x faster!', c: own(0, 10), r: 30 },
  { t: 'Open the Yakitori Grill (tap the dark stall)', c: own(1, 1), r: 40 },
  { t: 'Hire a Ramen cook (¥1K) — cooks while you’re away', c: s => [s.stalls[0].cook ? 1 : Math.min(0.99, s.money / cookCost(0)), 1], r: 100 },
  { t: 'Tap fast for a x1.40 combo', c: s => [Math.min(s.stats.bestCombo, 20), 20], r: 200 },
  { t: 'Own 25 Ramen Carts', c: own(0, 25), r: 300 },
  { t: 'Own 10 Yakitori Grills', c: own(1, 10), r: 500 },
  { t: 'Open the Oden Pot', c: own(2, 1), r: 800 },
  { t: 'Hire a Yakitori cook', c: hired(1), r: 2e3 },
  { t: 'Serve a VIP critic (gold umbrella)', c: s => [Math.min(s.stats.critics, 1), 1], r: 3e3 },
  { t: 'Buy a Neon Sign upgrade', c: s => [Math.min(s.ups.filter(id => !id.startsWith('off')).length, 1), 1], r: 5e3 },
  { t: 'Open the Takoyaki Stand', c: own(3, 1), r: 10e3 },
  { t: 'Hire an Oden cook', c: hired(2), r: 30e3 },
  { t: 'Own 50 Ramen Carts', c: own(0, 50), r: 60e3 },
  { t: 'Buy the Night Shift Roster (8h offline)', c: s => [s.ups.includes('off_1') ? 1 : 0, 1], r: 100e3 },
  { t: 'Open the Gyoza Stall', c: own(4, 1), r: 300e3 },
  { t: 'Hire a Takoyaki cook', c: hired(3), r: 1e6 },
  { t: 'Own 10 Takoyaki Stands — cooks 2x faster!', c: own(3, 10), r: 1.5e6 },
  { t: 'Own 25 Oden Pots', c: own(2, 25), r: 2e6 },
  { t: 'Open the Taiyaki Window', c: own(5, 1), r: 5e6 },
  { t: 'Own 10 Gyoza Stalls — cooks 2x faster!', c: own(4, 10), r: 20e6 },
  { t: 'Hire a Gyoza cook', c: hired(4), r: 60e6 },
  { t: 'Buy Street Lanterns (all profit x2)', c: s => [s.ups.includes('all_1') ? 1 : 0, 1], r: 100e6 },
  { t: 'Own 25 Gyoza Stalls — cooks 2x faster!', c: own(4, 25), r: 300e6 },
  { t: 'Reach ' + MIN_MOVE + ' Fame, then Move District (District tab)', c: s => [s.district > 1 ? MIN_MOVE : Math.min(MIN_MOVE, fameGain()), MIN_MOVE], r: 0 },
];
function endlessGoal(k) {
  // after the guide: rolling "own N of stall X" goals
  const i = k % STALLS.length, tier = Math.floor(k / STALLS.length) + 1;
  const n = tier <= 8 ? [25, 50, 100, 150, 200, 300, 400, 500][tier - 1] : 500 + 100 * (tier - 8); // keeps growing
  return { t: 'Own ' + n + ' ' + STALLS[i].name + 's', c: own(i, n), r: -60 };
}
const curGoal = () => S.goal < GOALS.length ? GOALS[S.goal] : endlessGoal(S.goal - GOALS.length);
function goalReward(g) { return g.r < 0 ? Math.max(1e3, baseIncome() * -g.r) : Math.max(g.r, baseIncome() * 20); }

// ---------- Daily goals ----------
const today = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
function makeDaily() {
  const ips = Math.max(5, baseIncome());
  const pool = [
    { k: 'cycles', t: 'Serve 300 orders', n: 300 },
    { k: 'buys', t: 'Buy 30 stalls', n: 30 },
    { k: 'critics', t: 'Serve 3 VIP critics', n: 3 },
    { k: 'playSec', t: 'Run your street for 5 minutes', n: 300 },
    { k: 'earned', t: 'Earn ' + yen(ips * 600), n: ips * 600 },
    { k: 'taps', t: 'Tap stalls 100 times', n: 100 },
    { k: 'lanterns', t: 'Catch 3 golden lanterns', n: 3 },
  ];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return { date: today(), all: false, tasks: pool.slice(0, 3).map(p => ({ ...p, from: statVal(p.k), done: false, got: false })) };
}
function statVal(k) { return k === 'earned' ? S.allEarned : S.stats[k]; }
const taskProg = t => Math.min(t.n, statVal(t.k) - t.from);
function checkNewDay() {
  const d = today();
  if (S.daily && S.daily.date === d) return false;
  const y = new Date(); y.setDate(y.getDate() - 1);
  const yd = y.getFullYear() + '-' + (y.getMonth() + 1) + '-' + y.getDate();
  S.streak = S.lastDay === yd ? S.streak + 1 : 1;
  S.lastDay = d;
  S.daily = makeDaily();
  return true;
}
const BOOST_MIN = 10;
function addBoost(min) { S.boostUntil = Math.max(Date.now(), S.boostUntil) + min * (1 + 0.5 * perkLv('boost')) * 60e3; }

// ---------- Trophies: each one = +2% income forever ----------
const yenShort = v => '¥' + fmt(v).replace('.00', '');
const maxOwned = () => Math.max(...S.stalls.map(s => s.n));
const ACHS = [
  ...[[1e3, 'Pocket Change'], [1e6, 'Millionaire Stall'], [1e9, 'Neon Tycoon'], [1e12, 'Street Empire'], [1e15, 'Legend of the Night Market']]
    .map(([v, n], k) => ({ id: 'earn' + k, name: n, t: 'Earn ' + yenShort(v) + ' in total', c: () => S.allEarned >= v })),
  ...[[25, 'Getting Busy'], [100, 'Chain Owner'], [250, 'Franchise King'], [500, 'Five Hundred Club']]
    .map(([v, n]) => ({ id: 'own' + v, name: n, t: 'Own ' + v + ' of one stall', c: () => maxOwned() >= v })),
  { id: 'full', name: 'Full Street', t: 'Open all 8 stalls', c: () => S.stalls.every(s => s.n > 0) },
  { id: 'cooks', name: 'Head Chef', t: 'Hire all 8 cooks', c: () => S.stalls.every(s => s.cook) },
  ...[[1, 'First Review'], [10, 'Critics\u2019 Darling'], [50, 'Five-Star Rain'], [200, 'Hall of Fame Critic']]
    .map(([v, n]) => ({ id: 'vip' + v, name: n, t: 'Serve ' + v + ' VIP critic' + (v > 1 ? 's' : ''), c: () => S.stats.critics >= v })),
  ...[[1, 'Shime Ramen'], [10, 'Bar-Hop Regular'], [50, 'Night Crawler']]
    .map(([v, n]) => ({ id: 'hop' + v, name: n, t: 'Walk ' + v + ' night-out regular' + (v > 1 ? 's' : '') + ' to the closing ramen', c: () => (S.stats.hashigo || 0) >= v })),
  ...[[1, 'First Light'], [10, 'Night Owl'], [50, 'A Thousand Nights']]
    .map(([v, n]) => ({ id: 'dawn' + v, name: n, t: 'Keep your street open until dawn ' + v + ' time' + (v > 1 ? 's' : ''), c: () => S.nt.n >= v })),
  ...[[1, 'Lucky Light'], [10, 'Lantern Chaser'], [50, 'Lantern Collector']]
    .map(([v, n]) => ({ id: 'lan' + v, name: n, t: 'Catch ' + v + ' golden lantern' + (v > 1 ? 's' : ''), c: () => S.stats.lanterns >= v })),
  { id: 'combo25', name: 'Hot Hands', t: 'Reach a x1.50 combo', c: () => S.stats.bestCombo >= 25 },
  { id: 'combo50', name: 'Blur of Chopsticks', t: 'Reach a x2.00 combo', c: () => S.stats.bestCombo >= 50 },
  ...[[500, 'Busy Fingers'], [5000, 'Tap Master']].map(([v, n]) => ({ id: 'tap' + v, name: n, t: 'Tap stalls ' + v + ' times', c: () => S.stats.taps >= v })),
  ...[[1e4, 'Ten Thousand Bowls'], [1e6, 'A Million Orders']].map(([v, n]) => ({ id: 'ord' + v, name: n, t: 'Serve ' + (v >= 1e6 ? '1M' : '10K') + ' orders', c: () => S.stats.cycles >= v })),
  ...[[1, 'Moving Up'], [3, 'Neighborhood Hopper'], [10, 'City Legend']].map(([v, n]) => ({ id: 'mv' + v, name: n, t: 'Move district ' + v + ' time' + (v > 1 ? 's' : ''), c: () => S.district - 1 >= v })),
  { id: 'signs', name: 'All Lit Up', t: 'Buy every upgrade on one street', c: () => S.ups.length >= UPGRADES.length },
  ...[[3, 'Three Nights in a Row'], [7, 'Week of Rain']].map(([v, n]) => ({ id: 'streak' + v, name: n, t: 'Play ' + v + ' days in a row', c: () => S.streak >= v })),
  ...[[1e6, 'Money Rain'], [1e9, 'Golden Downpour']].map(([v, n]) => ({ id: 'ips' + v, name: n, t: 'Make ' + yenShort(v) + ' / sec', c: () => incomePerSec(true, permMult(), true) >= v })),
];
const SECRETS = [
  ['cat', 'Lucky Black Cat', 'Pet the black cat that naps by a stall', 'Some customers have four legs...'],
  ['rainbow', 'Over the Rainbow', 'Catch a rainbow lantern', 'Not every lantern is gold.'],
  ['night', 'Midnight Snack', 'Run your street between midnight and 5 AM', 'The street feels different after midnight.'],
  ['zen', 'Zen Shopkeeper', 'Just watch the rain for 5 minutes', 'Sometimes it is nice to simply listen to the rain.'],
  ['sign', 'Read the Signs', 'Tap the district sign 7 times', 'Read the district sign. Then read it again. And again...'],
  ['word', 'Say the Word', 'Type a food stall\'s name on your keyboard', 'Your keyboard knows the menu.'],
  ['master', 'Combo Master', 'Hold a x2.00 combo for 20 seconds', 'Keep the heat at maximum.'],
  ['perfect', 'Perfect Service', 'Serve a VIP critic within 2 seconds', 'Critics love speed.'],
];
SECRETS.forEach(([k, name, t, hint]) => ACHS.push({ id: 's_' + k, name, t, hint, secret: true, c: () => !!S.flags[k] }));
function secret(k) { if (S.flags[k]) return false; S.flags[k] = 1; return true; }
function checkAch() {
  isNight = new Date().getHours() < 5;
  if (S.ach.length >= ACHS.length) return;
  if (TRAILER) return;
  const got = ACHS.filter(a => !S.ach.includes(a.id) && a.c());
  if (!got.length) return;
  got.forEach(a => S.ach.push(a.id));
  sfx.trophy(); dirty = true; save();
  toast(got.length === 1 ? (got[0].secret ? '\u{1F52E} Secret found: ' : '\u{1F3C6} Trophy: ') + got[0].name + ' (+' + Math.round(ACH_BONUS * 100) + '% income)' : '\u{1F3C6} ' + got.length + ' trophies unlocked! +' + Math.round(got.length * ACH_BONUS * 100) + '% income');
  if (curTab === 'trophies') buildTrophies();
}

// ---------- District perks ----------
const PERK_MAX = 3;
function rollPerks() { const ids = PERKS.map(p => p.id).filter(id => perkLv(id) < PERK_MAX); for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; } return ids.slice(0, 3); }
function applyHeadStart() { const k = perkLv('start'); if (!k) return; S.stalls[0].n = Math.max(S.stalls[0].n, 25 * k); S.stalls[1].n = Math.max(S.stalls[1].n, 10 * k); }
function pickPerk(id) {
  if (!S.perkOffer || !S.perkOffer.includes(id)) return;
  S.perks.push(id); S.perkPend = Math.max(0, (S.perkPend || 1) - 1);
  S.perkOffer = S.perkPend > 0 ? rollPerks() : null;
  if (S.perkOffer && !S.perkOffer.length) { S.perkOffer = null; S.perkPend = 0; }
  if (id === 'start') applyHeadStart();
  sfx.claim(); toast(PERKS.find(p => p.id === id).name + ' \u2014 perk unlocked!'); dirty = true; save();
}
function perkChoicesHtml() {
  if (!S.perkOffer) return '';
  return '<div class="sect">PICK A DISTRICT PERK (yours forever, max Lv' + PERK_MAX + ')</div>' + S.perkOffer.map(id => {
    const p = PERKS.find(x => x.id === id), lv = perkLv(id);
    return '<div class="urow"><div class="d">' + p.name + (lv ? ' <em>Lv' + (lv + 1) + '</em>' : '') + '<small>' + p.desc + '</small></div><button class="ubuy ok" data-perk="' + id + '" aria-label="Pick ' + p.name + '">Pick</button></div>';
  }).join('');
}

// ---------- VIP critic: a gold-umbrella customer who wants 5 quick taps on their stall ----------
const VIP_TAPS = 5, VIP_TIME = 15;
const critic = { active: false, stall: -1, need: 0, left: 0, next: perfNow() + 30e3, rushUntil: 0, cust: null };
const nextCritic = () => perfNow() + Math.max(15e3, (25e3 + Math.random() * 20e3) * Math.pow(0.7, perkLv('vip')));
function spawnCritic() {
  const owned = S.stalls.map((s, i) => s.n > 0 ? i : -1).filter(i => i >= 0);
  if (!owned.length) return;
  const i = owned[Math.floor(Math.random() * owned.length)];
  critic.active = true; critic.stall = i; critic.need = VIP_TAPS; critic.left = VIP_TIME;
  const q = queues[i];
  const c = newCustomer(i, 0, true); q.forEach(x => { if (x.slot === 0 && !x.leaving) x.slot = 3; }); // step aside
  q.unshift(c); critic.cust = c;
  toast('A VIP critic is waiting! Tap the ' + STALLS[i].name + ' fast');
}
function serveCritic() {
  if (critic.left > VIP_TIME - 2) secret('perfect');
  const c = critic.cust; critic.active = false; critic.next = nextCritic();
  S.stats.critics++; S.nt.v++; sfx.critic(); if (c) leaveCustomer(c, true);
  unstepAside(critic.stall);
  const fx = stallFx[critic.stall];
  if (Math.random() < 0.5 || baseIncome() < 1) {
    const v = Math.max(50, baseIncome() * 30) * (1 + 0.5 * perkLv('vip'));
    earn(v); toast('The critic loved it! +' + yen(v)); floatText('+' + yen(v), fx.cx, fx.ftop, '#ffd35a', 1.6); coinBurst(fx.cx, fx.top + 20, 12);
  } else {
    critic.rushUntil = perfNow() + 12e3; toast('Rave review! Rush hour: x3 income for 12s'); floatText('RUSH x3', fx.cx, fx.ftop, '#ffd35a', 1.6);
  }
}
function missCritic() {
  critic.active = false; critic.next = nextCritic();
  if (critic.cust) leaveCustomer(critic.cust, false);
  unstepAside(critic.stall);
}
function unstepAside(i) { if (i >= 0) queues[i].forEach(x => { if (x.slot === 3) x.slot = queues[i].some(y => y !== x && !y.leaving && y.slot === 0) ? 3 : 0; }); }
// ---------- Hashigo: a night-out regular who hops from stall to stall and always ends with ramen ----------
const HOP_TAPS = 3, HOP_TIME = 10;
const hop = { active: false, route: [], k: 0, need: 0, left: 0, cust: null, walk: null, next: perfNow() + 20e3 };
const nextHop = () => perfNow() + (lastTrain() ? 9e3 + Math.random() * 7e3 : 45e3 + Math.random() * 40e3); // the last-train hour sends many more
// ---------- One night: the clock runs 18:00 -> 05:00, the last train fills the street, dawn sums up the night ----------
const NIGHT_SEC = 420, NIGHT_MIN = 660, LT0 = 330, LT1 = 390; // 7 min a night; last train 23:30-0:30
const lastTrain = () => S.nt.m >= LT0 && S.nt.m < LT1;
const clockStr = () => { const t = 18 * 60 + Math.floor(S.nt.m); return String(Math.floor(t / 60) % 24).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
function stepNight(dt, paused) {
  if (paused || TRAILER || !extrasOn()) return;
  const was = S.nt.m; S.nt.m += dt * NIGHT_MIN / NIGHT_SEC;
  if (was < 20 && S.nt.m >= 20 && secret('nightIntro')) toast('\u263E Each night runs 18:00 \u2192 5:00 (bottom right). At dawn you get a bonus, bigger with every bar-hopper.');
  if (was < LT0 && S.nt.m >= LT0 && S.stalls.filter(x => x.n > 0).length >= 2) {
    toast('Last train! Bar-hoppers pour into the street until 0:30');
    if (!hop.active) hop.next = Math.min(hop.next, perfNow() + 3e3);
  }
  if (S.nt.m >= NIGHT_MIN) dawn();
}
function dawn() {
  const n = S.nt, pct = Math.min(0.3, 0.05 + 0.05 * n.h), bonus = Math.max(10, n.e * pct);
  earn(bonus); n.n++; n.sp = null; n.tk = Math.min(3, (n.tk || 0) + 1); updateDrawBtn();
  toast('\u2600 Dawn! ' + n.h + ' bar-hopper' + (n.h === 1 ? '' : 's') + ' \u2192 bonus +' + yen(bonus) + ' (' + Math.round(pct * 100) + '%) \u00b7 +1 Draw ticket', true);
  n.m = 0; n.e = 0; n.h = 0; n.v = 0;
  sfx.trophy(); dirty = true; save();
}
// ---------- Lucky draw (fukubiki): a free turn of the festival drum at each dawn; nothing is bet, nothing is bought ----------
const DRAW_BALLS = [{ p: 0.06, col: '#ffd35a', name: 'Gold ball', x: 2, all: true }, { p: 0.24, col: '#ff4b6e', name: 'Red ball', x: 3 }, { p: 1, col: '#f4f1ea', name: 'White ball', x: 2 }];
function updateDrawBtn() { const b = $('btnDraw'); if (!b) return; const n = (S.nt && S.nt.tk) || 0; b.classList.toggle('hidden', !n || !extrasOn()); $('drawN').textContent = n > 1 ? 'x' + n : ''; }
function openDraw() {
  if (!S.nt.tk) return;
  showModal('Dawn Lucky Draw', '<div class="fk"><b class="stand"></b><div class="drum" id="fkDrum"><i></i></div><div class="ball" id="fkBall"></div></div>'
    + '<p id="fkTxt">Turn the festival drum. The ball that drops picks tonight\u2019s special.</p><button class="claim" id="fkTurn">Turn the drum</button>', 'Later');
  $('mOk').classList.add('ghost'); $('fkTurn').focus();
  $('fkTurn').onclick = () => {
    const owned = S.stalls.map((x, i) => x.n > 0 ? i : -1).filter(i => i >= 0);
    let r = Math.random(), b = DRAW_BALLS[DRAW_BALLS.length - 1];
    for (const x of DRAW_BALLS) { if (r < x.p) { b = x; break; } r -= x.p; }
    const i = b.all ? -1 : owned[Math.floor(Math.random() * owned.length)];
    S.nt.tk--; S.nt.sp = { i, x: b.x }; updateDrawBtn(); save(); dirty = true;
    $('fkTurn').disabled = true; $('fkDrum').classList.add('spin'); sfx.buy();
    setTimeout(() => {
      const ball = $('fkBall'); if (!ball) return;
      ball.style.background = 'radial-gradient(circle at 35% 30%, #fff, ' + b.col + ' 60%)'; ball.classList.add('out');
      $('fkTxt').innerHTML = '<b>' + b.name + '!</b> Until dawn: ' + (i < 0 ? '<b>all stalls</b>' : '<b>' + STALLS[i].name + '</b>') + ' earn <b>x' + b.x + '</b>';
      $('fkTurn').classList.add('hidden'); $('mOk').textContent = 'Back to the street'; $('mOk').classList.remove('ghost'); $('mOk').focus(); sfx.critic();
    }, 1100);
  };
}
const specialTag = () => { const p = S.nt.sp; return p ? '\u2605' + (p.i < 0 ? 'ALL' : STALLS[p.i].name.split(' ')[0].toUpperCase()) + ' x' + p.x + '  \u00b7  ' : ''; };
function drawSky() { // dusk glow fades out, dawn light creeps in
  const m = S.nt.m; let a = 0, c0, c1;
  if (m < 90) { a = 1 - m / 90; c0 = '255,120,60'; c1 = '200,60,140'; }
  else if (m > 560) { a = (m - 560) / 100; c0 = '120,170,255'; c1 = '255,150,180'; }
  if (a <= 0 || !extrasOn()) return;
  const g = ctx.createLinearGradient(0, area.y, 0, area.y + area.h * 0.6);
  g.addColorStop(0, 'rgba(' + c0 + ',' + (0.38 * a) + ')'); g.addColorStop(0.5, 'rgba(' + c1 + ',' + (0.16 * a) + ')'); g.addColorStop(1, 'rgba(' + c1 + ',0)');
  ctx.fillStyle = g; ctx.fillRect(area.x, area.y, area.w, area.h * 0.6);
}
function spawnHop() {
  const others = S.stalls.map((s, i) => s.n > 0 && i !== 0 ? i : -1).filter(i => i >= 0);
  if (!others.length || S.stalls[0].n <= 0) { hop.next = perfNow() + 10e3; return; }
  for (let k = others.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [others[k], others[j]] = [others[j], others[k]]; }
  hop.route = [...others.slice(0, 2), 0]; hop.k = 0; hop.active = true;
  hopArrive();
  if (secret('hopIntro')) toast('A night-out regular! Tap his stall 3 times — he hops down the street and ends with ramen', true);
}
function hopArrive() {
  const i = hop.route[hop.k], q = queues[i];
  hop.need = HOP_TAPS; hop.left = HOP_TIME; hop.walk = null;
  const c = newCustomer(i, 0); c.hashigo = true; c.kind = 'cust_a'; c.flip = false;
  q.forEach(x => { if (x.slot === 0 && !x.leaving) x.slot = 3; });
  q.unshift(c); hop.cust = c;
}
function serveHop() {
  const i = hop.route[hop.k], fx = stallFx[i], last = hop.k === hop.route.length - 1;
  const c = hop.cust; hop.cust = null;
  if (c) { const k = queues[i].indexOf(c); if (k >= 0) queues[i].splice(k, 1); }
  unstepAside(i);
  if (!last) {
    const v = Math.max(5, baseIncome() * 3); earn(v);
    if (fx.box) floatText('+' + yen(v), fx.cx, fx.ftop, '#2ff3ff', 1.1);
    sfx.buy();
    const a = stallFx[i].box, b = stallFx[hop.route[hop.k + 1]].box;
    hop.k++; hop.need = 0;
    if (a && b) hop.walk = { x0: a.x + a.w / 2, x1: b.x + b.w / 2, y0: a.y + a.h * 1.04, y1: b.y + b.h * 1.04, h: Math.min(a.h, b.h) * 0.5, t: 0, dur: Math.min(1.6, 0.5 + Math.abs(b.x - a.x) / 500) };
    else hopArrive();
    return;
  }
  const v = Math.max(100, baseIncome() * 12 * hop.route.length) * (1 + 0.5 * perkLv('vip'));
  earn(v); S.stats.hashigo = (S.stats.hashigo || 0) + 1; S.nt.h++;
  toast('Shime ramen! The night out ends happy: +' + yen(v));
  if (fx.box) { floatText('+' + yen(v), fx.cx, fx.ftop, '#2ff3ff', 1.6); coinBurst(fx.cx, fx.box.y + fx.box.h * 0.8, 8); }
  sfx.critic(); if (c) { queues[i].push(c); leaveCustomer(c, true); }
  hop.active = false; hop.next = nextHop();
}
function missHop() {
  const i = hop.route[hop.k];
  if (hop.cust) leaveCustomer(hop.cust, false);
  unstepAside(i); hop.active = false; hop.cust = null; hop.walk = null; hop.next = nextHop();
}
function stepHop(dt, paused) {
  if (paused) { if (!hop.active) hop.next = Math.max(hop.next, perfNow() + 5e3); return; }
  if (!hop.active) {
    if (perfNow() > hop.next && !critic.active && S.stats.taps > 3 && !TRAILER && extrasOn() && S.stalls.filter(x => x.n > 0).length >= 2) spawnHop();
    return;
  }
  if (hop.walk) { hop.walk.t += dt; if (hop.walk.t >= hop.walk.dur) hopArrive(); return; }
  hop.left -= dt; if (hop.left <= 0) missHop();
}
function drawHopWalker(t) {
  const w = hop.walk; if (!w) return;
  const p = Math.min(1, w.t / w.dur), e = p * p * (3 - 2 * p);
  const x = w.x0 + (w.x1 - w.x0) * e, y = w.y0 + (w.y1 - w.y0) * e - Math.abs(Math.sin(p * Math.PI * 5)) * 6;
  const im = (TINTS.cust_a && TINTS.cust_a[1]) || ART.cust_a; if (!im) return;
  const ch = w.h, cw = ch * im.width / im.height;
  ctx.save(); ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(x, w.y0 + (w.y1 - w.y0) * e, ch * 0.22, ch * 0.05, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(47,243,255,0.2)'; ctx.beginPath(); ctx.ellipse(x, y - ch * 0.5, cw * 0.62, ch * 0.56, 0, 0, 7); ctx.fill();
  ctx.translate(x, y); if (w.x1 < w.x0) ctx.scale(-1, 1); ctx.drawImage(im, -cw / 2, -ch, cw, ch); ctx.restore();
}
function drawHopBadge(i, t) { // replaces the stall's TAP! hint while he waits here
  const fx = stallFx[i], r = fx.box; if (!r) return;
  const fs = Math.max(16, Math.round(r.w * 0.095)), y = r.y + r.h * 0.3, a = 0.85 + Math.sin(t * 8) * 0.15;
  const dots = '●'.repeat(HOP_TAPS - hop.need) + '○'.repeat(hop.need), txt = r.w < 140 ? dots : 'HOP ' + (hop.k + 1) + '/' + hop.route.length + '  ' + dots; // small stalls: dots only
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '900 ' + fs + 'px system-ui, sans-serif';
  const tw = ctx.measureText(txt).width + fs * 1.2, x0 = fx.cx - tw / 2, h = fs * 1.7;
  ctx.fillStyle = 'rgba(0,14,22,0.88)'; roundRect(x0, y - h / 2, tw, h, h / 2); ctx.fill();
  ctx.strokeStyle = 'rgba(47,243,255,' + a + ')'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#2ff3ff'; ctx.fillText(txt, fx.cx, y + 1);
  const bw = tw - h * 0.6; // time left
  ctx.fillStyle = 'rgba(47,243,255,0.25)'; ctx.fillRect(fx.cx - bw / 2, y + h / 2 + 3, bw, 4);
  ctx.fillStyle = '#2ff3ff'; ctx.fillRect(fx.cx - bw / 2, y + h / 2 + 3, bw * Math.max(0, hop.left / HOP_TIME), 4);
  ctx.restore();
}
function drawHopPath(t) { // glowing footsteps on the wet street to the next stops; a ring where the night ends
  if (!hop.active) return;
  const pts = [];
  if (hop.walk) { const w = hop.walk, p = Math.min(1, w.t / w.dur), e = p * p * (3 - 2 * p); pts.push([w.x0 + (w.x1 - w.x0) * e, w.y0 + (w.y1 - w.y0) * e - 8]); }
  for (let k = hop.k; k < hop.route.length; k++) { const r = stallFx[hop.route[k]].box; if (r) pts.push([r.x + r.w / 2, r.y + r.h * 1.04 - 8]); }
  ctx.save(); ctx.fillStyle = '#2ff3ff'; ctx.shadowColor = '#2ff3ff'; ctx.shadowBlur = 8;
  for (let k = 0; k + 1 < pts.length; k++) {
    const [x0, y0] = pts[k], [x1, y1] = pts[k + 1], d = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.floor(d / 22));
    for (let j = 1; j < n; j++) {
      const p = j / n; ctx.globalAlpha = 0.45 + 0.45 * Math.max(0, Math.sin(j * 0.9 - t * 6));
      ctx.beginPath(); ctx.ellipse(x0 + (x1 - x0) * p, y0 + (y1 - y0) * p + (j % 2 ? 3 : -3), 6, 3, 0, 0, 7); ctx.fill();
    }
  }
  const last = stallFx[hop.route[hop.route.length - 1]].box;
  if (last && (hop.k < hop.route.length - 1 || hop.walk)) {
    const cx = last.x + last.w / 2, cy = last.y + last.h * 1.04 - 8;
    ctx.globalAlpha = 0.5 + Math.sin(t * 4) * 0.25; ctx.strokeStyle = '#2ff3ff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(cx, cy, last.w * 0.22, last.w * 0.05, 0, 0, 7); ctx.stroke();
  }
  ctx.restore();
}
// ---------- Golden lantern: floats across the sky now and then; tap it for a surprise ----------
const lantern = { active: false, x: 0, y: 0, y0: 0, vx: 0, t: 0, life: 11, next: perfNow() + 45e3, frenzyUntil: 0, speedUntil: 0 };
const nextLantern = () => perfNow() + (120e3 + Math.random() * 180e3) / (1 + perkLv('lantern'));
const lanternR = () => Math.max(24, Math.min(area.w, area.h) * 0.05);
function spawnLantern() {
  const fromLeft = Math.random() < 0.5;
  lantern.active = true; lantern.t = 0; lantern.rainbow = S.stats.lanterns >= 3 && Math.random() < 0.06;
  lantern.x = fromLeft ? area.x - 40 : area.x + area.w + 40;
  lantern.vx = (fromLeft ? 1 : -1) * (area.w + 80) / lantern.life;
  const tops = stallFx.filter(f => f.box).map(f => f.ftop || f.box.y), hi = tops.length ? Math.min(...tops) - 60 - lanternR() : area.y + area.h * 0.3;
  lantern.y0 = lantern.y = Math.max(area.y + 100, Math.min(area.y + area.h * 0.22, hi)) + Math.random() * 16; // above the words over the signs
  sfx.lantern(0);
}
function catchLantern() {
  lantern.active = false; lantern.next = nextLantern(); S.stats.lanterns++;
  const x = lantern.x, y = lantern.y, r = Math.random();
  audioInit(); lastInput = perfNow(); sparks(x, y, '#ffd35a', 26); sfx.lantern(1);
  if (lantern.rainbow) {
    lantern.rainbowUntil = perfNow() + 7e3; lantern.frenzyUntil = 0; secret('rainbow');
    ['#ff3fa4', '#ffa02e', '#ffd23a', '#7be36b', '#2ff3ff', '#a36bff'].forEach(c => sparks(x, y, c, 8));
    toast('RAINBOW LANTERN! All income x77 for 7s');
  } else if (r < 0.45 || baseIncome() < 1) {
    const v = Math.max(100, baseIncome() * 30);
    earn(v); floatText('+' + yen(v), x, y - 30, '#ffd35a', 1.8); coinBurst(x, y, 14); toast('Golden lantern! +' + yen(v));
  } else if (r < 0.8) {
    lantern.frenzyUntil = perfNow() + 20e3; toast('Lantern Frenzy! All income x3 for 20s');
  } else {
    lantern.speedUntil = perfNow() + 15e3; toast('Kitchen Rush! Everything cooks 5x faster for 15s');
  }
  save();
}
// ---------- Rare dish drops ----------
const dish = { next: perfNow() + 60e3 };
const nextDish = () => perfNow() + 90e3 + Math.random() * 90e3;
function dropDish() {
  dish.next = nextDish();
  const live = S.stalls.map((st, i) => st.n > 0 && (st.run || st.cook) ? i : -1).filter(i => i >= 0);
  const pool = DISHES.filter(d => live.includes(d.stall) && !S.dishes.includes(d.id));
  if (!pool.length) return;
  let roll = Math.random() * pool.reduce((a, d) => a + RARITY[d.rar].w, 0), d = pool[0];
  for (const x of pool) { roll -= RARITY[x.rar].w; if (roll <= 0) { d = x; break; } }
  S.dishes.push(d.id); save();
  const fx = stallFx[d.stall], R = RARITY[d.rar], k = S.dishes.filter(id => +id.split('_')[0] === d.stall).length;
  if (fx.box) { floatText('\u2605 ' + d.name, fx.cx, fx.ftop, R.col, d.rar === 'l' ? 1.7 : 1.35); sparks(fx.cx, fx.top + fx.box.h * 0.4, R.col, d.rar === 'l' ? 30 : 14); fx.open = 1; }
  sfx.trophy(); dirty = true;
  toast(R.name + ' dish found: ' + d.name + '! ' + STALLS[d.stall].name + (k >= 3 ? ' set complete: profit x2!' : ' profit +25%'));
  if (curTab === 'trophies') buildTrophies();
}
// ---------- The lucky black cat (hidden): naps by a front stall now and then ----------
const cat = { active: false, stall: -1, t: 0, next: perfNow() + 180e3 };
const nextCat = () => perfNow() + 150e3 + Math.random() * 210e3;
function catPos() { const r = stallFx[cat.stall].box; if (!r) return null; const sz = r.h * 0.2; return { x: r.x + r.w * 0.93, y: r.y + r.h * 1.02, sz }; }
function spawnCat() {
  cat.next = nextCat();
  const front = [0, 1, 2, 3].filter(i => S.stalls[i].n > 0); if (!front.length || Math.random() < 0.35) return;
  cat.active = true; cat.t = 0; cat.stall = front[Math.floor(Math.random() * front.length)];
}
function petCat() {
  const p = catPos(); cat.active = false; cat.next = nextCat();
  const v = Math.max(200, baseIncome() * 60); earn(v); lastInput = perfNow();
  if (p) { floatText('NYA! +' + yen(v), p.x, p.y - p.sz * 1.6, '#ffd35a', 1.5); coinBurst(p.x, p.y - p.sz, 12); sparks(p.x, p.y - p.sz, '#ffd35a', 16); }
  sfx.lantern(1); secret('cat'); toast('The lucky cat purrs. +' + yen(v)); save();
}
let comboMaxT = 0, signTaps = 0, signLast = 0, keyBuf = '', zenT = 0, zenMark = -1, nightT = 0, isNight = false;
function resetRuntime() { // things that live outside the save
  cat.active = false; dish.next = nextDish(); comboMaxT = 0; keyBuf = ''; signTaps = 0; zenT = 0;
  lantern.active = false; lantern.frenzyUntil = 0; lantern.speedUntil = 0; lantern.rainbowUntil = 0; lantern.next = nextLantern();
  critic.active = false; critic.cust = null; critic.rushUntil = 0; critic.next = nextCritic();
  hop.active = false; hop.cust = null; hop.walk = null; hop.next = perfNow() + 20e3;
  combo.n = 0; queues.forEach(q => q.length = 0); smooth.fill(null); stallFx.forEach(f => f.box = null);
}

// ---------- Actions ----------
let lastInput = 0;
function tapStall(i, x, y) {
  const st = S.stalls[i];
  if (st.n <= 0) return;
  audioInit(); lastInput = perfNow();
  S.stats.taps++;
  const now = perfNow();
  combo.n = now - combo.last < 700 + 300 * perkLv('tap') ? Math.min(COMBO_MAX, combo.n + 1) : Math.max(1, combo.n * 0.5);
  combo.last = now; S.stats.bestCombo = Math.max(S.stats.bestCombo, Math.floor(combo.n));
  if (!st.run && !st.cook) { st.run = true; st.prog = 0; st.tapCarry = 0; }
  const push = tapPush(cycleTime(i)); st.prog += push; st.tapCarry = (st.tapCarry || 0) + push; // a tap always pushes the pot forward
  const fx = stallFx[i]; fx.pulse = 1; fx.ring = 1;
  if (x !== undefined) sparks(x, y, STALLS[i].color, 5);
  sfx.tap();
  if (critic.active && critic.stall === i) {
    critic.need--; if (critic.cust) critic.cust.hop = 1;
    if (critic.need <= 0) serveCritic();
  }
  if (hop.active && !hop.walk && hop.route[hop.k] === i) {
    hop.need--; if (hop.cust) hop.cust.hop = 1;
    if (hop.need <= 0) serveHop();
  }
}
function buyStall(i) {
  const k = buyAmount(i), c = costFor(i, k);
  audioInit(); lastInput = perfNow();
  if (S.money < c) { sfx.no(); return false; }
  const lv0 = streetLevel();
  S.money -= c; S.stalls[i].n += k; S.stats.buys += k; sfx.buy(); saveSoon();
  const fx = stallFx[i]; fx.pulse = 1;
  if (S.stalls[i].n === k) { toast(STALLS[i].name + ' is open!'); fx.open = 1; if (fx.box) coinBurst(fx.cx, fx.top + fx.box.h * 0.4, 10); }
  const sp = SPEED_AT.find(t => S.stalls[i].n >= t && S.stalls[i].n - k < t);
  if (sp) { toast(STALLS[i].name + ': ' + sp + ' owned — cooking speed x2!'); fx.open = 1; if (fx.box) { floatText('SPEED x2!', fx.cx, fx.ftop, '#7dffb0', 1.5); sparks(fx.cx, fx.top + fx.box.h * 0.4, STALLS[i].color, 18); } }
  const lv1 = streetLevel();
  if (lv1 > lv0) {
    toast('Street milestone! Every stall owns ' + STREET_AT[lv1 - 1] + ' — all profit x2!'); sfx.critic();
    floatText('ALL PROFIT x2', area.x + area.w / 2, area.y + area.h * 0.35, '#ffd35a', 2.2);
    STALLS.forEach((s, j) => { const f = stallFx[j]; f.open = 1; if (f.box) sparks(f.cx, f.top + f.box.h * 0.4, s.color, 10); });
  }
  dirty = true;
  return true;
}
function openLot(i) {
  // buying from the street always opens exactly one
  const keep = S.buyMode; S.buyMode = '1'; const ok = buyStall(i); S.buyMode = keep;
  if (!ok) toast('Need ' + yen(costFor(i, 1)) + ' to open the ' + STALLS[i].name);
}
function hireCook(i) {
  const st = S.stalls[i];
  audioInit(); lastInput = perfNow();
  if (st.cook || st.n <= 0 || S.money < cookCost(i)) return;
  S.money -= cookCost(i); st.cook = true; st.run = true; sfx.claim(); toast('Cook hired! ' + STALLS[i].name + ' now runs by itself.'); dirty = true; save();
}
function buyUpgrade(id) {
  const u = UPGRADES.find(x => x.id === id);
  audioInit(); lastInput = perfNow();
  if (!u || S.ups.includes(id) || S.money < u.cost) return;
  S.money -= u.cost; S.ups.push(id); sfx.claim(); toast(u.name + ': ' + u.desc); dirty = true; save();
}
function moveDistrict() {
  const g = fameGain();
  if (g < MIN_MOVE) return;
  const keep = { fame: S.fame + g, district: S.district + 1, allEarned: S.allEarned, stats: S.stats, daily: S.daily,
    streak: S.streak, lastDay: S.lastDay, nt: S.nt, mute: S.mute, music: S.music, buyMode: S.buyMode, goal: S.goal, boostUntil: S.boostUntil,
    perks: S.perks, ach: S.ach, dishes: S.dishes, flags: S.flags, perkPend: 0, perkOffer: null };
  const offer = S.perkOffer || rollPerks();
  if (offer.length) { keep.perkOffer = offer; keep.perkPend = (S.perkPend || 0) + 1; }
  S = Object.assign(freshState(), keep);
  applyHeadStart(); resetRuntime();
  sfx.critic(); dirty = true; buildStallRows(); buildBg(); save();
  showModal('Welcome to District ' + S.district, '<p>Your Street Fame is now <b>' + S.fame + '</b>.</p><div class="amt">+' + Math.round(S.fame * fameBonus() * 100) + '% income</div>' + perkChoicesHtml(), 'Decide later');
  $('mBody').onclick = e => { const id = e.target.dataset && e.target.dataset.perk; if (!id) return; pickPerk(id); $('mOk').click(); };
}

// ---------- Simulation ----------
function step(dt) {
  const gm = globalMult();
  STALLS.forEach((_, i) => {
    const st = S.stalls[i];
    if (st.n <= 0 || !st.run) return;
    const ct = cycleTime(i);
    st.prog += dt / ct;
    if (st.prog >= 1) {
      let cycles = st.cook ? Math.floor(st.prog) : 1;
      if (st.cook) st.prog -= cycles;
      else { // without a cook a stall stops after the order; taps beyond one cycle carry over
        const extra = Math.min(0.99, Math.max(0, (st.tapCarry || 0) - 1));
        st.tapCarry = extra; st.prog = extra; if (extra <= 0) { st.run = false; st.prog = 0; }
      }
      const v = cycleRev(i, gm) * cycles;
      earn(v); S.stats.cycles += cycles; S.nt.e += v;
      served(i, v);
    }
  });
  S.stats.playSec += dt;
  if (combo.n > 0 && perfNow() - combo.last > 1200 * (1 + perkLv('tap'))) combo.n = Math.max(0, combo.n - dt * 12);
  const paused = !TRAILER && !document.getElementById('modal').classList.contains('hidden');
  if (paused) { if (!critic.active) critic.next = Math.max(critic.next, perfNow() + 5e3); }
  else if (critic.active) { critic.left -= dt; if (critic.left <= 0) missCritic(); }
  else if (perfNow() > critic.next && S.stats.taps > 3 && !TRAILER && extrasOn() && !hop.active) spawnCritic();
  if (!TRAILER) { stepHop(dt, paused); stepNight(dt, paused); }
  if (lantern.active) {
    if (!paused) { lantern.t += dt; lantern.x += lantern.vx * dt; lantern.y = lantern.y0 + Math.sin(lantern.t * 1.6) * 14; if (lantern.t > lantern.life) { lantern.active = false; lantern.next = nextLantern(); } }
  } else if (paused) lantern.next = Math.max(lantern.next, perfNow() + 5e3);
  else if (perfNow() > lantern.next && S.stats.taps > 3 && !TRAILER && extrasOn()) spawnLantern();
  if (TRAILER) return;
  if (paused) { dish.next = Math.max(dish.next, perfNow() + 3e3); cat.next = Math.max(cat.next, perfNow() + 5e3); return; }
  if (perfNow() > dish.next && S.stats.taps > 3 && extrasOn()) dropDish();
  if (cat.active) { cat.t += dt; if (cat.t > 14 || S.stalls[cat.stall].n <= 0) { cat.active = false; } }
  else if (perfNow() > cat.next && S.stats.taps > 3 && extrasOn()) spawnCat();
  if (lastInput !== zenMark) { zenMark = lastInput; zenT = 0; }
  if (S.stats.taps > 3 && !document.hidden) { zenT += dt; if (zenT >= 300) secret('zen'); }
  if (isNight) { nightT += dt; if (nightT >= 30) secret('night'); }
  comboMaxT = combo.n >= COMBO_MAX ? comboMaxT + dt : 0;
  if (comboMaxT >= 20) secret('master');
}

function offlineCatchUp() {
  const away = (Date.now() - S.lastSave) / 1000;
  if (away < 1) return;
  const capped = Math.min(away, offlineCapH() * 3600);
  const v = incomePerSec(true, permMult(), true) * capped * (1 + perkLv('night'));
  if (v > 0) earn(v);
  save(); // marks this time as paid, so a crash before the next autosave can't pay it twice
  if (away < 60) return;
  S.stalls.forEach(st => { if (!st.cook) { st.run = false; st.prog = 0; } });
  if (v <= 0) return;
  showModal('Welcome back!', '<p>Your cooks kept the street running for ' + fmtTime(capped) +
    (away > capped ? ' (cap ' + offlineCapH() + 'h)' : '') + '.</p><div class="amt">+' + yen(v) + '</div>' +
    (offlineCapH() < 24 ? '<p><small>Buy Night Shift upgrades to earn for longer while away.</small></p>' : ''), 'Collect');
}

// ---------- Canvas: the street ----------
const cv = document.getElementById('street'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
const area = { x: 0, y: 0, w: 0, h: 0 };
let bgCanvas = null, rain = [], floats = [], coins = [], parts = [], groundY = 0;
const stallFx = STALLS.map(() => ({ pulse: 0, ring: 0, open: 0, steam: 0, acc: 0, lastFloat: 0, lastCash: 0, cx: 0, top: 0, box: null, spawn: 1 }));
const queues = STALLS.map(() => []);
const panelEl = document.getElementById('panel'), goalEl = document.getElementById('goal');

function resize() {
  if (lantern.active) { lantern.active = false; lantern.next = perfNow() + 5e3; }
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  if (TRAILER) { DPR = 1; W = TW; H = TH; }
  W = Math.max(1, W); H = Math.max(1, H);
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  const pr = panelEl.getBoundingClientRect();
  if (TRAILER) { area.x = 0; area.y = 0; area.w = W; area.h = H; }
  else if (pr.top > 10) { area.x = 0; area.y = 0; area.w = W; area.h = pr.top; }
  else { area.x = 0; area.y = 0; area.w = W - pr.width; area.h = H; }
  area.w = Math.max(1, area.w); area.h = Math.max(1, area.h);
  measureUi();
  buildBg();
  rain = Array.from({ length: Math.round(area.w * area.h / 3500) }, () => ({ x: Math.random() * area.w, y: Math.random() * area.h, v: 550 + Math.random() * 400 }));
}

function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
const BG_SIGNS = ['夜市', 'ネオン', '屋台', '電気', '未来', '満腹', '湯気', '雨', '提灯', '食堂', '24時'];
const DISTRICT_TINT = ['#000000', '#3a0050', '#00304a', '#4a2000', '#003a20'];
function buildBg() {
  bgCanvas = document.createElement('canvas');
  bgCanvas.width = cv.width; bgCanvas.height = cv.height;
  const b = bgCanvas.getContext('2d'); b.scale(DPR, DPR);
  const { w, h } = area;
  const im = ART.bg;
  if (im) {
    // cover, anchored to the bottom so the sidewalk stays in view
    const sc = Math.max(w / im.width, h / im.height);
    const dw = im.width * sc, dh = im.height * sc, dx = (w - dw) / 2, dy = h - dh;
    b.filter = 'brightness(1.18) saturate(1.12)';
    b.drawImage(im, dx, dy, dw, dh); b.filter = 'none';
    groundY = dy + dh * 0.76;
    if (S.district > 1) { b.globalCompositeOperation = 'soft-light'; b.fillStyle = DISTRICT_TINT[(S.district - 1) % DISTRICT_TINT.length]; b.fillRect(0, 0, w, h); b.globalCompositeOperation = 'source-over'; }
    // gentle darkening at the very top so the money stays readable
    const tg = b.createLinearGradient(0, 0, 0, h * 0.25); tg.addColorStop(0, 'rgba(5,2,15,0.55)'); tg.addColorStop(1, 'rgba(5,2,15,0)');
    b.fillStyle = tg; b.fillRect(0, 0, w, h * 0.25);
    return;
  }
  // fallback: drawn skyline
  const sky = b.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0d0620'); sky.addColorStop(0.55, '#2a1050'); sky.addColorStop(1, '#3b1448');
  b.fillStyle = sky; b.fillRect(0, 0, w, h);
  const r = rng(7 + S.district);
  for (let layer = 0; layer < 2; layer++) {
    let x = -10;
    while (x < w) {
      const bw = 30 + r() * 70, bh = h * (0.25 + r() * 0.35) * (layer ? 0.8 : 1);
      const top = h * 0.58 - bh;
      b.fillStyle = layer ? '#1c0d33' : '#140826'; b.fillRect(x, top, bw, bh + h);
      for (let wy = top + 6; wy < h * 0.56; wy += 9) for (let wx = x + 4; wx < x + bw - 4; wx += 8)
        if (r() < 0.22) { b.fillStyle = r() < 0.5 ? 'rgba(255,180,90,0.55)' : 'rgba(120,220,255,0.4)'; b.fillRect(wx, wy, 3, 4); }
      if (r() < 0.45 && layer) {
        const txt = BG_SIGNS[Math.floor(r() * BG_SIGNS.length)], col = ['#ff3fa4', '#2ff3ff', '#ffd35a', '#9b5cff'][Math.floor(r() * 4)];
        const fs = Math.max(10, Math.min(18, bw / 3)), sx = x + bw / 2, sy = top + 14;
        b.save(); b.shadowColor = col; b.shadowBlur = 12; b.fillStyle = col; b.font = '800 ' + fs + 'px sans-serif'; b.textAlign = 'center';
        [...txt].forEach((ch, k) => b.fillText(ch, sx, sy + k * (fs + 2) + fs)); b.restore();
      }
      x += bw + 2;
    }
  }
  const g = b.createLinearGradient(0, h * 0.58, 0, h);
  g.addColorStop(0, '#2a1440'); g.addColorStop(1, '#120820');
  b.fillStyle = g; b.fillRect(0, h * 0.58, w, h);
  groundY = h * 0.58;
}

// DOM positions the canvas needs, read once per resize (not every frame)
const UI = { portrait: false, goalTop: 0, money: { x: 0, y: 0 } };
function measureUi() {
  UI.portrait = !TRAILER && area.w === W && (panelEl.getBoundingClientRect().top > 10 || (document.body.classList.contains('nopanel') && H >= W));
  UI.goalTop = goalEl.classList.contains('hidden') ? area.y + area.h : goalEl.getBoundingClientRect().top;
  const m = document.getElementById('money').getBoundingClientRect(); UI.money = { x: m.left + m.width / 2, y: m.top + m.height / 2 };
}
function slotTarget(i) {
  // only owned stalls + the next lot are on the street; they get bigger when there are few
  const { x, y, w, h } = area;
  const portrait = UI.portrait;
  // sizes never depend on whether the goal card / list are up yet, so nothing jumps when they appear
  const goalTop = goalEl.classList.contains('hidden') ? H - 96 : UI.goalTop;
  const streetW = TRAILER || portrait || !document.body.classList.contains('nopanel') ? w : W - Math.min(400, Math.max(250, W * 0.27));
  let bottom = TRAILER ? y + h * 0.93 : Math.min(y + h - 16, goalTop - 34) - (portrait ? (streetUiOn() ? 96 : 0) : 26);
  const top = y + (portrait ? 60 : 90);
  const usable = Math.max(80, bottom - top);
  const lot = lotShown() ? nextLot() : -1;
  let v = 0; S.stalls.forEach((st, k) => { if (st.n > 0 || k === lot) v = Math.max(v, k + 1); });
  v = Math.max(1, v);
  const frontN = Math.min(v, 4), backN = Math.max(0, v - 4);
  const front = i < 4;
  const cols = frontN < 2 && lot < 0 ? (portrait ? 1.6 : 2.2) : 4; // the first stall alone is big; from the first lot on, 4 fixed slots for good
  const fw = Math.min(streetW / (cols + 0.1), usable * (backN ? 0.55 : 0.75));
  const sw = front ? fw : fw * 0.72, sh = sw;
  const n = front ? (cols >= 4 ? 4 : frontN) : backN, col = front ? i : i - 4;
  const gap = Math.max(0, Math.min(sw * 0.25, (streetW - n * sw) / (n + 1)));
  const rowW = n * sw + (n - 1) * gap, sx = x + (streetW - rowW) / 2 + col * (sw + gap);
  const backBase = Math.max(top + sh, Math.min(groundY + sw * 0.08, bottom - fw * 0.55));
  const base = front ? bottom : backBase;
  return { x: sx, y: base - sh, w: Math.max(1, sw), h: Math.max(1, sh) };
}
const smooth = STALLS.map(() => null);
function slotRect(i) {
  // ease towards the target so the street re-arranges smoothly when a lot opens
  const t = slotTarget(i), c = smooth[i];
  if (!c) { smooth[i] = { ...t }; return smooth[i]; }
  for (const k of ['x', 'y', 'w', 'h']) c[k] += (t[k] - c[k]) * 0.12;
  if (Math.abs(t.x - c.x) + Math.abs(t.w - c.w) < 0.5) Object.assign(c, t);
  return c;
}
window.addEventListener('resize', () => smooth.fill(null));

// customers
let custSeq = 0;
function newCustomer(i, slot, vip = false) {
  const near = queues[i].filter(c => !c.leaving && !c.vip), na = near.filter(c => c.kind === 'cust_a').length, nb = near.length - na;
  const kind = vip ? 'cust_vip' : na === nb ? (Math.random() < 0.5 ? 'cust_a' : 'cust_b') : na < nb ? 'cust_a' : 'cust_b';
  const taken = near.filter(c => c.kind === kind).map(c => c.v), free = [0, 1, 2].filter(k => !taken.includes(k));
  const v = free.length ? free[Math.floor(Math.random() * free.length)] : Math.floor(Math.random() * 3);
  return { i, slot, vip, kind, v, sc: 0.92 + Math.random() * 0.12, flip: Math.random() < 0.5, a: 0, leaving: false, happy: false, t: 0, dx: 0, dy: 0, hop: 0, id: custSeq++,
    tint: ['#ff3fa4', '#2ff3ff', '#ffd35a', '#9b5cff', '#5cff8a'][Math.floor(Math.random() * 5)] };
}
function leaveCustomer(c, happy) {
  if (c.leaving) return;
  c.leaving = true; c.happy = happy; c.t = 0; c.dir = Math.random() < 0.5 ? -1 : 1;
}
function served(i, v) {
  const fx = stallFx[i], now = perfNow();
  fx.acc += v; fx.steam = 1;
  if (now - fx.lastFloat > 380 && fx.box) {
    floatText('+' + yen(fx.acc), fx.cx, fx.ftop, STALLS[i].color); fx.acc = 0; fx.lastFloat = now;
    // the customer at the counter takes the food and leaves
    const q = queues[i], c = q.find(x => !x.leaving && !x.vip && !x.hashigo && x.a > 0.6);
    if (c) leaveCustomer(c, true);
  }
  if (now - fx.lastCash > 160) { fx.lastCash = now; sfx.cash(); }
}
function updateCustomers(dt) {
  STALLS.forEach((s, i) => {
    const q = queues[i], st = S.stalls[i];
    for (const c of q) {
      if (c.leaving) { c.t += dt; c.dx += c.dir * dt * 90; c.dy += dt * 30; c.a = Math.max(0, 1 - c.t / 0.9); }
      else c.a = Math.min(1, c.a + dt * 2.5);
      c.hop = Math.max(0, c.hop - dt * 4);
    }
    for (let k = q.length - 1; k >= 0; k--) if (q[k].leaving && q[k].a <= 0) q.splice(k, 1);
    if (st.n <= 0) return;
    const fx = stallFx[i];
    const want = st.run || st.cook ? 3 : 2;
    const waiting = q.filter(c => !c.leaving && !c.vip && !c.hashigo);
    fx.spawn -= dt;
    if (waiting.length < want && fx.spawn <= 0) {
      const used = new Set(q.filter(c => !c.leaving).map(c => c.slot));
      const slot = [0, 1, 2].find(k => !used.has(k));
      if (slot !== undefined) q.push(newCustomer(i, slot));
      fx.spawn = 0.6 + Math.random() * 1.6;
    }
  });
}
const SLOT_X = [0, -0.3, 0.3, 0.42];
function drawCustomer(c, r) {
  const im = (TINTS[c.kind] && TINTS[c.kind][c.v]) || ART[c.kind];
  const ch = r.h * (c.vip ? 0.56 : 0.5 * (c.sc || 1)), cx = r.x + r.w * (0.5 + SLOT_X[c.slot] * 0.9) + c.dx, base = r.y + r.h * 1.04 + c.dy - c.hop * 10;
  ctx.save(); ctx.globalAlpha = c.a;
  // shadow on the wet street
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(cx, r.y + r.h * 1.04 + c.dy, ch * 0.22, ch * 0.05, 0, 0, 7); ctx.fill();
  if (im) {
    const cw = ch * im.width / im.height;
    ctx.translate(cx, base); if (c.flip) ctx.scale(-1, 1);
    if (c.hashigo) { ctx.fillStyle = 'rgba(47,243,255,0.12)'; ctx.beginPath(); ctx.ellipse(0, -ch * 0.5, cw * 0.62, ch * 0.56, 0, 0, 7); ctx.fill(); }
    if (c.vip) { ctx.fillStyle = 'rgba(255,211,90,0.22)'; ctx.beginPath(); ctx.ellipse(0, -ch * 0.5, cw * 0.62, ch * 0.56, 0, 0, 7); ctx.fill(); }
    ctx.drawImage(im, -cw / 2, -ch, cw, ch);
  } else {
    // fallback silhouette with umbrella
    const s = ch / 60;
    ctx.translate(cx, base);
    ctx.fillStyle = '#0b0614';
    ctx.beginPath(); ctx.arc(0, -46 * s, 7 * s, 0, 7); ctx.fill();
    ctx.fillRect(-8 * s, -40 * s, 16 * s, 28 * s); ctx.fillRect(-7 * s, -12 * s, 5 * s, 12 * s); ctx.fillRect(2 * s, -12 * s, 5 * s, 12 * s);
    const col = c.vip ? '#ffd35a' : c.tint;
    ctx.strokeStyle = col; ctx.shadowColor = col; ctx.shadowBlur = c.vip ? 20 : 8; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(-4 * s, -52 * s, 18 * s, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
  }
  ctx.restore();
  if (c.leaving && c.happy && c.a > 0.2) { // food in hand
    ctx.save(); ctx.globalAlpha = c.a; const ic = ART['icon_' + artId(STALLS[c.i])], isz = ch * 0.34;
    if (ic) ctx.drawImage(ic, cx - isz / 2, base - ch * 1.05 - isz / 2, isz, isz);
    else { ctx.font = Math.round(ch * 0.22) + 'px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(STALLS[c.i].icon, cx, base - ch * 1.02); }
    ctx.restore();
  }
}

function drawStall(i, t) {
  const s = STALLS[i], st = S.stalls[i], fx = stallFx[i], r = slotRect(i);
  fx.box = r; fx.cx = r.x + r.w / 2; fx.top = r.y;
  const pulse = fx.pulse; fx.pulse = Math.max(0, fx.pulse - 0.06);
  const pop = fx.open; fx.open = Math.max(0, fx.open - 0.02);
  const sc = 1 + pulse * 0.035 + Math.sin(pop * Math.PI) * 0.12;
  const name = 'stall_' + artId(s), im = ART[name];
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.ellipse(fx.cx, r.y + r.h * 0.97, r.w * 0.45, r.h * 0.05, 0, 0, 7); ctx.fill();
  ctx.save();
  ctx.translate(fx.cx, r.y + r.h); ctx.scale(sc, sc);
  const tier = st.n >= 300 ? 3 : st.n >= 100 ? 2 : st.n >= 25 ? 1 : 0;
  if (im) {
    const ih = r.h, iw = ih * im.width / im.height;
    const gl = GLOW[name];
    if (gl) { // neon halo, stronger as the stall grows
      ctx.globalAlpha = 0.35 + tier * 0.15 + (st.run ? 0.1 : 0) + Math.sin(t * 3 + i) * 0.05;
      const k = ih / im.height / gl.sc;
      ctx.drawImage(gl.c, -iw / 2 - gl.pad * k, -ih - gl.pad * k, gl.c.width * k, gl.c.height * k);
      ctx.globalAlpha = 1;
    }
    // wet-street reflection (front row)
    if (i < 4) { ctx.save(); ctx.scale(1, -0.35); ctx.globalAlpha = 0.16; ctx.drawImage(im, -iw / 2, -ih * 0.1, iw, ih); ctx.restore(); }
    ctx.drawImage(im, -iw / 2, -ih, iw, ih);
  } else {
    drawCartShape(s, t, i, r.w, r.h);
  }
  ctx.restore();
  // steam from the counter while cooking
  if (st.run || fx.steam > 0) {
    fx.steamAcc = (fx.steamAcc || 0) + DT_NOW * 12;
    if (fx.steamAcc >= 1 && parts.length < 160) { fx.steamAcc = 0; parts.push({ x: fx.cx + (Math.random() - 0.5) * r.w * 0.3, y: r.y + r.h * 0.42, vx: (Math.random() - 0.5) * 10, vy: -25 - Math.random() * 20, a: 0.35, r: r.w * 0.03, steam: true }); }
    fx.steam = Math.max(0, fx.steam - 0.02);
  }
  // floating neon sign
  const fs = Math.max(12, Math.round(r.w * 0.11));
  const sg = signSprite(i, fs), sy = r.y - fs * 0.2 + Math.sin(t * 1.5 + i) * 2;
  ctx.globalAlpha = Math.sin(t * 13 + i * 3) > 0.985 && Math.sin(t * 0.6 + i * 2) > 0.7 ? 0.45 : 1; // a rare neon flicker, not a dim sign
  ctx.drawImage(sg.c, fx.cx - sg.w / 2, sy - sg.h / 2, sg.w, sg.h); ctx.globalAlpha = 1;
  fx.ftop = r.y - fs * 1.2 - 8; // floating words start above the sign, never on it
  const tw0 = sg.w - 32, th0 = fs * 1.44;
  [['_a', '#ffd35a'], ['_b', '#2ff3ff']].forEach(([k, col], m) => { // bought sign upgrades show on the street
    if (!S.ups.includes(s.id + k)) return;
    ctx.save(); ctx.strokeStyle = col; ctx.globalAlpha = 0.7 + Math.sin(t * 3 + m) * 0.3; ctx.lineWidth = 2.5; ctx.shadowColor = col; ctx.shadowBlur = 10;
    const g = 4 + m * 5; roundRect(fx.cx - tw0 / 2 - g, sy - th0 / 2 - g, tw0 + g * 2, th0 + g * 2, th0 / 2 + g); ctx.stroke(); ctx.restore();
  });
  // count badge + progress (the street card carries the count while it is up; the cooking bar stays)
  if (streetUiOn()) {
    const p = st.run ? (cycleTime(i) < 0.15 ? 1 : Math.min(1, st.prog)) : 0;
    if (p > 0) { const bw = r.w * 0.5, by = r.y + r.h - 9; ctx.fillStyle = 'rgba(8,4,16,0.8)'; roundRect(fx.cx - bw / 2, by, bw, 6, 3); ctx.fill(); ctx.fillStyle = s.color; ctx.fillRect(fx.cx - bw / 2 + 1, by + 1, (bw - 2) * p, 4); }
    return;
  }
  const by = r.y + r.h + 6, bw = Math.max(64, r.w * 0.55);
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const p = st.run ? (cycleTime(i) < 0.15 ? 1 : Math.min(1, st.prog)) : 0;
  ctx.fillStyle = 'rgba(8,4,16,0.8)'; roundRect(fx.cx - bw / 2, by, bw, 18, 9); ctx.fill();
  ctx.save(); roundRect(fx.cx - bw / 2, by, bw, 18, 9); ctx.clip();
  ctx.fillStyle = s.color; ctx.globalAlpha = 0.85; ctx.fillRect(fx.cx - bw / 2, by, bw * p, 18); ctx.restore();
  ctx.font = '800 14px system-ui, sans-serif'; ctx.fillStyle = '#fff';
  ctx.fillText((st.cook ? 'AUTO · ' : '') + 'x' + st.n, fx.cx, by + 9.5);
  ctx.restore();
}
const SIGNS = {};
function signSprite(i, fs) { // neon sign plate drawn once per size (shadowBlur every frame is slow on phones)
  const key = i + ':' + fs + ':' + DPR; if (SIGNS[key]) return SIGNS[key];
  const s = STALLS[i], c = document.createElement('canvas'), g = c.getContext('2d');
  const font = '900 ' + fs + 'px "Hiragino Sans","Yu Gothic","Meiryo",sans-serif'; g.font = font;
  const tw = g.measureText(s.sign).width + fs * 0.9, th = fs * 1.44, pad = 16;
  const w = tw + pad * 2, h = th + pad * 2; c.width = Math.ceil(w * DPR); c.height = Math.ceil(h * DPR); g.scale(DPR, DPR);
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  const rr = (x, y, ww, hh, rad) => { g.beginPath(); g.moveTo(x + rad, y); g.arcTo(x + ww, y, x + ww, y + hh, rad); g.arcTo(x + ww, y + hh, x, y + hh, rad); g.arcTo(x, y + hh, x, y, rad); g.arcTo(x, y, x + ww, y, rad); g.closePath(); };
  g.fillStyle = 'rgba(10,5,20,0.82)'; rr(pad, pad, tw, th, fs * 0.3); g.fill();
  g.strokeStyle = s.color; g.lineWidth = 2; g.shadowColor = s.color; g.shadowBlur = 14; g.stroke(); g.shadowBlur = 0;
  g.fillStyle = '#fff'; g.fillText(s.sign, w / 2, h / 2 + 1);
  return (SIGNS[key] = { c, w, h });
}
function drawTapHint(i, t) { // drawn after the customers so nobody stands in front of it
  const st = S.stalls[i], fx = stallFx[i], r = fx.box; if (!r) return;
  if (!st.run && !st.cook && !(hop.active && !hop.walk && hop.route[hop.k] === i)) {
    const first = S.stats.taps === 0 && S.district === 1, txt = first ? 'TAP TO COOK' : 'TAP!';
    const a = 0.8 + Math.sin(t * 6) * 0.2, fs = Math.max(16, Math.round(r.w * (first ? 0.085 : 0.1))), y = r.y + r.h * 0.3;
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '900 ' + fs + 'px system-ui, sans-serif';
    const tw = ctx.measureText(txt).width + fs * 1.2;
    ctx.fillStyle = 'rgba(20,8,0,' + 0.7 * a + ')'; roundRect(fx.cx - tw / 2, y - fs * 0.85, tw, fs * 1.7, fs * 0.85); ctx.fill();
    ctx.strokeStyle = 'rgba(255,211,90,' + a + ')'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = 'rgba(255,225,120,' + a + ')'; ctx.fillText(txt, fx.cx, y + 1); ctx.restore();
  }
  if (fx.ring > 0) {
    ctx.strokeStyle = 'rgba(255,225,120,' + fx.ring + ')'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(fx.cx, r.y + r.h * 0.6, (1 - fx.ring) * r.w * 0.5 + 8, 0, 7); ctx.stroke(); fx.ring = Math.max(0, fx.ring - 0.06);
  }
}
function drawCartShape(s, t, i, w, h) {
  // fallback cart when the art is missing (origin = bottom centre)
  ctx.translate(-w / 2, -h);
  ctx.fillStyle = '#3a2030'; ctx.fillRect(w * 0.06, h * 0.55, w * 0.88, h * 0.38);
  ctx.strokeStyle = s.color; ctx.lineWidth = 2; ctx.shadowColor = s.color; ctx.shadowBlur = 10; ctx.strokeRect(w * 0.06, h * 0.55, w * 0.88, h * 0.38); ctx.shadowBlur = 0;
  ctx.fillStyle = '#5a3426'; ctx.fillRect(0, h * 0.53, w, h * 0.05);
  ctx.fillStyle = '#4b2e1e'; ctx.fillRect(w * 0.08, h * 0.2, w * 0.04, h * 0.35); ctx.fillRect(w * 0.88, h * 0.2, w * 0.04, h * 0.35);
  ctx.fillStyle = '#140c18'; ctx.strokeStyle = '#7a5442';
  [0.22, 0.78].forEach(px => { ctx.beginPath(); ctx.arc(w * px, h * 0.93, w * 0.08, 0, 7); ctx.fill(); ctx.stroke(); });
  for (let k = 0; k < 4; k++) { const nx = w * 0.12 + k * (w * 0.19); ctx.fillStyle = k % 2 ? s.color + 'cc' : s.color + '99'; ctx.fillRect(nx + 1, h * 0.24, w * 0.19 - 2, h * 0.16 + Math.sin(t * 2 + k) * 1.5); }
  ctx.fillStyle = 'rgba(255,200,130,0.3)'; ctx.fillRect(w * 0.12, h * 0.4, w * 0.76, h * 0.13);
  ctx.beginPath(); ctx.moveTo(-w * 0.04, h * 0.24); ctx.lineTo(w * 1.04, h * 0.24); ctx.lineTo(w * 0.9, h * 0.12); ctx.lineTo(w * 0.1, h * 0.12); ctx.closePath();
  ctx.fillStyle = '#2a1636'; ctx.fill(); ctx.strokeStyle = s.color; ctx.shadowColor = s.color; ctx.shadowBlur = 14; ctx.stroke(); ctx.shadowBlur = 0;
  ctx.fillStyle = '#fff3d6'; ctx.shadowColor = '#ffd08a'; ctx.shadowBlur = 14; ctx.beginPath(); ctx.ellipse(w * 0.96 + Math.sin(t * 1.6 + i) * 2, h * 0.34, w * 0.05, h * 0.06, 0, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
}
const frontCount = () => S.stalls.slice(0, 4).filter(x => x.n > 0).length;
function drawShadowSlot(i) { // a closed stall further down the street: just a dim shape
  const s = STALLS[i], k = 'stall_' + artId(s), dk = DARK[k] || (ART[k] && (makeDark(k, ART[k]), DARK[k])); if (!dk) return;
  const r = slotRect(i), ih = r.h, iw = ih * dk.width / dk.height;
  ctx.save(); ctx.globalAlpha = 0.75; ctx.drawImage(dk, r.x + r.w / 2 - iw / 2, r.y, iw, ih); ctx.restore();
}
let lotPlate = null;
function drawLot(i, t) {
  // the next lot: the stall in shadow with a price plate (dashed box only if the art is missing); glows when affordable
  const s = STALLS[i], fx = stallFx[i];
  const s0 = smooth[0], t0 = slotTarget(0); if (s0 && Math.abs(s0.x - t0.x) + Math.abs(s0.w - t0.w) > 2) { fx.box = null; return; } // wait for the street to settle
  const r = slotRect(i);
  fx.box = r; fx.cx = r.x + r.w / 2; fx.top = r.y;
  const c = costFor(i, 1), ok = S.money >= c, a = ok ? 0.75 + Math.sin(t * 5) * 0.25 : 0.55;
  const dk = DARK['stall_' + artId(s)] || (ART['stall_' + artId(s)] && (makeDark('stall_' + artId(s), ART['stall_' + artId(s)]), DARK['stall_' + artId(s)]));
  if (dk) {
    const ih = r.h, iw = ih * dk.width / dk.height;
    ctx.save(); ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.ellipse(fx.cx, r.y + r.h * 0.97, r.w * 0.45, r.h * 0.05, 0, 0, 7); ctx.fill();
    ctx.drawImage(dk, fx.cx - iw / 2, r.y, iw, ih);
    const fs = Math.max(13, Math.round(r.w * 0.075)), py = r.y + r.h * 0.6;
    ctx.font = '900 ' + fs + 'px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const l1 = 'OPEN ' + s.name.split(' ')[0].toUpperCase(), l2 = yen(c), pw = Math.max(ctx.measureText(l1).width, ctx.measureText(l2).width) + fs * 1.4, ph = fs * 2.9;
    const px = Math.max(area.x + pw / 2 + 8, Math.min(area.x + area.w - pw / 2 - 8, fx.cx));
    if (i < 4) lotPlate = () => { const fx = { cx: px }; ctx.save(); ctx.font = '900 ' + fs + 'px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(10,5,22,0.82)'; roundRect(fx.cx - pw / 2, py - ph / 2, pw, ph, fs * 0.5); ctx.fill();
    ctx.lineWidth = ok ? 3 : 1.5; ctx.strokeStyle = ok ? 'rgba(120,255,170,' + a + ')' : 'rgba(200,190,230,0.45)'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillText(l1, fx.cx, py - fs * 0.62);
    ctx.fillStyle = ok ? '#7dffb0' : '#cbbfe6'; ctx.fillText(l2, fx.cx, py + fs * 0.68); ctx.restore(); };
    ctx.restore(); return;
  }
  const bx = r.x + r.w * 0.08, bw = r.w * 0.84, byy = r.y + r.h * 0.3, bh = r.h * 0.66;
  ctx.save();
  ctx.fillStyle = 'rgba(10,5,22,0.55)'; roundRect(bx, byy, bw, bh, 14); ctx.fill();
  ctx.setLineDash([8, 7]); ctx.lineWidth = 2.5; ctx.strokeStyle = ok ? 'rgba(120,255,170,' + a + ')' : 'rgba(200,190,230,0.5)';
  ctx.stroke(); ctx.setLineDash([]);
  if (ok) { ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(92,255,138,' + a * 0.18 + ')'; ctx.stroke(); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const ic = ART['icon_' + artId(s)], isz = r.w * 0.34;
  ctx.globalAlpha = ok ? 1 : 0.7;
  if (ic) ctx.drawImage(ic, fx.cx - isz / 2, byy + bh * 0.3 - isz / 2, isz, isz); else { ctx.font = Math.round(r.w * 0.2) + 'px sans-serif'; ctx.fillText(s.icon, fx.cx, byy + bh * 0.3); }
  ctx.globalAlpha = 1;
  ctx.font = '900 ' + Math.round(r.w * 0.085) + 'px system-ui, sans-serif'; ctx.fillStyle = '#fff';
  ctx.fillText('OPEN ' + s.name.split(' ')[0].toUpperCase(), fx.cx, byy + bh * 0.58);
  ctx.font = '800 ' + Math.round(r.w * 0.08) + 'px system-ui, sans-serif'; ctx.fillStyle = ok ? '#7dffb0' : '#cbbfe6';
  ctx.fillText(yen(c), fx.cx, byy + bh * 0.76);
  ctx.restore();
}
function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

// particles
function floatText(txt, x, y, col, size = 1) {
  if (size >= 1.3) { // big words (SPEED x2, RUSH...) stack instead of piling on one spot, and stay inside the street
    y -= floats.filter(f => f.size >= 1.3 && f.a > 0.35).length * 30;
    const half = Math.min(area.w / 2 - 8, txt.length * 6 * size + 10); x = Math.max(area.x + half, Math.min(area.x + area.w - half, x));
    y = Math.max(area.y + 100, y);
  }
  floats.forEach(f => { if (f.size <= size && f.size < 1.3 && Math.abs(f.x - x) < 60 && Math.abs(f.y - y) < 34) f.a = Math.min(f.a, 0.25); }); // a newer word replaces an older small one; big words stay
  floats.push({ txt, x, y, col, a: 1, size }); if (floats.length > 40) floats.shift();
}
const moneyEl = document.getElementById('money');
function coinBurst(x, y, n) {
  if (TRAILER && !moneyEl) return;
  for (let k = 0; k < n; k++) coins.push({ x, y, sx: x, sy: y, t: -k * 0.05, vx: (Math.random() - 0.5) * 160, vy: -120 - Math.random() * 120 });
  if (coins.length > 80) coins.splice(0, coins.length - 80);
}
function sparks(x, y, col, n) { for (let k = 0; k < n; k++) { const a = Math.random() * 7, v = 80 + Math.random() * 120; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, a: 1, r: 2.5, col }); } }
function moneyTarget() {
  if (TRAILER) return { x: Math.min(W, H) / 13 * 2, y: Math.min(W, H) / 13 };
  return UI.money;
}
let bump = 0;
function drawCoins(dt) {
  if (!coins.length) return;
  const tg = moneyTarget();
  for (const c of coins) {
    c.t += dt;
    if (c.t < 0) continue;
    if (c.t < 0.35) { c.x += c.vx * dt; c.y += c.vy * dt; c.vy += 500 * dt; c.fx = c.x; c.fy = c.y; }
    else { const k = Math.min(1, (c.t - 0.35) / 0.45), e = k * k; c.x = c.fx + (tg.x - c.fx) * e; c.y = c.fy + (tg.y - c.fy) * e; if (k >= 1) { c.done = true; bump = 1; } }
    const r = 7, sq = Math.abs(Math.cos(c.t * 10));
    ctx.fillStyle = '#ffcf3a'; ctx.strokeStyle = '#a86a00'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(c.x, c.y, r * (0.3 + 0.7 * sq), r, 0, 0, 7); ctx.fill(); ctx.stroke();
  }
  coins = coins.filter(c => !c.done);
}
function drawParts(dt) {
  for (const p of parts) {
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.steam) { p.a -= dt * 0.25; p.r += dt * 8; ctx.fillStyle = '#fff'; ctx.globalAlpha = Math.max(0, p.a) * 0.5; }
    else { p.vy += 300 * dt; p.a -= dt * 2; ctx.fillStyle = p.col; ctx.globalAlpha = Math.max(0, p.a); }
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
  }
  parts = parts.filter(p => p.a > 0);
  if (parts.length > 300) parts.splice(0, parts.length - 300);
}

function render(dt, t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (bgCanvas) ctx.drawImage(bgCanvas, 0, 0);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.save(); ctx.beginPath(); ctx.rect(area.x, area.y, area.w, area.h); ctx.clip();
  drawSky();
  updateCustomers(dt);
  const lot = lotShown() ? nextLot() : -1; lotPlate = null;
  // back row then front row; each stall with its customers
  for (const i of [4, 5, 6, 7, 0, 1, 2, 3]) {
    if (S.stalls[i].n > 0) {
      drawStall(i, t);
      const r = stallFx[i].box;
      for (const c of queues[i]) if (!c.vip && !c.hashigo) drawCustomer(c, r);
      for (const c of queues[i]) if (c.vip || c.hashigo) drawCustomer(c, r);
      drawTapHint(i, t);
      if (critic.active && critic.stall === i) drawVipBadge(i, t);
      if (hop.active && !hop.walk && hop.route[hop.k] === i) drawHopBadge(i, t);
    } else if (i === lot) drawLot(i, t);
    else stallFx[i].box = null;
  }
  if (lotPlate) lotPlate();
  drawHopPath(t); // on the street in front of the stalls
  drawHopWalker(t);
  drawParts(dt);
  // rain
  ctx.strokeStyle = 'rgba(190,210,255,0.28)'; ctx.lineWidth = 1; ctx.beginPath();
  for (const d of rain) {
    d.y += d.v * dt; d.x -= d.v * dt * 0.15;
    if (d.y > area.h) { d.y = -10; d.x = Math.random() * (area.w + 60); }
    ctx.moveTo(d.x, d.y); ctx.lineTo(d.x + 2, d.y - 12);
  }
  ctx.stroke();
  drawCoins(dt);
  drawCat(t);
  drawLantern(t);
  // floating income
  ctx.textAlign = 'center';
  for (const f of floats) {
    f.y -= 34 * dt; f.a -= dt * 0.85;
    const fs = Math.round((TRAILER ? Math.max(18, Math.min(W, H) / 30) : 17) * f.size);
    ctx.font = '900 ' + fs + 'px system-ui, sans-serif';
    ctx.globalAlpha = Math.max(0, f.a); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(10,4,20,0.8)'; ctx.strokeText(f.txt, f.x, f.y);
    ctx.fillStyle = f.col; ctx.fillText(f.txt, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  floats = floats.filter(f => f.a > 0);
  if (TRAILER) drawTrailerHud();
  ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.font = '700 14px system-ui, sans-serif'; ctx.textAlign = 'right';
  const ck = extrasOn() && !TRAILER ? (lastTrain() && !UI.portrait ? 'LAST TRAIN  ' : '') + specialTag() + '\u263E ' + clockStr() + '  \u00b7  ' : '';
  if (lastTrain() && ck) ctx.fillStyle = '#ff6fb0';
  ctx.fillText(ck + 'DISTRICT ' + S.district + (S.fame ? '  ·  FAME ' + S.fame : ''), area.x + area.w - 10, signY());
  ctx.restore();
}
const signY = () => (UI.portrait && !TRAILER ? area.y + 66 : area.y + area.h - 8); // portrait: the goal card covers the bottom
function drawCat(t) {
  if (!cat.active) return;
  const p = catPos(); if (!p) return;
  const { x, y, sz } = p, a = Math.min(1, cat.t * 2, (14 - cat.t) * 2);
  ctx.save(); ctx.globalAlpha = Math.max(0, a); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, 0, sz * 0.6, sz * 0.12, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#0c0814'; ctx.strokeStyle = 'rgba(255,211,90,0.55)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.ellipse(0, -sz * 0.42, sz * 0.4, sz * 0.45, 0, 0, 7); ctx.fill(); ctx.stroke(); // body
  ctx.beginPath(); ctx.arc(-sz * 0.08, -sz * 0.98, sz * 0.27, 0, 7); ctx.fill(); ctx.stroke(); // head
  for (const sx of [-1, 1]) { ctx.beginPath(); ctx.moveTo(-sz * 0.08 + sx * sz * 0.08, -sz * 1.2); ctx.lineTo(-sz * 0.08 + sx * sz * 0.26, -sz * 1.38); ctx.lineTo(-sz * 0.08 + sx * sz * 0.27, -sz * 1.08); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  ctx.lineWidth = sz * 0.1; ctx.strokeStyle = '#0c0814'; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(sz * 0.3, -sz * 0.12); ctx.quadraticCurveTo(sz * 0.75, -sz * 0.2, sz * 0.6 + Math.sin(t * 3) * sz * 0.12, -sz * 0.75); ctx.stroke(); // tail
  const blink = Math.sin(t * 2.3) > 0.97;
  ctx.fillStyle = '#ffd35a';
  for (const ex of [-0.18, 0.02]) { ctx.beginPath(); ctx.ellipse(ex * sz, -sz, sz * 0.06, blink ? sz * 0.01 : sz * 0.07, 0, 0, 7); ctx.fill(); }
  ctx.restore();
}
function drawLantern(t) {
  if (!lantern.active) return;
  const x = lantern.x, y = lantern.y, r = lanternR();
  ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, lantern.t * 2, (lantern.life - lantern.t) * 2));
  const hue = (t * 240) % 360, rb = lantern.rainbow;
  const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 2.4); g.addColorStop(0, rb ? 'hsla(' + hue + ',100%,65%,0.6)' : 'rgba(255,211,90,0.55)'); g.addColorStop(1, rb ? 'hsla(' + ((hue + 120) % 360) + ',100%,60%,0)' : 'rgba(255,150,40,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 2.4, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,220,150,0.7)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y - r * 1.05); ctx.lineTo(x, y - r * 1.7); ctx.stroke();
  const bg = ctx.createLinearGradient(x - r, 0, x + r, 0); bg.addColorStop(0, rb ? 'hsl(' + hue + ',100%,55%)' : '#ff7a14'); bg.addColorStop(0.5, rb ? 'hsl(' + ((hue + 60) % 360) + ',100%,75%)' : '#ffe27a'); bg.addColorStop(1, rb ? 'hsl(' + ((hue + 120) % 360) + ',100%,55%)' : '#ff7a14');
  ctx.fillStyle = bg; ctx.beginPath(); ctx.ellipse(x, y, r * 0.82, r * 0.92, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(160,60,0,0.45)'; ctx.lineWidth = 1.2;
  for (const k of [0.3, 0.62]) { ctx.beginPath(); ctx.ellipse(x, y, r * 0.82 * k, r * 0.92, 0, 0, 7); ctx.stroke(); }
  ctx.fillStyle = '#3a1a08'; ctx.fillRect(x - r * 0.42, y - r * 1.05, r * 0.84, r * 0.2); ctx.fillRect(x - r * 0.42, y + r * 0.85, r * 0.84, r * 0.2);
  ctx.strokeStyle = '#ffd35a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y + r * 1.05); ctx.lineTo(x + Math.sin(t * 4) * 3, y + r * 1.55); ctx.stroke();
  ctx.fillStyle = '#b3260f'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 ' + Math.round(r * 0.8) + 'px "Hiragino Sans","Yu Gothic","Meiryo",sans-serif'; ctx.fillText('福', x, y + 2);
  ctx.restore();
  if (Math.random() < 0.5 && parts.length < 220) parts.push({ x: x - Math.sign(lantern.vx) * r * 0.6, y: y + (Math.random() - 0.5) * r, vx: -lantern.vx * 0.1, vy: 10, a: 0.9, r: 2, col: '#ffd35a' });
}
function drawVipBadge(i, t) {
  const fx = stallFx[i], r = fx.box; if (!r) return;
  const fs = Math.max(12, Math.round(r.w * 0.11)), rad = Math.max(16, r.w * 0.09);
  const x = r.x + r.w - rad * 0.4, y = r.y + r.h * 0.3; // on the stall's corner, below the sign
  ctx.save();
  ctx.fillStyle = 'rgba(20,10,0,0.85)'; ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill();
  ctx.strokeStyle = '#ffd35a'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(x, y, rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (critic.left / VIP_TIME)); ctx.stroke();
  ctx.fillStyle = '#ffd35a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 ' + Math.round(rad * 0.9) + 'px system-ui, sans-serif'; ctx.fillText('★' + critic.need, x, y + 1);
  ctx.font = '800 ' + Math.max(14, Math.round(rad * 0.55)) + 'px system-ui, sans-serif';
  ctx.fillText('VIP · TAP!', x, y + rad + 12 + Math.sin(t * 8) * 2); // under the badge, on the stall, never on the sign
  ctx.restore();
}

function drawTrailerHud() {
  const fs = Math.round(Math.min(W, H) / 13);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.font = '900 ' + fs + 'px system-ui, sans-serif'; ctx.fillStyle = '#f3ecff'; ctx.shadowColor = '#ff3fa4'; ctx.shadowBlur = 18;
  ctx.fillText(yen(S.money), fs * 0.5, fs * 1.25);
  ctx.font = '700 ' + Math.round(fs * 0.42) + 'px system-ui, sans-serif'; ctx.fillStyle = '#2ff3ff'; ctx.shadowColor = '#2ff3ff'; ctx.shadowBlur = 8;
  ctx.fillText(yen(incomePerSec(false)) + ' / sec', fs * 0.55, fs * 1.85);
  if (combo.n >= 2) { ctx.fillStyle = '#ffd35a'; ctx.shadowColor = '#ffb000'; ctx.fillText('COMBO x' + comboMult().toFixed(2), fs * 0.55, fs * 2.45); }
  ctx.shadowBlur = 0;
}

function runTrailer() {
  document.body.classList.add('trailer');
  const events = [];
  const at = (sec, fn) => (FRAMES ? events.push({ sec, fn }) : setTimeout(fn, sec * 1000));
  const fxTap = i => { const fx = stallFx[i]; if (fx.box) tapStall(i, fx.cx, fx.box.y + fx.box.h * 0.6); };
  const open = (i, n) => { S.stalls[i].n = n; S.stalls[i].run = true; stallFx[i].pulse = 1; stallFx[i].open = 1; };
  critic.next = Infinity; S.boostUntil = 0;
  for (let k = 0; k < 16; k++) at(0.4 + k * 0.17, () => fxTap(0));
  at(3.4, () => { S.stalls[0].n = 12; open(1, 5); });
  for (let k = 0; k < 10; k++) at(3.7 + k * 0.16, () => { fxTap(k % 2); });
  at(5.6, () => { open(2, 3); });
  at(6.6, () => { open(3, 2); [0, 1, 2, 3].forEach(i => { S.stalls[i].cook = true; S.stalls[i].run = true; }); S.stalls[0].n = 60; S.stalls[1].n = 30; S.stalls[2].n = 26; S.stalls[3].n = 12; });
  at(8.2, () => { critic.next = 0; S.stats.taps = 99; spawnCritic(); critic.stall = 1; });
  for (let k = 0; k < 5; k++) at(9.6 + k * 0.25, () => { if (critic.active) fxTap(critic.stall); });
  at(12.0, () => { critic.rushUntil = perfNow() + 20e3; });
  at(13.2, () => { open(4, 1); S.stalls[4].cook = true; });
  at(14.1, () => { open(5, 1); S.stalls[5].cook = true; });
  at(15.0, () => { open(6, 1); S.stalls[6].cook = true; });
  at(15.9, () => { open(7, 1); S.stalls[7].cook = true; });
  if (FRAMES) {
    const FPS = 60, N = Math.round(18.2 * FPS), dir = 'f' + W + 'x' + H;
    (async () => {
      for (let k = 0; k < N; k++) {
        const sec = k / FPS; SIMCLOCK = sec * 1000;
        for (const e of events) if (!e.done && e.sec <= sec) { e.done = true; e.fn(); }
        step(1 / FPS); render(1 / FPS, sec);
        const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.95));
        await fetch('/__upload?name=' + dir + '/' + String(k).padStart(5, '0') + '.jpg', { method: 'POST', body: blob });
        window.__recDone = 'frame ' + k + '/' + N;
      }
      window.__recDone = 'saved';
    })();
    return;
  }
  if (QS.has('rec') && cv.captureStream && window.MediaRecorder) {
    const rec = new MediaRecorder(cv.captureStream(60), { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 20e6 });
    const chunks = []; rec.ondataavailable = e => chunks.push(e.data);
    rec.onstop = () => fetch('/__upload?name=neonyatai_trailer_' + W + 'x' + H + '.webm', { method: 'POST', body: new Blob(chunks, { type: 'video/webm' }) })
      .then(r => { window.__recDone = r.ok ? 'saved' : 'error ' + r.status; }, e => { window.__recDone = 'error ' + e; });
    rec.start(); at(18.6, () => rec.stop());
  }
}

function hitStall(x, y) {
  for (const i of [0, 1, 2, 3, 4, 5, 6, 7]) {
    const b = stallFx[i].box;
    if (b && x >= b.x && x <= b.x + b.w && y >= b.y - b.h * 0.15 && y <= b.y + b.h * 1.1) return i;
  }
  return -1;
}
cv.addEventListener('pointerdown', e => {
  audioInit();
  const x = e.clientX, y = e.clientY;
  if (lantern.active && Math.hypot(x - lantern.x, y - lantern.y) < lanternR() * 1.6) { catchLantern(); return; }
  if (cat.active) { const p = catPos(); if (p && Math.hypot(x - p.x, y - (p.y - p.sz * 0.7)) < Math.max(28, p.sz)) { petCat(); return; } }
  if (x > area.x + area.w - 190 && x < area.x + area.w && y > signY() - 18 && y < signY() + 8) {
    const n = perfNow(); signTaps = n - signLast < 1500 ? signTaps + 1 : 1; signLast = n;
    if (signTaps >= 7 && secret('sign')) { const v = Math.max(300, baseIncome() * 120); earn(v); floatText('+' + yen(v), area.x + area.w - 80, signY() + (UI.portrait ? 30 : -30), '#ffd35a', 1.4); toast('The sign flickers... a hidden tip jar! +' + yen(v)); save(); }
    return;
  }
  const i = hitStall(x, y);
  if (i < 0) return;
  if (S.stalls[i].n > 0) tapStall(i, x, y); else if (lotShown() && i === nextLot()) openLot(i);
});
cv.addEventListener('pointermove', e => { const onL = lantern.active && Math.hypot(e.clientX - lantern.x, e.clientY - lantern.y) < lanternR() * 1.6; cv.style.cursor = onL || hitStall(e.clientX, e.clientY) >= 0 ? 'pointer' : 'default'; });

// ---------- DOM UI ----------
const $ = id => document.getElementById(id);
let dirty = true;
const rows = [];
function buildStallRows() {
  const box = $('tab-stalls'); box.innerHTML = '<div class="sect street" id="streetTag"></div>'; rows.length = 0;
  STALLS.forEach((s, i) => {
    const el = document.createElement('div'); el.className = 'row'; el.tabIndex = 0; el.style.setProperty('--c', s.color);
    el.innerHTML = '<div class="ic"><img alt="" src="assets/icon_' + artId(s) + '.webp" onerror="this.replaceWith(document.createTextNode(\'' + s.icon + '\'))"><span class="n"></span></div>' +
      '<div class="nm"><span>' + s.name + ' <em>' + s.sub + '</em></span><small class="ti"></small></div>' +
      '<div class="acts"><button class="buy"></button><button class="cook"></button></div>' +
      '<div class="pw"><div class="pg"><i></i><span class="pv"></span></div><div class="tag"></div></div>';
    el.addEventListener('click', () => { const fx = stallFx[i]; tapStall(i, fx.cx, fx.box ? fx.box.y + fx.box.h * 0.6 : 0); });
    el.addEventListener('keydown', e => { if (e.target !== el) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); const fx = stallFx[i]; tapStall(i, fx.cx, fx.box ? fx.box.y + fx.box.h * 0.6 : 0); } });
    const buy = el.querySelector('.buy'), cook = el.querySelector('.cook');
    buy.addEventListener('click', e => { e.stopPropagation(); if (S.stalls[i].n > 0) buyStall(i); else openLot(i); });
    cook.addEventListener('click', e => { e.stopPropagation(); hireCook(i); });
    box.appendChild(el);
    rows.push({ el, n: el.querySelector('.n'), ti: el.querySelector('.ti'), buy, cook, bar: el.querySelector('.pg i'), pv: el.querySelector('.pv'), tag: el.querySelector('.tag') });
  });
}
// street cards: Buy / Hire cook right under each stall, used until the side list appears
const scards = STALLS.map((s, i) => {
  const el = document.createElement('div'); el.className = 'scard hidden';
  el.innerHTML = '<span class="sn"></span><button class="cook hidden" aria-label="Hire a cook for the ' + s.name + '"></button><button class="buy" aria-label="Buy one ' + s.name + '"></button>';
  const n = el.children[0], cook = el.children[1], buy = el.children[2];
  buy.addEventListener('click', () => { if (S.stalls[i].n > 0) buyStall(i); else openLot(i); }); cook.addEventListener('click', () => hireCook(i));
  document.body.appendChild(el); return { el, n, buy, cook, x: -1, y: -1, w: 0 };
});
function updateStreetCards() {
  if (!streetUiOn()) return;
  STALLS.forEach((s, i) => {
    const c = scards[i], st = S.stalls[i], fx = stallFx[i];
    const lot = st.n === 0 && lotShown() && i === nextLot();
    const show = i < 4 && (st.n > 0 || lot) && !!fx.box;
    if (c.el.classList.contains('hidden') === show) { c.el.classList.toggle('hidden', !show); c.x = -1; }
    if (!show) return;
    const cost = costFor(i, 1);
    setText(c.n, st.n ? (st.cook ? 'AUTO x' : 'x') + st.n : '');
    setText(c.buy, (st.n ? 'Buy ' : 'Open ') + yen(Math.ceil(cost))); c.buy.classList.toggle('ok', S.money >= cost);
    const showCook = i === 0 && st.n > 0 && !st.cook && S.goal >= 4; // only the cook the guide asks for, so cards stay narrow
    c.cook.classList.toggle('hidden', !showCook);
    if (showCook) { setText(c.cook, (UI.portrait ? 'Hire ' : 'Hire cook ') + yen(cookCost(i))); c.cook.classList.toggle('ok', S.money >= cookCost(i)); }
    c.w = c.el.offsetWidth; c.h = c.el.offsetHeight;
  });
  // when the cards can't fit, the lot keeps only its price plate on the street
  const vis = scards.filter(c => !c.el.classList.contains('hidden')), lotC = scards.find((c, i) => !c.el.classList.contains('hidden') && S.stalls[i].n === 0);
  if (lotC && vis.reduce((a, c) => a + c.w + 8, 0) > area.w - 12) { lotC.el.classList.add("hidden"); lotC.x = -1; }
  placeStreetCards();
}
function placeStreetCards() { // every frame, so the cards ride along as stalls slide into place
  if (!streetUiOn()) return;
  const vis = scards.map((c, i) => ({ c, fx: stallFx[i] })).filter(o => !o.c.el.classList.contains('hidden') && o.fx.box);
  // centre under each stall, then push apart so neighbours never overlap and nothing leaves the street
  const L = area.x + 6, R = area.x + area.w - 6;
  vis.forEach(o => { o.l = o.fx.cx - o.c.w / 2; });
  for (let k = 0; k < vis.length; k++) vis[k].l = Math.max(vis[k].l, k ? vis[k - 1].l + vis[k - 1].c.w + 8 : L);
  for (let k = vis.length - 1; k >= 0; k--) vis[k].l = Math.min(vis[k].l, k < vis.length - 1 ? vis[k + 1].l - vis[k].c.w - 8 : R - vis[k].c.w);
  vis.forEach(o => {
    const gt = goalEl.classList.contains('hidden') ? H - 96 : UI.goalTop;
    const x = Math.round(Math.max(L, o.l)), y = Math.round(Math.min(o.fx.box.y + o.fx.box.h + 4, gt - 8 - (o.c.h || 48)));
    if (x !== o.c.x || y !== o.c.y) { o.c.x = x; o.c.y = y; o.c.el.style.transform = 'translate(' + x + 'px,' + y + 'px)'; }
  });
}
function setText(el, v) { if (el.textContent !== v) el.textContent = v; }
function updateStreetTag() {
  const el = $('streetTag'); if (!el) return;
  if (!introFlags().tabs) { setText(el, ''); return; }
  const lv = streetLevel(), nx = STREET_AT[lv], open = S.stalls.filter(s => s.n > 0).length, low = Math.min(...S.stalls.map(s => s.n));
  const bonus = lv ? 'STREET BONUS x' + Math.pow(2, lv) + ' · ' : '';
  const nl = nextLot();
  setText(el, !nx ? bonus + 'All street milestones done!' : open < STALLS.length ? bonus + (nl >= 0 ? 'Next stall: ' + STALLS[nl].name + ' (' + yen(costFor(nl, 1)) + ')' : open + '/8 stalls open') : bonus + 'Every stall to ' + nx + ' → all profit x2 (lowest ' + low + '/' + nx + ')');
}
function updateStallRows() {
  updateStreetTag();
  const gm = globalMult();
  STALLS.forEach((s, i) => {
    const r = rows[i], st = S.stalls[i];
    const visible = st.n > 0 || ((i === 0 || S.stalls[i - 1].n > 0) && lotShown());
    r.el.classList.toggle('hidden', !visible);
    if (!visible) return;
    r.el.classList.toggle('locked', st.n === 0);
    r.el.classList.toggle('ready', st.n > 0 && !st.run && !st.cook);
    setText(r.n, st.n ? 'x' + st.n : '');
    const ct = cycleTime(i);
    setText(r.ti, st.n ? fmtTime(ct) : 'closed');
    const k = st.n ? buyAmount(i) : 1, c = costFor(i, k);
    setText(r.buy, (st.n ? 'Buy x' + k : 'Open') + ' ' + yen(Math.ceil(c)));
    r.buy.classList.toggle('ok', S.money >= c);
    if (st.cook) { r.cook.classList.add('hidden'); }
    else {
      r.cook.classList.toggle('hidden', st.n === 0);
      setText(r.cook, 'Hire cook ' + yen(cookCost(i))); r.cook.classList.toggle('ok', S.money >= cookCost(i));
    }
    r.bar.style.width = (st.run ? (ct < 0.15 ? 100 : Math.min(1, st.prog) * 100) : 0) + '%';
    setText(r.pv, st.n ? yen(cycleRev(i, gm)) + (st.cook ? '  · auto' : st.run ? '' : '  · tap to cook') : 'Open for ' + yen(s.base));
    const nx = nextSpeedAt(i);
    setText(r.tag, st.n && nx ? 'Speed x2 at ' + nx + ' (' + st.n + '/' + nx + ')' : '');
  });
}
function buildUpgrades() {
  const box = $('tab-upgrades'); box.innerHTML = '<div class="sect">NEON SIGNS & STREET UPGRADES</div>';
  const list = UPGRADES.filter(u => !S.ups.includes(u.id)).slice(0, 8);
  if (!list.length) box.innerHTML += '<p class="sect">All bought. Move to a new district for more.</p>';
  for (const u of list) {
    const el = document.createElement('div'); el.className = 'urow';
    el.innerHTML = '<div class="d">' + u.name + '<small>' + u.desc + '</small></div><button class="ubuy" data-id="' + u.id + '">' + yen(u.cost) + '</button>';
    el.querySelector('button').addEventListener('click', () => { buyUpgrade(u.id); buildUpgrades(); });
    box.appendChild(el);
  }
  const owned = S.ups.length;
  if (owned) box.insertAdjacentHTML('beforeend', '<p class="sect">OWNED: ' + owned + '</p>');
}
function updateUpgrades() {
  let any = false;
  document.querySelectorAll('#tab-upgrades .ubuy').forEach(b => {
    const u = UPGRADES.find(x => x.id === b.dataset.id); const ok = S.money >= u.cost; b.classList.toggle('ok', ok); any = any || ok;
  });
  if (!document.querySelector('#tab-upgrades .ubuy')) any = UPGRADES.some(u => !S.ups.includes(u.id) && S.money >= u.cost);
  $('upDot').classList.toggle('hidden', !any);
}
function buildDistrict() {
  const g = fameGain();
  $('tab-district').innerHTML = '<div class="district">' +
    '<div class="sect">DISTRICT ' + S.district + '</div>' +
    perkChoicesHtml() +
    '<p>Street Fame: <b class="big">' + S.fame + '</b> (each Fame = +' + Math.round(fameBonus() * 100) + '% income, forever)</p>' +
    '<p>Earned on this street: <b id="earnNow">' + yen(S.runEarned) + '</b></p>' +
    '<p>Move to a bigger district to turn your earnings into Fame. Stalls, cooks and Neon Signs reset; Fame stays.</p>' +
    '<p>Fame you would gain now: <b class="big" id="fameNow">' + g + '</b></p>' +
    '<p>Income after moving: <b id="mvInc">x' + fameMult().toFixed(2) + ' → x' + (1 + (S.fame + g) * fameBonus()).toFixed(2) + '</b></p>' +
    '<p>Each move also lets you pick a permanent perk.</p>' +
    '<p><small>You can move once you would gain ' + MIN_MOVE + ' Fame (about ' + yen(FAME_BASE * MIN_MOVE * MIN_MOVE) + ' earned on one street).</small></p>' +
    '<button id="btnMove" class="claim big" ' + (g < MIN_MOVE ? 'disabled style="opacity:.4;animation:none"' : '') + '>Move District (+' + g + ' Fame)</button>' +
    '<div class="sect" style="margin-top:16px">STATS</div>' +
    '<p>Orders served: ' + fmt(S.stats.cycles) + ' · VIPs served: ' + S.stats.critics + ' · Best combo: x' + (1 + Math.min(COMBO_MAX, S.stats.bestCombo) * COMBO_STEP).toFixed(2) + ' · Daily streak: ' + S.streak + ' day' + (S.streak === 1 ? '' : 's') + '</p>' +
    '<p>Offline earnings cap: ' + offlineCapH() + 'h</p>' +
    (S.perks.length ? '<p>Perks: ' + PERKS.filter(p => perkLv(p.id)).map(p => p.name + (perkLv(p.id) > 1 ? ' Lv' + perkLv(p.id) : '')).join(', ') + '</p>' : '') +
    '<p style="margin-top:14px"><button id="btnReset" class="pill">Reset save</button></p></div>';
  $('btnReset').addEventListener('click', () => {
    showModal('Erase all progress?', '<p>Stalls, cooks, upgrades and Fame will be gone. This cannot be undone.</p>', 'Erase', () => {
      try { STORE.removeItem(SAVE_KEY); } catch (e) {}
      S = freshState(); S.lastSave = Date.now(); checkNewDay(); resetRuntime();
      setVolumes(); soundLabels(); document.querySelectorAll('.bm').forEach(x => x.classList.toggle('active', x.dataset.m === S.buyMode));
      buildStallRows(); buildBg(); buildDistrict(); save();
    }, 'Cancel');
  });
}

function buildTrophies() {
  const n = S.ach.length;
  const tro = ACHS.filter(a => !a.secret), tg = tro.filter(a => S.ach.includes(a.id)).length;
  let h = '<div class="sect">RARE DISHES ' + S.dishes.length + ' / ' + DISHES.length + '</div><p class="sect" style="color:var(--dim)">Busy stalls sometimes turn out a special dish. Each one: that stall +25% profit. All 3: x2.</p>';
  STALLS.forEach((st, i) => {
    const ds = DISHES.filter(d => d.stall === i), k = ds.filter(d => S.dishes.includes(d.id)).length;
    h += '<div class="urow dishrow' + (k ? '' : ' bought') + '"><img class="dic" alt="" src="assets/icon_' + artId(st) + '.webp"><div class="d">' + st.name + ' <em>' + k + '/3' + (k >= 3 ? ' \u00b7 x2' : '') + '</em><small>' +
      ds.map(d => S.dishes.includes(d.id) ? '<span style="color:' + RARITY[d.rar].col + '">\u2605 ' + d.name + '</span>' : '<span>??? (' + RARITY[d.rar].name + ')</span>').join(' \u00b7 ') + '</small></div></div>';
  });
  const sec = ACHS.filter(a => a.secret), sg = sec.filter(a => S.ach.includes(a.id)).length;
  h += '<div class="sect">SECRETS ' + sg + ' / ' + sec.length + '</div>';
  for (const a of sec) { const got = S.ach.includes(a.id); h += '<div class="urow' + (got ? '' : ' bought') + '"><div class="d">' + (got ? '\u{1F52E} ' + a.name : '??? Secret') + '<small>' + (got ? a.t : a.hint) + '</small></div>' + (got ? '<b class="tick">\u2713</b>' : '') + '</div>'; }
  h += '<div class="sect">TROPHIES ' + tg + ' / ' + tro.length + ' · all trophies + secrets: +' + Math.round(n * ACH_BONUS * 100) + '% income</div><p class="sect" style="color:var(--dim)">Each trophy adds +' + Math.round(ACH_BONUS * 100) + '% to all income, forever.</p>';
  for (const a of ACHS) { if (a.secret) continue; const got = S.ach.includes(a.id); h += '<div class="urow' + (got ? '' : ' bought') + '"><div class="d">' + (got ? '\u{1F3C6} ' : '\u{1F512} ') + a.name + '<small>' + a.t + '</small></div>' + (got ? '<b class="tick">\u2713</b>' : '') + '</div>'; }
  $('tab-trophies').innerHTML = h;
}
function updateDistrictLive() { // numbers only, so buttons are not replaced under the finger
  const g = fameGain(), f = $('fameNow'); if (!f) return;
  setText(f, String(g)); setText($('earnNow'), yen(S.runEarned));
  setText($('mvInc'), 'x' + fameMult().toFixed(2) + ' → x' + (1 + (S.fame + g) * fameBonus()).toFixed(2));
  const mv = $('btnMove'), off = g < MIN_MOVE;
  setText(mv, 'Move District (+' + g + ' Fame)');
  if (mv.disabled !== off) { mv.disabled = off; mv.style.opacity = off ? '.4' : ''; mv.style.animation = off ? 'none' : ''; }
}
$('tab-district').addEventListener('click', e => {
  const pk = e.target.closest('[data-perk]'); if (pk) { pickPerk(pk.dataset.perk); buildDistrict(); return; }
  const mv = e.target.closest('#btnMove'); if (mv && !mv.disabled && fameGain() >= MIN_MOVE) { moveDistrict(); buildDistrict(); }
});
let curTab = 'stalls';
document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => {
  curTab = b.dataset.tab;
  document.querySelectorAll('.tab').forEach(x => { x.classList.toggle('active', x === b); x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
  ['stalls', 'upgrades', 'district', 'trophies'].forEach(k => $('tab-' + k).classList.toggle('hidden', k !== curTab));
  $('buyrow').classList.toggle('hidden', !introFlags().buyx || curTab !== 'stalls');
  if (curTab === 'upgrades') buildUpgrades();
  if (curTab === 'district') buildDistrict();
  if (curTab === 'trophies') buildTrophies();
}));
document.querySelectorAll('.bm').forEach(b => b.addEventListener('click', () => {
  S.buyMode = b.dataset.m; document.querySelectorAll('.bm').forEach(x => x.classList.toggle('active', x === b));
}));

function updateGoal() {
  const g = curGoal(), [c, n] = g.c(S), done = c >= n;
  setText($('goalText'), g.t);
  $('goalBar').style.width = Math.min(100, c / n * 100) + '%';
  $('goalClaim').classList.toggle('hidden', !done);
  if (done) setText($('goalReward'), g.r === 0 ? '' : '+' + yen(goalReward(g)));
}
$('goalClaim').addEventListener('click', () => {
  const g = curGoal(), [c, n] = g.c(S);
  if (c < n) return;
  if (g.r !== 0) { const v = goalReward(g); earn(v); const m = $('goalClaim').getBoundingClientRect(); coinBurst(m.left + m.width / 2, m.top, 8); }
  S.goal++; sfx.claim(); save(); lastInput = perfNow();
});

// first minute: one thing at a time. Fresh players start with only the Ramen Cart; the panel, goal card,
// next lot, Daily and the random events come in as the first goals are done. Later districts see everything.
function introFlags() {
  const old = TRAILER || S.district > 1, vet = old || S.goal >= 6 || S.stalls.filter(x => x.n > 0).length >= 4;
  // the first goals are played on the street itself (buy / hire under each stall); the side list arrives with the guided goals done
  return { goal: vet || S.stats.taps > 0, panel: vet, street: !vet && S.goal >= 1, lot: vet || S.goal >= 3 || S.stalls[1].n > 0, extras: vet || S.goal >= 4, tabs: vet,
    buyx: old || S.goal >= 8, coll: old || S.goal >= 10, signs: old || S.goal >= 11, bmax: old || S.goal >= 16, dist: old || S.goal >= 25 };
}
const lotShown = () => introFlags().lot;
const streetUiOn = () => !!(introPrev && introPrev.street);
const extrasOn = () => !!(introPrev && introPrev.extras); // the applied stage, so timers are spaced out before anything spawns
let introKey = '', introPrev = null;
function applyIntro() {
  if (TRAILER) return;
  const f = introFlags(), key = [f.goal, f.panel, f.street, f.lot, f.extras, f.tabs, f.coll, f.signs, f.buyx, f.bmax, f.dist].join();
  if (key === introKey) return; introKey = key;
  if (introPrev && !introPrev.extras && f.extras) { // timers ran during the quiet start: space the first VIP, lantern, dish and cat out
    const n = perfNow(); critic.next = n + 8e3; dish.next = n + 30e3; lantern.next = n + 50e3; cat.next = Math.max(cat.next, n + 120e3);
  }
  const panelChanged = !introPrev || introPrev.panel !== f.panel || introPrev.street !== f.street;
  if (introPrev && introPrev.street && f.panel && S.district === 1) toast(UI.portrait ? 'Your street is growing — buy and hire from the list below' : 'Your street is growing — buy and hire from the list →', true);
  if (introPrev && introPrev.panel) { // announce each new tab once, as the goal that needs it arrives
    if (!introPrev.signs && f.signs) toast('New tab: Signs — neon upgrades for the whole street', true);
    if (!introPrev.coll && f.coll) toast('New tab: Collection — trophies and rare dishes', true);
    if (!introPrev.buyx && f.buyx) { S.buyMode = '1'; toast('Buy x10 is now unlocked', true); }
    if (!introPrev.bmax && f.bmax) toast('Buy x100 and Max are now unlocked', true);
    if (!introPrev.dist && f.dist) toast('New tab: District — earn Fame and move on', true);
  }
  introPrev = f;
  if (!f.street) scards.forEach(c => c.el.classList.add('hidden'));
  const tabOn = { stalls: true, upgrades: f.signs, district: f.dist, trophies: f.coll };
  if (!tabOn[curTab]) document.querySelector('.tab[data-tab="stalls"]').click();
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('hidden', !tabOn[b.dataset.tab]));
  document.body.classList.toggle('nopanel', !f.panel);
  goalEl.classList.toggle('hidden', !f.goal);
  $('btnDaily').classList.toggle('hidden', !f.extras);
  updateDrawBtn();
  document.querySelector('.tabs').classList.toggle('hidden', !f.tabs || !(f.signs || f.dist || f.coll));
  $('buyrow').classList.toggle('hidden', !f.buyx || curTab !== 'stalls');
  document.querySelectorAll('.bm').forEach(b => b.classList.toggle('hidden', (b.dataset.m === '100' || b.dataset.m === 'max') && !f.bmax));
  if (!f.buyx || (!f.bmax && S.buyMode !== '1' && S.buyMode !== '10')) S.buyMode = '1';
  document.querySelectorAll('.bm').forEach(b => b.classList.toggle('active', b.dataset.m === S.buyMode));
  if (panelChanged) resize(); else measureUi(); // resize() rebuilds the background and drops a flying lantern
}
// first-minute guide: a pointing hand on the next thing to do
const hand = $('hand');
function guideTarget() {
  if (!$('modal').classList.contains('hidden')) return null;
  if (S.goal > 5) { // later the hand only helps with the goal on screen, and only when the player hesitates
    if (S.goal >= GOALS.length || perfNow() - lastInput < 4000) return null;
    const g = curGoal(), [c, n] = g.c(S); if (c >= n) return null;
    const at = el => { const r = el && el.getBoundingClientRect(); return r && r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; };
    if (S.goal === 10 && critic.active) { const f = stallFx[critic.stall]; return f.box ? { x: f.cx, y: f.box.y + f.box.h * 0.55 } : null; }
    const ROW = { 6: [0, 'buy'], 7: [1, 'buy'], 8: [2, 'buy'], 9: [1, 'cook'], 12: [3, 'buy'], 13: [2, 'cook'], 14: [0, 'buy'], 16: [4, 'buy'], 17: [3, 'cook'], 18: [3, 'buy'], 19: [2, 'buy'], 20: [5, 'buy'], 21: [4, 'buy'], 22: [4, 'cook'], 24: [4, 'buy'] }[S.goal];
    if (S.goal === 23) { const b = document.querySelector('.ubuy[data-id="all_1"].ok'); if (b) return curTab === 'upgrades' ? at(b) : at(document.querySelector('.tab[data-tab="upgrades"]')); }
    if (S.goal === 25 && fameGain() >= MIN_MOVE) return curTab === 'district' ? at($('btnMove')) : at(document.querySelector('.tab[data-tab="district"]'));
    if (ROW && rows[ROW[0]]) {
      if (curTab !== 'stalls') return at(document.querySelector('.tab[data-tab="stalls"]'));
      const b = rows[ROW[0]][ROW[1]]; return b.classList.contains('ok') ? at(b) : null;
    }
    if (S.goal === 11 || S.goal === 15) {
      if (curTab !== 'upgrades') return at(document.querySelector('.tab[data-tab="upgrades"]'));
      const b = S.goal === 15 ? document.querySelector('.ubuy[data-id="off_1"].ok') : [...document.querySelectorAll('.ubuy.ok')].find(x => !x.dataset.id.startsWith('off'));
      return at(b);
    }
    return null;
  }
  const g = curGoal(), [c, n] = g.c(S);
  if (c >= n) { const r = $('goalClaim').getBoundingClientRect(); return r.width ? { x: r.right + 4, y: r.top - 6 } : null; } // beside the button, not below the screen edge
  const fx0 = stallFx[0];
  if (S.goal === 0) return fx0.box ? { x: fx0.cx, y: fx0.box.y + fx0.box.h * 0.55 } : null;
  if (perfNow() - lastInput < 2500) return null; // only when the player hesitates
  if (S.goal === 1 || S.goal === 2) {
    if (S.money < costFor(0, buyAmount(0))) return fx0.box && !S.stalls[0].cook ? { x: fx0.cx, y: fx0.box.y + fx0.box.h * 0.55 } : null;
    const b = (streetUiOn() ? scards[0].buy : rows[0].buy).getBoundingClientRect(); return b.width ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null;
  }
  if (S.goal === 3) { const f = stallFx[1]; if (S.money < costFor(1, 1)) return fx0.box ? { x: fx0.cx, y: fx0.box.y + fx0.box.h * 0.55 } : null; return f.box ? { x: f.cx, y: f.box.y + f.box.h * 0.6 } : null; }
  if (S.goal === 4) { if (S.money < cookCost(0)) return fx0.box ? { x: fx0.cx, y: fx0.box.y + fx0.box.h * 0.55 } : null; const b = (streetUiOn() ? scards[0].cook : rows[0].cook).getBoundingClientRect(); return b.width ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null; }
  if (S.goal === 5) return fx0.box ? { x: fx0.cx, y: fx0.box.y + fx0.box.h * 0.55 } : null;
  return null;
}
function updateHand() {
  const tg = TRAILER ? null : guideTarget();
  hand.classList.toggle('hidden', !tg);
  if (tg) { const l = Math.round(tg.x) + 'px', t = Math.round(Math.min(tg.y, H - 64)) + 'px'; if (hand.style.left !== l) hand.style.left = l; if (hand.style.top !== t) hand.style.top = t; }
}

function showModal(title, html, ok = 'OK', onOk = null, cancel = '') {
  $('mTitle').textContent = title; $('mBody').innerHTML = html; $('mOk').textContent = ok;
  $('mBody').onclick = null; $('mOk').classList.remove('ghost');
  const cb = $('mCancel'); cb.classList.toggle('hidden', !cancel); cb.textContent = cancel || 'Cancel';
  $('modal').classList.remove('hidden'); gpSync();
  const close = () => { $('modal').classList.add('hidden'); gpSync(); };
  $('mOk').onclick = () => { audioInit(); close(); if (onOk) onOk(); };
  cb.onclick = close;
}
let toastT = 0, toastAge = 0, toastPri = null; const toastQ = [];
function showToast(msg) { const t = $('toast'); t.textContent = msg; t.classList.remove('hidden'); toastT = 2.4; toastAge = 0; }
function toast(msg, now = false) { // a new message waits until the current one has been readable for a moment
  if (TRAILER) return;
  if (now) { toastQ.length = 0; toastPri = msg; if (toastT > 0 && toastAge < 1.2) toastQ.push(msg); else showToast(msg); return; }
  if (toastT > 0 && toastAge < 1.2) { toastQ.push(msg); if (toastQ.length > 2) toastQ.splice(toastQ[0] === toastPri ? 1 : 0, 1); return; }
  showToast(msg);
}

function dailyHtml() {
  const d = S.daily;
  let h = '<p>Streak: <b>' + S.streak + ' day' + (S.streak === 1 ? '' : 's') + '</b> — new goals every day.</p>';
  d.tasks.forEach((t, k) => {
    const p = taskProg(t), done = p >= t.n;
    h += '<div class="dtask ' + (t.got ? 'done' : '') + '">' + t.t + '<br><small>' + (t.k === 'earned' ? yen(p) + ' / ' + yen(t.n) : fmt(p) + ' / ' + fmt(t.n)) +
      ' · reward: ' + BOOST_MIN + ' min Festival Boost (x2)</small>' +
      (done && !t.got ? '<br><button class="claim" data-k="' + k + '">Claim</button>' : t.got ? ' ✓' : '') + '</div>';
  });
  const all = d.tasks.every(t => t.got);
  h += '<p><small>' + (d.all ? 'All done today. See you tomorrow!' : all ? '' : 'Finish all 3 for a bonus of 30 min of income.') + '</small></p>';
  if (all && !d.all) h += '<button class="claim" data-k="all">Claim bonus +' + yen(Math.max(500, baseIncome() * 1800)) + '</button>';
  if (adsOk()) h += '<div class="dtask">Watch a short ad for a ' + BOOST_MIN + ' min Festival Boost (x2 income)<br><button class="claim" data-k="ad">▶ Watch ad</button></div>';
  return h;
}
function openDaily() {
  audioInit();
  showModal('Daily Goals', dailyHtml(), 'Close');
  $('mBody').onclick = e => {
    const k = e.target.dataset && e.target.dataset.k; if (k === undefined) return;
    if (k === 'ad') { showRewarded(); return; }
    if (k === 'all') { if (!S.daily.all) { S.daily.all = true; earn(Math.max(500, baseIncome() * 1800)); sfx.claim(); } }
    else { const t = S.daily.tasks[+k]; if (t && !t.got && taskProg(t) >= t.n) { t.got = true; addBoost(BOOST_MIN); sfx.claim(); toast('Festival Boost! All income x2'); } }
    $('mBody').innerHTML = dailyHtml(); save();
  };
}
$('btnDaily').addEventListener('click', openDaily);
$('btnDraw').addEventListener('click', () => { audioInit(); openDraw(); });
function adsOk() { try { return !!(SDK && SDK.ad && SDK.environment !== 'disabled'); } catch (e) { return false; } }
function adPause(on) {
  adPlaying = on; gpSync();
  if (AU.ctx) { if (on) AU.ctx.suspend(); else if (!document.hidden) AU.ctx.resume(); }
}
function showRewarded() {
  if (!adsOk()) return;
  try {
    SDK.ad.requestAd('rewarded', {
      adStarted: () => adPause(true),
      adFinished: () => { adPause(false); addBoost(BOOST_MIN); sfx.claim(); toast('Festival Boost! All income x2 for ' + BOOST_MIN + ' min'); save(); if (!$('modal').classList.contains('hidden')) $('mBody').innerHTML = dailyHtml(); },
      adError: () => { adPause(false); toast('No ad available right now. Try again later.'); },
    });
  } catch (e) { adPause(false); }
}
function soundLabels() { $('btnSound').innerHTML = (S.mute ? '🔇' : '🔊') + '<span class="pl"> Sound</span>'; $('btnMusic').innerHTML = (S.music ? '🎵' : '✕') + '<span class="pl"> Music</span>'; $('btnSound').classList.toggle('off', S.mute); $('btnMusic').classList.toggle('off', !S.music); }
$('btnSound').addEventListener('click', () => { S.mute = !S.mute; audioInit(); setVolumes(); soundLabels(); save(); });
$('btnMusic').addEventListener('click', () => { S.music = !S.music; audioInit(); setVolumes(); soundLabels(); save(); });

function updateTop() {
  setText($('money'), yen(S.money));
  const ips = incomePerSec(true);
  setText($('rate'), ips > 0 ? yen(ips) + ' / sec' : 'tap stalls to cook');
  const left = S.boostUntil - Date.now(), rush = critic.rushUntil - perfNow(), fz = lantern.frenzyUntil - perfNow(), kr = lantern.speedUntil - perfNow(), rb = lantern.rainbowUntil - perfNow();
  $('boost').classList.toggle('hidden', left <= 0 && rush <= 0 && fz <= 0 && kr <= 0 && !(rb > 0));
  if (rb > 0) setText($('boost'), 'RAINBOW x77 · ' + Math.ceil(rb / 1000) + 's');
  else if (fz > 0) setText($('boost'), 'FRENZY x3 · ' + Math.ceil(fz / 1000) + 's');
  else if (kr > 0) setText($('boost'), 'COOK x5 · ' + Math.ceil(kr / 1000) + 's');
  else if (rush > 0) setText($('boost'), 'RUSH x3 · ' + Math.ceil(rush / 1000) + 's');
  else if (left > 0) setText($('boost'), 'Festival x2 · ' + fmtTime(left / 1000));
  const d = S.daily, canClaim = d && (d.tasks.some(t => !t.got && taskProg(t) >= t.n) || (!d.all && d.tasks.every(t => t.got)));
  $('dailyDot').classList.toggle('hidden', !canClaim);
  $('perkDot').classList.toggle('hidden', !S.perkOffer);
  const cm = comboMult(), ce = $('combo');
  ce.classList.toggle('hidden', combo.n < 2);
  if (combo.n >= 2) { setText($('comboTxt'), 'COMBO x' + cm.toFixed(2)); $('comboBar').style.width = Math.min(100, combo.n / COMBO_MAX * 100) + '%'; ce.classList.toggle('hot', combo.n >= 30); }
}

// ---------- Main loop ----------
let last = perfNow(), uiAcc = 0, saveAcc = 0;
function frame(now) {
  requestAnimationFrame(frame); // first, so one bad frame can't stop the game
  let dt = Math.min(0.25, Math.max(0, (now - last) / 1000)); last = now; DT_NOW = dt;
  const t = now / 1000;
  if (adPlaying) return;
  try { step(dt); render(dt, t); } catch (e) { console.error(e); }
  uiAcc += dt; saveAcc += dt;
  if (toastT > 0) { toastT -= dt; toastAge += dt; if (toastQ.length && toastAge >= 1.2) showToast(toastQ.shift()); else if (toastT <= 0) $('toast').classList.add('hidden'); }
  if (bump > 0) { moneyEl.style.transform = 'scale(' + (1 + bump * 0.12) + ')'; bump = Math.max(0, bump - dt * 5); if (!bump) moneyEl.style.transform = ''; }
  if (uiAcc > 0.1) applyIntro();
  placeStreetCards();
  updateHand();
  if (uiAcc > 0.1) {
    uiAcc = 0;
    if (checkNewDay() && introFlags().extras) toast('New day! Fresh Daily Goals are up.');
    updateTop(); updateStallRows(); updateStreetCards(); updateGoal(); updateUpgrades(); checkAch();
    if (curTab === 'district') { if (dirty) buildDistrict(); else updateDistrictLive(); }
    dirty = false;
  }
  if (saveAcc > 5) { saveAcc = 0; save(); }
}

// Large background gaps (tab hidden): settle like offline time on return; pause audio while hidden.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { save(); if (AU.ctx) AU.ctx.suspend(); }
  else { offlineCatchUp(); last = perfNow(); lastInput = perfNow(); if (AU.ctx && !adPlaying) AU.ctx.resume(); }
  gpSync();
});
window.addEventListener('pagehide', save);
document.addEventListener('pointerdown', () => { lastInput = perfNow(); }, true);
window.addEventListener('resize', resize);
if (window.ResizeObserver) { const ro = new ResizeObserver(() => measureUi()); ro.observe(document.getElementById('top')); ro.observe(goalEl); } // the goal card grows when Claim shows
// Space = tap the stall that needs it (VIP first). Arrow/space never scroll the page around the game.
window.addEventListener('keydown', e => {
  if (e.key && e.key.length === 1 && /[a-z]/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
    keyBuf = (keyBuf + e.key.toUpperCase()).slice(-12);
    if (/(RAMEN|YAKITORI|ODEN|TAKOYAKI|GYOZA|TAIYAKI|KAKIGORI|OCHA|MATCHA|YATAI)$/.test(keyBuf) && secret('word')) {
      const v = Math.max(300, baseIncome() * 120); earn(v); keyBuf = '';
      STALLS.forEach((s, j) => { const f = stallFx[j]; f.open = 1; if (f.box) sparks(f.cx, f.top + f.box.h * 0.4, s.color, 10); });
      sfx.critic(); toast('The whole street lights up! +' + yen(v)); save();
    }
  }
  if (['ArrowUp', 'ArrowDown', ' '].includes(e.key) && e.target === document.body) e.preventDefault();
  if (e.key !== ' ' || e.repeat || !$('modal').classList.contains('hidden')) return;
  if (e.target !== document.body && !(e.target.tagName === 'BUTTON' && e.target.closest('#top, .tabs, #buyrow, .scard, #goal, .row'))) return;
  e.preventDefault();
  if (lantern.active && lantern.t > 0.3 && lantern.x > area.x && lantern.x < area.x + area.w) { catchLantern(); return; }
  const i = critic.active ? critic.stall : S.stalls.findIndex(s => s.n > 0 && !s.cook);
  if (i >= 0) { const fx = stallFx[i]; tapStall(i, fx.cx, fx.box ? fx.box.y + fx.box.h * 0.6 : 0); }
});
// after a mouse click on a button, give focus back to the page so Space keeps cooking
document.addEventListener('pointerup', e => { if (e.pointerType === 'mouse' && e.target.closest && e.target.closest('button')) setTimeout(() => { if (document.activeElement && document.activeElement.tagName === 'BUTTON') document.activeElement.blur(); }, 0); });
try { if (SDK && SDK.game && SDK.game.addSettingsChangeListener) SDK.game.addSettingsChangeListener(() => setVolumes()); } catch (e) {}

// ---------- Boot ----------
buildStallRows();
document.querySelectorAll('.bm').forEach(x => x.classList.toggle('active', x.dataset.m === S.buyMode));
soundLabels();
resize();
applyIntro();
const isNewDay = checkNewDay();
if (TRAILER) runTrailer(); else offlineCatchUp();
if (isNewDay && S.stats.cycles > 0 && introFlags().extras && $('modal').classList.contains('hidden')) toast('New day! Fresh Daily Goals are up.');
save();
if (!FRAMES) requestAnimationFrame(frame);
if (!artPending) artReady();
}
