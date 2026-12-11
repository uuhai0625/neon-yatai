/* Neon Yatai — idle food-stall tycoon on a rainy neon street. Vanilla JS + Canvas, no assets. */
// Saves go through the CrazyGames SDK Data Module (same API as localStorage, synced to the player's account).
// Without the SDK (local dev, other hosts) or if init fails/stalls, plain localStorage is used.
let STORE = window.localStorage, SDK = null;
(async () => {
  try {
    if (window.CrazyGames && window.CrazyGames.SDK) {
      await Promise.race([window.CrazyGames.SDK.init(), new Promise((_, no) => setTimeout(() => no(new Error('sdk timeout')), 5000))]);
      SDK = window.CrazyGames.SDK;
      if (SDK.environment !== 'disabled' && SDK.data) {
        STORE = SDK.data;
        // one-time migration of a save made before the Data Module existed
        if (!STORE.getItem('neonYatai_v1')) { const old = localStorage.getItem('neonYatai_v1'); if (old) STORE.setItem('neonYatai_v1', old); }
      }
    }
  } catch (e) { SDK = null; STORE = window.localStorage; }
  startGame();
})();
function startGame() {
'use strict';
// ?trailer&w=1920&h=1080[&rec] = scripted 18s showcase for the hover video (no save, no UI, no cursor)
const QS = new URLSearchParams(location.search), TRAILER = QS.has('trailer');
const TW = +QS.get('w') || 1920, TH = +QS.get('h') || 1080;
const FRAMES = TRAILER && QS.has('frames'); // render frame-by-frame at a fixed 1/60 s and upload each one
let SIMCLOCK = null;

// ---------- Data ----------
const STALLS = [
  { id: 'ramen',    name: 'Ramen Cart',     sign: 'ラーメン', icon: '🍜', color: '#ff3fa4', base: 5,     g: 1.07, time: 1,    rev: 1,     cook: 1e3 },
  { id: 'yakitori', name: 'Yakitori Grill', sign: '焼き鳥',   icon: '🍗', color: '#ffb02e', base: 100,   g: 1.15, time: 3,    rev: 60,    cook: 20e3 },
  { id: 'oden',     name: 'Oden Pot',       sign: 'おでん',   icon: '🍢', color: '#2ff3ff', base: 2.5e3, g: 1.14, time: 6,    rev: 900,   cook: 400e3 },
  { id: 'takoyaki', name: 'Takoyaki Stand', sign: 'たこ焼き', icon: '🐙', color: '#9b5cff', base: 60e3,  g: 1.13, time: 12,   rev: 12e3,  cook: 8e6 },
  { id: 'gyoza',    name: 'Gyoza Stall',    sign: '餃子',     icon: '🥟', color: '#5cff8a', base: 1.5e6, g: 1.12, time: 24,   rev: 160e3, cook: 200e6 },
  { id: 'taiyaki',  name: 'Taiyaki Window', sign: 'たい焼き', icon: '🐟', color: '#ff6a3d', base: 40e6,  g: 1.11, time: 96,   rev: 3.2e6, cook: 5e9 },
  { id: 'kakigori', name: 'Kakigori Booth', sign: 'かき氷',   icon: '🍧', color: '#7ad7ff', base: 1e9,   g: 1.10, time: 384,  rev: 50e6,  cook: 120e9 },
  { id: 'sake',     name: 'Neon Tea House', sign: 'お茶',     icon: '🍵', color: '#ff2e5b', base: 30e9,  g: 1.09, time: 1536, rev: 1.2e9, cook: 3e12 },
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

const SAVE_KEY = 'neonYatai_v1';
const FAME_BONUS = 0.1;
const FAME_BASE = 2e8; // first Fame at ¥200M (aim: 15-20 min for a real player)

// ---------- State ----------
function freshState() {
  return {
    money: 0, runEarned: 0, allEarned: 0, fame: 0, district: 1,
    stalls: STALLS.map((_, i) => ({ n: i === 0 ? 1 : 0, cook: false, prog: 0, run: false })),
    ups: [], goal: 0,
    stats: { cycles: 0, buys: 0, critics: 0, playSec: 0, taps: 0 },
    daily: null, streak: 0, lastDay: '',
    boostUntil: 0, lastSave: Date.now(), mute: false, buyMode: '1',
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
    s.stalls = STALLS.map((_, i) => Object.assign({ n: 0, cook: false, prog: 0, run: false }, (d.stalls || [])[i] || {}));
    return s;
  } catch (e) { return null; }
}
function save() {
  if (TRAILER) return;
  S.lastSave = Date.now();
  try { STORE.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* storage full or blocked */ }
}

// ---------- Economy ----------
const fameMult = () => 1 + S.fame * FAME_BONUS;
const boostMult = () => (Date.now() < S.boostUntil ? 2 : 1);
const globalMult = () => fameMult() * boostMult() * (critic.rushUntil > perfNow() ? 3 : 1);
function stallMult(i) {
  let m = 1;
  for (const id of S.ups) { const u = UPGRADES.find(x => x.id === id); if (u && u.mult && (u.stall === i || u.stall === -1)) m *= u.mult; }
  return m;
}
function speedLevel(i) { const n = S.stalls[i].n; let k = 0; for (const t of SPEED_AT) if (n >= t) k++; return k; }
const cycleTime = i => STALLS[i].time / Math.pow(2, speedLevel(i));
const nextSpeedAt = i => SPEED_AT.find(t => S.stalls[i].n < t);
const cycleRev = (i, gm = globalMult()) => STALLS[i].rev * S.stalls[i].n * stallMult(i) * gm;
function incomePerSec(onlyCooked = true, gm = globalMult()) {
  let t = 0;
  STALLS.forEach((_, i) => { const st = S.stalls[i]; if (st.n > 0 && (st.cook || !onlyCooked)) t += cycleRev(i, gm) / cycleTime(i); });
  return t;
}
function offlineCapH() { let h = 4; for (const id of S.ups) { const u = UPGRADES.find(x => x.id === id); if (u && u.off) h = Math.max(h, u.off); } return h; }
function costFor(i, k) {
  const s = STALLS[i], n = S.stalls[i].n;
  return s.base * Math.pow(s.g, n) * (Math.pow(s.g, k) - 1) / (s.g - 1);
}
function maxAffordable(i) {
  const s = STALLS[i], n = S.stalls[i].n;
  const k = Math.floor(Math.log(S.money * (s.g - 1) / (s.base * Math.pow(s.g, n)) + 1) / Math.log(s.g));
  return Math.max(0, k);
}
function buyAmount(i) {
  if (S.buyMode === 'max') return Math.max(1, maxAffordable(i));
  return +S.buyMode;
}
function earn(v) { S.money += v; S.runEarned += v; S.allEarned += v; }
const fameGain = () => Math.floor(Math.sqrt(S.runEarned / FAME_BASE));

// ---------- Formatting ----------
const SUF = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
function fmt(n) {
  if (!isFinite(n)) return '∞';
  if (n < 1000) return n < 10 && n % 1 ? n.toFixed(1) : Math.floor(n).toString();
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

// ---------- Sound (tiny WebAudio blips) ----------
let ac = null;
function blip(freq = 660, dur = 0.08, type = 'square', vol = 0.05) {
  if (S.mute) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = freq; g.gain.value = vol;
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + dur);
  } catch (e) { /* audio unavailable */ }
}
const sfx = {
  buy: () => blip(880, 0.07), cash: () => blip(1320, 0.05, 'triangle', 0.04),
  claim: () => { blip(660, 0.08); setTimeout(() => blip(990, 0.12), 80); },
  critic: () => { blip(523, 0.08, 'triangle'); setTimeout(() => blip(784, 0.08, 'triangle'), 70); setTimeout(() => blip(1046, 0.15, 'triangle'), 140); },
};

// ---------- Goals (first-session guide) ----------
const own = (i, k) => s => [Math.min(s.stalls[i].n, k), k];
const GOALS = [
  { t: 'Tap the Ramen Cart to cook a bowl', c: s => [Math.min(s.stats.cycles, 1), 1], r: 5 },
  { t: 'Own 5 Ramen Carts', c: own(0, 5), r: 10 },
  { t: 'Own 10 Ramen Carts (cooks 2x faster!)', c: own(0, 10), r: 30 },
  { t: 'Open the Yakitori Grill', c: own(1, 1), r: 40 },
  { t: 'Hire a Ramen cook — works even when you’re away', c: s => [s.stalls[0].cook ? 1 : 0, 1], r: 100 },
  { t: 'Own 25 Ramen Carts', c: own(0, 25), r: 300 },
  { t: 'Own 10 Yakitori Grills', c: own(1, 10), r: 500 },
  { t: 'Open the Oden Pot', c: own(2, 1), r: 800 },
  { t: 'Hire a Yakitori cook', c: s => [s.stalls[1].cook ? 1 : 0, 1], r: 2e3 },
  { t: 'Catch a Night Critic (glowing lantern)', c: s => [Math.min(s.stats.critics, 1), 1], r: 3e3 },
  { t: 'Buy a Neon Sign upgrade', c: s => [Math.min(s.ups.filter(id => !id.startsWith('off')).length, 1), 1], r: 5e3 },
  { t: 'Open the Takoyaki Stand', c: own(3, 1), r: 10e3 },
  { t: 'Hire an Oden cook', c: s => [s.stalls[2].cook ? 1 : 0, 1], r: 30e3 },
  { t: 'Own 50 Ramen Carts', c: own(0, 50), r: 60e3 },
  { t: 'Buy the Night Shift Roster (8h offline)', c: s => [s.ups.includes('off_1') ? 1 : 0, 1], r: 100e3 },
  { t: 'Open the Gyoza Stall', c: own(4, 1), r: 300e3 },
  { t: 'Hire 5 cooks', c: s => [Math.min(s.stalls.filter(x => x.cook).length, 5), 5], r: 1e6 },
  { t: 'Own 25 Oden Pots', c: own(2, 25), r: 2e6 },
  { t: 'Open the Taiyaki Window', c: own(5, 1), r: 5e6 },
  { t: 'Earn ¥100M on this street', c: s => [Math.min(s.runEarned, 1e8), 1e8], r: 20e6 },
  { t: 'Open the Kakigori Booth', c: own(6, 1), r: 60e6 },
  { t: 'Move to a new district (District tab)', c: s => [s.district > 1 ? 1 : 0, 1], r: 0 },
];
function endlessGoal(k) {
  // after the guide: rolling "own N of stall X" goals
  const i = k % STALLS.length, tier = Math.floor(k / STALLS.length) + 1;
  const n = [25, 50, 100, 150, 200, 300, 400, 500][Math.min(tier - 1, 7)];
  return { t: 'Own ' + n + ' ' + STALLS[i].name + 's', c: own(i, n), r: -60 };
}
const curGoal = () => S.goal < GOALS.length ? GOALS[S.goal] : endlessGoal(S.goal - GOALS.length);
function goalReward(g) { return g.r < 0 ? Math.max(1e3, incomePerSec(false) * -g.r) : Math.max(g.r, incomePerSec(false) * 20); }

// ---------- Daily goals ----------
const today = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
function makeDaily() {
  const ips = Math.max(5, incomePerSec(false));
  const pool = [
    { k: 'cycles', t: 'Serve 300 orders', n: 300 },
    { k: 'buys', t: 'Buy 30 stalls', n: 30 },
    { k: 'critics', t: 'Catch 3 Night Critics', n: 3 },
    { k: 'playSec', t: 'Run your street for 5 minutes', n: 300 },
    { k: 'earned', t: 'Earn ' + yen(ips * 600), n: ips * 600 },
    { k: 'taps', t: 'Tap stalls 50 times', n: 50 },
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
function addBoost(min) { S.boostUntil = Math.max(Date.now(), S.boostUntil) + min * 60e3; }

// ---------- Night Critic (golden lantern event) ----------
const perfNow = () => (SIMCLOCK !== null ? SIMCLOCK : performance.now());
const critic = { active: false, x: 0, y: 0, t: 0, next: perfNow() + 40e3, rushUntil: 0 };
function spawnCritic() {
  critic.active = true; critic.t = 0; critic.x = area.x - 30; critic.y = area.y + area.h * (0.18 + Math.random() * 0.15);
}
function catchCritic() {
  critic.active = false; critic.next = perfNow() + 50e3 + Math.random() * 50e3;
  S.stats.critics++; sfx.critic();
  if (Math.random() < 0.5 || incomePerSec(false) < 1) {
    const v = Math.max(50, incomePerSec(false) * 60);
    earn(v); toast('Night Critic loved it! +' + yen(v)); floatText(yen(v), critic.x, critic.y, '#ffd35a');
  } else {
    critic.rushUntil = perfNow() + 20e3; toast('Critic’s review! Rush hour: x3 income for 20s'); floatText('RUSH x3', critic.x, critic.y, '#ffd35a');
  }
}

// ---------- Actions ----------
function tapStall(i) {
  const st = S.stalls[i];
  if (st.n <= 0) return;
  S.stats.taps++;
  if (!st.run && !st.cook) { st.run = true; st.prog = 0; blip(520 + i * 60, 0.04, 'triangle', 0.03); }
  stallFx[i].pulse = 1;
}
function buyStall(i) {
  const k = buyAmount(i), c = costFor(i, k);
  if (S.money < c) return;
  S.money -= c; S.stalls[i].n += k; S.stats.buys += k; sfx.buy();
  if (S.stalls[i].n === k) toast(STALLS[i].name + ' is open!');
  const sp = SPEED_AT.find(t => S.stalls[i].n >= t && S.stalls[i].n - k < t);
  if (sp) toast(STALLS[i].name + ': ' + sp + ' owned — cooking speed x2!');
  dirty = true;
}
function hireCook(i) {
  const st = S.stalls[i];
  if (st.cook || st.n <= 0 || S.money < STALLS[i].cook) return;
  S.money -= STALLS[i].cook; st.cook = true; st.run = true; sfx.claim(); toast('Cook hired! ' + STALLS[i].name + ' now runs by itself.'); dirty = true;
}
function buyUpgrade(id) {
  const u = UPGRADES.find(x => x.id === id);
  if (!u || S.ups.includes(id) || S.money < u.cost) return;
  S.money -= u.cost; S.ups.push(id); sfx.claim(); toast(u.name + ': ' + u.desc); dirty = true;
}
function moveDistrict() {
  const g = fameGain();
  if (g < 1) return;
  const keep = { fame: S.fame + g, district: S.district + 1, allEarned: S.allEarned, stats: S.stats, daily: S.daily,
    streak: S.streak, lastDay: S.lastDay, mute: S.mute, buyMode: S.buyMode, goal: S.goal, boostUntil: S.boostUntil };
  S = Object.assign(freshState(), keep);
  sfx.critic(); dirty = true; buildStallRows(); buildBg();
  showModal('Welcome to District ' + S.district, '<p>Your Street Fame is now <b>' + S.fame + '</b>.</p><div class="amt">+' + Math.round(S.fame * FAME_BONUS * 100) + '% income</div><p>Bigger crowds, same rain. Build it back up — faster this time.</p>');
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
      st.prog = st.cook ? st.prog - cycles : 0;
      if (!st.cook) st.run = false;
      const v = cycleRev(i, gm) * cycles;
      earn(v); S.stats.cycles += cycles;
      const fx = stallFx[i]; fx.acc += v;
      if (perfNow() - fx.lastFloat > 350) { floatText('+' + yen(fx.acc), fx.cx, fx.top, STALLS[i].color); fx.acc = 0; fx.lastFloat = perfNow(); }
      fx.steam = 1;
      if (ct > 0.3 && !st.cook) sfx.cash();
    }
  });
  S.stats.playSec += dt;
  if (!critic.active && perfNow() > critic.next && S.stats.cycles > 0) spawnCritic();
}

function offlineCatchUp() {
  const away = (Date.now() - S.lastSave) / 1000;
  if (away < 60) return;
  const capped = Math.min(away, offlineCapH() * 3600);
  const v = incomePerSec(true, fameMult()) * capped;
  S.stalls.forEach(st => { if (!st.cook) { st.run = false; st.prog = 0; } });
  if (v <= 0) return;
  earn(v);
  showModal('Welcome back!', '<p>Your cooks kept the street running for ' + fmtTime(capped) +
    (away > capped ? ' (cap ' + offlineCapH() + 'h)' : '') + '.</p><div class="amt">+' + yen(v) + '</div>' +
    (offlineCapH() < 24 ? '<p><small>Buy Night Shift upgrades to earn for longer while away.</small></p>' : ''), 'Collect');
}

// ---------- Canvas: the street ----------
const cv = document.getElementById('street'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
const area = { x: 0, y: 0, w: 0, h: 0 };
let bgCanvas = null, rain = [], walkers = [], floats = [];
const stallFx = STALLS.map(() => ({ pulse: 0, steam: 0, acc: 0, lastFloat: 0, cx: 0, top: 0, box: null }));
const panelEl = document.getElementById('panel'), goalEl = document.getElementById('goal');

function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  if (TRAILER) { DPR = 1; W = TW; H = TH; }
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  const pr = panelEl.getBoundingClientRect();
  if (TRAILER) { area.x = 0; area.y = 0; area.w = W; area.h = H; }
  else if (pr.top > 10) { area.x = 0; area.y = 0; area.w = W; area.h = pr.top; }
  else { area.x = 0; area.y = 0; area.w = W - pr.width; area.h = H; }
  buildBg();
  rain = Array.from({ length: Math.round(area.w * area.h / 4000) }, () => ({ x: Math.random() * area.w, y: Math.random() * area.h, v: 500 + Math.random() * 400 }));
}

function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
const BG_SIGNS = ['夜市', 'ネオン', '屋台', '電気', '未来', '満腹', '湯気', '雨', '提灯', '食堂', '24時'];
function buildBg() {
  bgCanvas = document.createElement('canvas');
  bgCanvas.width = cv.width; bgCanvas.height = cv.height;
  const b = bgCanvas.getContext('2d'); b.scale(DPR, DPR);
  const { w, h } = area;
  const sky = b.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#05020c'); sky.addColorStop(0.55, '#1a0830'); sky.addColorStop(1, '#2b0a35');
  b.fillStyle = sky; b.fillRect(0, 0, w, h);
  const r = rng(7 + S.district);
  // far skyline
  for (let layer = 0; layer < 2; layer++) {
    let x = -10;
    while (x < w) {
      const bw = 30 + r() * 70, bh = h * (0.25 + r() * 0.35) * (layer ? 0.8 : 1);
      const top = h * 0.58 - bh;
      b.fillStyle = layer ? '#120722' : '#0b0418'; b.fillRect(x, top, bw, bh + h);
      for (let wy = top + 6; wy < h * 0.56; wy += 9) for (let wx = x + 4; wx < x + bw - 4; wx += 8)
        if (r() < 0.22) { b.fillStyle = r() < 0.5 ? 'rgba(255,180,90,0.5)' : 'rgba(120,220,255,0.35)'; b.fillRect(wx, wy, 3, 4); }
      if (r() < 0.45 && layer) { // vertical neon sign
        const txt = BG_SIGNS[Math.floor(r() * BG_SIGNS.length)], col = ['#ff3fa4', '#2ff3ff', '#ffd35a', '#9b5cff'][Math.floor(r() * 4)];
        const fs = Math.max(10, Math.min(18, bw / 3)), sx = x + bw / 2, sy = top + 14;
        b.save(); b.shadowColor = col; b.shadowBlur = 12; b.fillStyle = col; b.font = '800 ' + fs + 'px sans-serif'; b.textAlign = 'center';
        [...txt].forEach((ch, k) => b.fillText(ch, sx, sy + k * (fs + 2) + fs)); b.restore();
      }
      x += bw + 2;
    }
  }
  // wet street
  const g = b.createLinearGradient(0, h * 0.58, 0, h);
  g.addColorStop(0, '#1a0b28'); g.addColorStop(1, '#0a0512');
  b.fillStyle = g; b.fillRect(0, h * 0.58, w, h);
  b.strokeStyle = 'rgba(255,63,164,0.15)'; b.lineWidth = 1;
  for (let y = h * 0.6; y < h; y += 14) { b.beginPath(); b.moveTo(0, y); b.lineTo(w, y); b.stroke(); }
}

function slotRect(i) {
  const { x, y, w, h } = area;
  if (TRAILER && h > w) {
    const row = Math.floor(i / 2), col = i % 2, sc = 1 - row * 0.13;
    const sw = w / 3.5 * sc, sh = sw * 1.25, base = y + h * 0.96 - row * h * 0.205;
    const off = (sw * 0.62 + w * 0.06 * sc) * (col ? 1 : -1), sx = x + w / 2 + off - sw / 2; // rows converge up the street
    return { x: sx, y: base - sh, w: sw, h: sh };
  }
  const portrait = area.w === W && panelEl.getBoundingClientRect().top > 10;
  const front = i < 4, col = i % 4;
  const gr = goalEl.getBoundingClientRect();
  let top = y + (portrait ? 56 : 70), bottom = Math.min(y + h - 24, gr.top - 26);
  const tall = h > w;
  if (TRAILER) { top = y + h * (tall ? 0.44 : 0.16); bottom = y + h * (tall ? 0.93 : 0.92); }
  const usable = bottom - top;
  const scale = front ? 1 : 0.72;
  const sw = Math.min(w / (TRAILER && tall ? 4.25 : 4.6), usable * 0.62) * scale;
  const sh = sw * 1.25;
  const base = front ? bottom : top + usable * 0.52;
  const gap = (w - sw * 4) / 5;
  const sx = x + gap + col * (sw + gap) + (front ? 0 : sw * 0.2);
  return { x: sx, y: base - sh, w: sw, h: sh };
}

function drawStall(i, t) {
  const s = STALLS[i], st = S.stalls[i], fx = stallFx[i], r = slotRect(i);
  fx.box = r; fx.cx = r.x + r.w / 2; fx.top = r.y - r.h * 0.08;
  const open = st.n > 0;
  ctx.save();
  const pulse = fx.pulse; fx.pulse = Math.max(0, fx.pulse - 0.08);
  const sc = 1 + pulse * 0.04;
  ctx.translate(r.x + r.w / 2, r.y + r.h); ctx.scale(sc, sc); ctx.translate(-r.w / 2, -r.h);
  const w = r.w, h = r.h;
  // reflection
  if (open) { ctx.fillStyle = s.color + '22'; ctx.fillRect(w * 0.05, h, w * 0.9, h * 0.18); }
  // cart body
  ctx.fillStyle = open ? '#2a1620' : '#151019';
  ctx.fillRect(w * 0.06, h * 0.55, w * 0.88, h * 0.4);
  ctx.strokeStyle = open ? s.color : '#3a3044'; ctx.lineWidth = 2;
  if (open) { ctx.shadowColor = s.color; ctx.shadowBlur = 10; }
  ctx.strokeRect(w * 0.06, h * 0.55, w * 0.88, h * 0.4); ctx.shadowBlur = 0;
  // counter
  ctx.fillStyle = open ? '#4a2c22' : '#221a26'; ctx.fillRect(0, h * 0.53, w, h * 0.05);
  // posts
  ctx.fillStyle = open ? '#3b2418' : '#1d1722'; ctx.fillRect(w * 0.08, h * 0.2, w * 0.04, h * 0.35); ctx.fillRect(w * 0.88, h * 0.2, w * 0.04, h * 0.35);
  // wheels
  ctx.fillStyle = '#0d0a10'; ctx.strokeStyle = open ? '#6a4a3a' : '#2d2533';
  [0.22, 0.78].forEach(px => { ctx.beginPath(); ctx.arc(w * px, h * 0.95, w * 0.08, 0, 7); ctx.fill(); ctx.stroke(); });
  if (open) {
    // noren curtain
    const nN = 4;
    for (let k = 0; k < nN; k++) {
      const nx = w * 0.12 + k * (w * 0.76 / nN);
      ctx.fillStyle = k % 2 ? s.color + 'cc' : s.color + '99';
      ctx.fillRect(nx + 1, h * 0.24, w * 0.76 / nN - 2, h * 0.16 + Math.sin(t * 2 + k) * 1.5);
    }
    // inside glow + cook
    ctx.fillStyle = 'rgba(255,190,120,0.18)'; ctx.fillRect(w * 0.12, h * 0.4, w * 0.76, h * 0.13);
    if (st.cook) {
      ctx.fillStyle = '#120a14'; ctx.beginPath(); ctx.arc(w * 0.5, h * 0.45, w * 0.06, 0, 7); ctx.fill();
      ctx.fillRect(w * 0.43, h * 0.47, w * 0.14, h * 0.07);
      ctx.fillStyle = '#fff'; ctx.fillRect(w * 0.44, h * 0.405, w * 0.12, h * 0.02); // headband
    }
  }
  // roof
  ctx.beginPath(); ctx.moveTo(-w * 0.04, h * 0.24); ctx.lineTo(w * 1.04, h * 0.24); ctx.lineTo(w * 0.9, h * 0.12); ctx.lineTo(w * 0.1, h * 0.12); ctx.closePath();
  ctx.fillStyle = open ? '#1c0f24' : '#120d16'; ctx.fill();
  ctx.strokeStyle = open ? s.color : '#2d2533'; ctx.lineWidth = 2; if (open) { ctx.shadowColor = s.color; ctx.shadowBlur = 14; } ctx.stroke(); ctx.shadowBlur = 0;
  // sign
  const flick = open ? (Math.sin(t * 13 + i * 3) > 0.97 ? 0.4 : 1) : 0.25;
  ctx.globalAlpha = flick;
  ctx.fillStyle = '#0a0610'; ctx.fillRect(w * 0.15, -h * 0.02, w * 0.7, h * 0.13);
  ctx.strokeStyle = open ? s.color : '#3a3044'; ctx.strokeRect(w * 0.15, -h * 0.02, w * 0.7, h * 0.13);
  ctx.font = '900 ' + Math.round(h * 0.085) + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = open ? '#fff' : '#5a4f66'; if (open) { ctx.shadowColor = s.color; ctx.shadowBlur = 16; }
  ctx.fillText(s.sign, w * 0.5, h * 0.045); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  // lantern
  if (open) {
    const sw2 = Math.sin(t * 1.6 + i) * 2;
    ctx.fillStyle = '#ff3b3b'; ctx.shadowColor = '#ff5050'; ctx.shadowBlur = 16;
    ctx.beginPath(); ctx.ellipse(w * 0.96 + sw2, h * 0.34, w * 0.05, h * 0.06, 0, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
    // steam
    if (fx.steam > 0 || st.run) {
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.15 + fx.steam * 0.35) + ')'; ctx.lineWidth = 2;
      for (let k = 0; k < 3; k++) {
        const bx = w * (0.35 + k * 0.15), ph = t * 3 + k * 2;
        ctx.beginPath(); ctx.moveTo(bx, h * 0.24);
        ctx.bezierCurveTo(bx + Math.sin(ph) * 6, h * 0.17, bx - Math.sin(ph) * 6, h * 0.12, bx + Math.sin(ph + 1) * 4, h * 0.06); ctx.stroke();
      }
      fx.steam = Math.max(0, fx.steam - 0.03);
    }
    // progress on the counter
    if (st.run) {
      const ct = cycleTime(i);
      const p = ct < 0.15 ? 1 : st.prog;
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(w * 0.1, h * 0.6, w * 0.8, h * 0.04);
      ctx.fillStyle = s.color; ctx.fillRect(w * 0.1, h * 0.6, w * 0.8 * p, h * 0.04);
    } else if (!st.cook) {
      // "tap me" hint
      const a = 0.5 + Math.sin(t * 6) * 0.5;
      ctx.fillStyle = 'rgba(255,211,90,' + a + ')'; ctx.font = '900 ' + Math.round(h * 0.08) + 'px sans-serif';
      ctx.fillText('TAP!', w * 0.5, h * 0.74);
    }
    ctx.fillStyle = '#fff'; ctx.font = '800 ' + Math.round(h * 0.07) + 'px sans-serif';
    ctx.fillText('x' + st.n, w * 0.5, h * 0.86);
  } else {
    ctx.fillStyle = '#5a4f66'; ctx.font = '800 ' + Math.round(h * 0.065) + 'px sans-serif';
    ctx.fillText('FOR RENT', w * 0.5, h * 0.68);
    ctx.fillText(yen(STALLS[i].base), w * 0.5, h * 0.8);
  }
  ctx.restore();
}

function drawWalkers(dt, t) {
  const want = Math.min(14, 2 + Math.floor(Math.log10(1 + incomePerSec(false)) * 2));
  if (walkers.length < want && Math.random() < dt * 0.8) {
    const dir = Math.random() < 0.5 ? 1 : -1;
    walkers.push({ x: dir > 0 ? area.x - 20 : area.x + area.w + 20, dir, v: 25 + Math.random() * 30, umb: Math.random() < 0.6,
      col: ['#ff3fa4', '#2ff3ff', '#ffd35a', '#9b5cff', '#5cff8a'][Math.floor(Math.random() * 5)], s: 0.8 + Math.random() * 0.4 });
  }
  const fr = slotRect(0), by = fr.y + fr.h + 14;
  walkers = walkers.filter(p => p.x > area.x - 40 && p.x < area.x + area.w + 40);
  for (const p of walkers) {
    p.x += p.dir * p.v * dt;
    const s = p.s * Math.max(0.7, fr.h / 160), bob = Math.abs(Math.sin(t * 6 + p.x * 0.05)) * 2;
    ctx.fillStyle = '#05030a';
    ctx.beginPath(); ctx.arc(p.x, by - 30 * s - bob, 5 * s, 0, 7); ctx.fill();
    ctx.fillRect(p.x - 5 * s, by - 25 * s - bob, 10 * s, 18 * s);
    ctx.fillRect(p.x - 4 * s, by - 8 * s, 3 * s, 8 * s); ctx.fillRect(p.x + 1 * s, by - 8 * s, 3 * s, 8 * s);
    if (p.umb) {
      ctx.strokeStyle = p.col; ctx.shadowColor = p.col; ctx.shadowBlur = 8; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, by - 38 * s - bob, 13 * s, Math.PI, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x, by - 38 * s - bob); ctx.lineTo(p.x, by - 22 * s - bob); ctx.stroke(); ctx.shadowBlur = 0;
    }
  }
}

function drawCritic(dt, t) {
  if (!critic.active) return;
  critic.t += dt; critic.x += 55 * dt;
  const y = critic.y + Math.sin(t * 2) * 8;
  if (critic.x > area.x + area.w + 30) { critic.active = false; critic.next = perfNow() + 40e3 + Math.random() * 40e3; return; }
  const r = Math.max(16, area.h * 0.035);
  ctx.save(); ctx.shadowColor = '#ffd35a'; ctx.shadowBlur = 30 + Math.sin(t * 8) * 10;
  ctx.fillStyle = '#ffcf4a'; ctx.beginPath(); ctx.ellipse(critic.x, y, r * 0.8, r, 0, 0, 7); ctx.fill();
  ctx.shadowBlur = 0; ctx.fillStyle = '#7a3a00'; ctx.fillRect(critic.x - r * 0.5, y - r - 3, r, 4); ctx.fillRect(critic.x - r * 0.5, y + r - 1, r, 4);
  ctx.fillStyle = '#7a3a00'; ctx.font = '900 ' + Math.round(r) + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('★', critic.x, y + 1);
  ctx.restore();
  critic.drawY = y; critic.r = r;
}

function floatText(txt, x, y, col) { floats.push({ txt, x, y, col, a: 1 }); if (floats.length > 40) floats.shift(); }

function render(dt, t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (bgCanvas) ctx.drawImage(bgCanvas, 0, 0);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.save(); ctx.beginPath(); ctx.rect(area.x, area.y, area.w, area.h); ctx.clip();
  // back row then front row
  for (const i of (TRAILER && area.h > area.w ? [6, 7, 4, 5, 2, 3, 0, 1] : [4, 5, 6, 7, 0, 1, 2, 3])) drawStall(i, t);
  drawWalkers(dt, t);
  drawCritic(dt, t);
  // rain
  ctx.strokeStyle = 'rgba(170,200,255,0.25)'; ctx.lineWidth = 1; ctx.beginPath();
  for (const d of rain) {
    d.y += d.v * dt; d.x -= d.v * dt * 0.15;
    if (d.y > area.h) { d.y = -10; d.x = Math.random() * (area.w + 60); }
    ctx.moveTo(d.x, d.y); ctx.lineTo(d.x + 2, d.y - 12);
  }
  ctx.stroke();
  // floating income
  ctx.textAlign = 'center'; ctx.font = '900 ' + (TRAILER ? Math.round(Math.max(16, Math.min(W, H) / 32)) : 16) + 'px sans-serif';
  for (const f of floats) {
    f.y -= 30 * dt; f.a -= dt * 0.9;
    ctx.globalAlpha = Math.max(0, f.a); ctx.fillStyle = f.col; ctx.shadowColor = f.col; ctx.shadowBlur = 8; ctx.fillText(f.txt, f.x, f.y);
  }
  ctx.globalAlpha = 1; ctx.shadowBlur = 0;
  floats = floats.filter(f => f.a > 0);
  if (TRAILER) drawTrailerHud();
  // district label
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.font = '700 12px sans-serif'; ctx.textAlign = 'right';
  ctx.fillText('DISTRICT ' + S.district + (S.fame ? '  ·  FAME ' + S.fame : ''), area.x + area.w - 10, area.y + area.h - 8);
  ctx.restore();
}

function drawTrailerHud() {
  const fs = Math.round(Math.min(W, H) / 13);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.font = '900 ' + fs + 'px system-ui, sans-serif'; ctx.fillStyle = '#f3ecff'; ctx.shadowColor = '#ff3fa4'; ctx.shadowBlur = 18;
  ctx.fillText(yen(S.money), fs * 0.5, fs * 1.25);
  ctx.font = '700 ' + Math.round(fs * 0.42) + 'px system-ui, sans-serif'; ctx.fillStyle = '#2ff3ff'; ctx.shadowColor = '#2ff3ff'; ctx.shadowBlur = 8;
  ctx.fillText(yen(incomePerSec(false)) + ' / sec', fs * 0.55, fs * 1.85);
  ctx.shadowBlur = 0;
  for (const fx of stallFx) if (fx.ring > 0 && fx.box) { // tap ripple instead of a cursor
    const r = (1 - fx.ring) * fx.box.w * 0.6 + 10;
    ctx.strokeStyle = 'rgba(255,211,90,' + fx.ring + ')'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(fx.cx, fx.box.y + fx.box.h * 0.6, r, 0, 7); ctx.stroke(); fx.ring -= 0.04;
  }
}

function runTrailer() {
  document.body.classList.add('trailer');
  const events = [];
  const at = (sec, fn) => (FRAMES ? events.push({ sec, fn }) : setTimeout(fn, sec * 1000));
  const tap = i => { tapStall(i); stallFx[i].ring = 1; };
  const open = (i, n) => { S.stalls[i].n = n; S.stalls[i].run = true; stallFx[i].pulse = 1; stallFx[i].ring = 1; sfx.buy(); };
  critic.next = Infinity; S.boostUntil = 0;
  [0.3, 1.4, 2.5].forEach(t0 => at(t0, () => tap(0)));
  at(3.2, () => { S.stalls[0].n = 12; tap(0); });
  at(4.2, () => { open(1, 5); tap(1); tap(0); });
  at(5.4, () => { open(2, 3); tap(2); tap(1); tap(0); });
  at(6.6, () => { open(3, 2); tap(3); tap(2); tap(1); tap(0); });
  at(8.0, () => { [0, 1, 2, 3].forEach(i => { S.stalls[i].cook = true; S.stalls[i].run = true; stallFx[i].ring = 1; }); S.stalls[0].n = 60; S.stalls[1].n = 30; S.stalls[2].n = 26; S.stalls[3].n = 12; sfx.claim(); });
  at(9.6, () => { spawnCritic(); critic.x = area.w * 0.28; critic.y = area.y + area.h * (H > W ? 0.3 : 0.2); });
  at(12.0, () => { catchCritic(); critic.rushUntil = perfNow() + 20e3; });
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

cv.addEventListener('pointerdown', e => {
  const x = e.clientX, y = e.clientY;
  if (critic.active && Math.hypot(x - critic.x, y - critic.drawY) < critic.r * 1.8) { catchCritic(); return; }
  for (const i of [0, 1, 2, 3, 4, 5, 6, 7]) {
    const b = stallFx[i].box;
    if (b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) { tapStall(i); return; }
  }
});

// ---------- DOM UI ----------
const $ = id => document.getElementById(id);
let dirty = true;
const rows = [];
function buildStallRows() {
  const box = $('tab-stalls'); box.innerHTML = ''; rows.length = 0;
  STALLS.forEach((s, i) => {
    const el = document.createElement('div'); el.className = 'row'; el.tabIndex = 0;
    el.innerHTML = '<div class="ic">' + s.icon + '<span class="n"></span></div>' +
      '<div class="nm"><span>' + s.name + '</span><small class="ti"></small></div>' +
      '<div class="acts"><button class="buy"></button><button class="cook"></button></div>' +
      '<div><div class="pg"><i></i><span class="pv"></span></div><div class="tag"></div></div>';
    el.addEventListener('click', () => tapStall(i));
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tapStall(i); } });
    const buy = el.querySelector('.buy'), cook = el.querySelector('.cook');
    buy.addEventListener('click', e => { e.stopPropagation(); buyStall(i); });
    cook.addEventListener('click', e => { e.stopPropagation(); hireCook(i); });
    box.appendChild(el);
    rows.push({ el, n: el.querySelector('.n'), ti: el.querySelector('.ti'), buy, cook, bar: el.querySelector('.pg i'), pv: el.querySelector('.pv'), tag: el.querySelector('.tag') });
  });
}
function setText(el, v) { if (el.textContent !== v) el.textContent = v; }
function updateStallRows() {
  const gm = globalMult();
  STALLS.forEach((s, i) => {
    const r = rows[i], st = S.stalls[i];
    const visible = i === 0 || S.stalls[i - 1].n > 0 || st.n > 0;
    r.el.classList.toggle('hidden', !visible);
    if (!visible) return;
    r.el.classList.toggle('locked', st.n === 0);
    r.el.classList.toggle('ready', st.n > 0 && !st.run && !st.cook);
    setText(r.n, st.n ? 'x' + st.n : '');
    const ct = cycleTime(i);
    setText(r.ti, st.n ? fmtTime(ct) : 'closed');
    const k = buyAmount(i), c = costFor(i, k);
    setText(r.buy, (st.n ? 'Buy x' + k : 'Open') + ' ' + yen(Math.ceil(c)));
    r.buy.classList.toggle('ok', S.money >= c);
    if (st.cook) { r.cook.classList.add('hidden'); }
    else {
      r.cook.classList.toggle('hidden', st.n === 0);
      setText(r.cook, 'Hire cook ' + yen(s.cook)); r.cook.classList.toggle('ok', S.money >= s.cook);
    }
    r.bar.style.width = (st.run ? (ct < 0.15 ? 100 : st.prog * 100) : 0) + '%';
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
    '<p>Street Fame: <b class="big">' + S.fame + '</b> (each Fame = +' + Math.round(FAME_BONUS * 100) + '% income, forever)</p>' +
    '<p>Earned on this street: <b>' + yen(S.runEarned) + '</b></p>' +
    '<p>Move to a bigger district to turn your earnings into Fame. Stalls, cooks and Neon Signs reset; Fame stays.</p>' +
    '<p>Fame you would gain now: <b class="big" id="fameNow">' + g + '</b></p>' +
    '<p><small>First Fame at ' + yen(FAME_BASE) + ' earned on one street.</small></p>' +
    '<button id="btnMove" class="claim big" ' + (g < 1 ? 'disabled style="opacity:.4;animation:none"' : '') + '>Move District (+' + g + ' Fame)</button>' +
    '<div class="sect" style="margin-top:16px">STATS</div>' +
    '<p>Orders served: ' + fmt(S.stats.cycles) + ' · Critics caught: ' + S.stats.critics + ' · Daily streak: ' + S.streak + ' day' + (S.streak === 1 ? '' : 's') + '</p>' +
    '<p>Offline earnings cap: ' + offlineCapH() + 'h</p>' +
    '<p style="margin-top:14px"><button id="btnReset" class="pill">Reset save</button></p></div>';
  const mv = $('btnMove'); if (mv && g >= 1) mv.addEventListener('click', () => { moveDistrict(); buildDistrict(); });
  $('btnReset').addEventListener('click', () => {
    if (confirm('Erase all progress and start over?')) { STORE.removeItem(SAVE_KEY); S = freshState(); S.lastSave = Date.now(); checkNewDay(); buildStallRows(); buildDistrict(); save(); }
  });
}

let curTab = 'stalls';
document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => {
  curTab = b.dataset.tab;
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === b));
  ['stalls', 'upgrades', 'district'].forEach(k => $('tab-' + k).classList.toggle('hidden', k !== curTab));
  $('buyrow').classList.toggle('hidden', curTab !== 'stalls');
  if (curTab === 'upgrades') buildUpgrades();
  if (curTab === 'district') buildDistrict();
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
  if (g.r !== 0) earn(goalReward(g));
  S.goal++; sfx.claim(); save();
});

function showModal(title, html, ok = 'OK', onOk = null) {
  $('mTitle').textContent = title; $('mBody').innerHTML = html; $('mOk').textContent = ok;
  $('modal').classList.remove('hidden');
  $('mOk').onclick = () => { $('modal').classList.add('hidden'); if (onOk) onOk(); };
}
let toastT = 0;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.remove('hidden'); toastT = 2.6; }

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
  if (all && !d.all) h += '<button class="claim" data-k="all">Claim bonus +' + yen(Math.max(500, incomePerSec(false) * 1800)) + '</button>';
  return h;
}
function openDaily() {
  showModal('Daily Goals', dailyHtml(), 'Close');
  $('mBody').onclick = e => {
    const k = e.target.dataset && e.target.dataset.k; if (k === undefined) return;
    if (k === 'all') { if (!S.daily.all) { S.daily.all = true; earn(Math.max(500, incomePerSec(false) * 1800)); sfx.claim(); } }
    else { const t = S.daily.tasks[+k]; if (t && !t.got && taskProg(t) >= t.n) { t.got = true; addBoost(BOOST_MIN); sfx.claim(); toast('Festival Boost! All income x2'); } }
    $('mBody').innerHTML = dailyHtml(); save();
  };
}
$('btnDaily').addEventListener('click', openDaily);
$('btnSound').addEventListener('click', () => { S.mute = !S.mute; setText($('btnSound'), 'Sound: ' + (S.mute ? 'Off' : 'On')); });

function updateTop() {
  setText($('money'), yen(S.money));
  setText($('rate'), yen(incomePerSec(false)) + ' / sec');
  const left = S.boostUntil - Date.now(), rush = critic.rushUntil - perfNow();
  $('boost').classList.toggle('hidden', left <= 0 && rush <= 0);
  if (rush > 0) setText($('boost'), 'RUSH x3 · ' + Math.ceil(rush / 1000) + 's');
  else if (left > 0) setText($('boost'), 'Festival x2 · ' + fmtTime(left / 1000));
  const d = S.daily, canClaim = d && (d.tasks.some(t => !t.got && taskProg(t) >= t.n) || (!d.all && d.tasks.every(t => t.got)));
  $('dailyDot').classList.toggle('hidden', !canClaim);
}

// ---------- Main loop ----------
let last = perfNow(), uiAcc = 0, saveAcc = 0;
function frame(now) {
  let dt = Math.min(0.25, (now - last) / 1000); last = now;
  const t = now / 1000;
  step(dt);
  render(dt, t);
  uiAcc += dt; saveAcc += dt;
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.add('hidden'); }
  if (uiAcc > 0.1) {
    uiAcc = 0;
    if (checkNewDay()) toast('New day! Fresh Daily Goals are up.');
    updateTop(); updateStallRows(); updateGoal(); updateUpgrades();
    if (curTab === 'district' && dirty) { buildDistrict(); }
    if (curTab === 'district') { const f = $('fameNow'); if (f && +f.textContent !== fameGain()) buildDistrict(); }
    dirty = false;
  }
  if (saveAcc > 5) { saveAcc = 0; save(); }
  requestAnimationFrame(frame);
}

// Large background gaps (tab hidden): settle like offline time on return.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) save();
  else { offlineCatchUp(); last = perfNow(); }
});
window.addEventListener('pagehide', save);
window.addEventListener('resize', resize);

// ---------- Boot ----------
buildStallRows();
document.querySelectorAll('.bm').forEach(x => x.classList.toggle('active', x.dataset.m === S.buyMode));
setText($('btnSound'), 'Sound: ' + (S.mute ? 'Off' : 'On'));
resize();
const isNewDay = checkNewDay();
if (TRAILER) runTrailer(); else offlineCatchUp();
if (isNewDay && S.stats.cycles > 0 && $('modal').classList.contains('hidden')) toast('New day! Fresh Daily Goals are up.');
save();
if (!FRAMES) requestAnimationFrame(frame);
try { if (SDK && SDK.game) SDK.game.gameplayStart(); } catch (e) {}
}
