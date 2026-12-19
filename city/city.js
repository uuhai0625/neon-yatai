'use strict';
// Neon City prototype: place roads, housing, power and yatai alleys on a rainy 8x8 district.
// The fun to test: where you put things decides who can live there.
const N = 8, SAVE_KEY = 'neoncity_proto_v1';
const B = {
  road:  { cost: 10,  name: 'Road' },
  house: { cost: 100, name: 'Housing' },
  power: { cost: 250, name: 'Power' },
  yatai: { cost: 200, name: 'Yatai Alley' },
};
const POWER_R = 3, POWER_CAP = 5, FOOD_R = 2, FOOD_CAP = 36, HOUSE_MAX = 12;
const YATAI_PAY = 0.5, RENT = 0.05, POWER_UPKEEP = 1.2;
const GOALS = [
  { pop: 10,  r: 150, t: 'Reach 10 residents' },
  { pop: 30,  r: 300, t: 'Reach 30 residents' },
  { pop: 60,  r: 600, t: 'Reach 60 residents' },
  { pop: 120, r: 1200, t: 'Reach 120 residents' },
  { pop: 200, r: 2500, t: 'Reach 200 residents' },
  { pop: 300, r: 5000, t: 'Reach 300 residents' },
];
const $ = id => document.getElementById(id);
const cv = $('city'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1, tw = 64, th = 32, ox = 0, oy = 0;
let tool = 'road', hover = null, painting = false, lastPaint = '';

function fresh() { return { money: 800, goal: 0, grid: Array.from({ length: N * N }, () => ({ t: null, pop: 0 })), tips: {} }; }
function load() { try { const d = JSON.parse(localStorage.getItem(SAVE_KEY)); if (d && d.grid && d.grid.length === N * N) return Object.assign(fresh(), d); } catch (e) {} return null; }
let S = load() || fresh();
const save = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {} };
const at = (x, y) => (x < 0 || y < 0 || x >= N || y >= N ? null : S.grid[y * N + x]);
const dist = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)); // square reach, easy to read on a grid
const yen = v => '¥' + (v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e4 ? (v / 1e3).toFixed(1) + 'K' : v < 10 && v % 1 ? v.toFixed(1) : Math.floor(v).toLocaleString('en-US'));

// ---------- Simulation ----------
let info = []; // per tile: { road, power, food }
let rate = 0;
function roadNext(x, y) { return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const c = at(x + dx, y + dy); return c && c.t === 'road'; }); }
function solve() {
  const tiles = S.grid.map((c, i) => ({ c, x: i % N, y: Math.floor(i / N), i }));
  info = tiles.map(({ x, y }) => ({ road: roadNext(x, y), power: false, food: false }));
  const houses = tiles.filter(o => o.c.t === 'house');
  // power: each plant lights its nearest houses, up to its capacity
  const plants = tiles.filter(o => o.c.t === 'power').map(o => Object.assign(o, { left: POWER_CAP }));
  for (const h of houses.slice().sort((a, b) => a.i - b.i)) {
    const p = plants.filter(p => p.left > 0 && dist(p, h) <= POWER_R).sort((a, b) => dist(a, h) - dist(b, h))[0];
    if (p) { p.left--; info[h.i].power = true; }
  }
  // food: a yatai alley on a road feeds the residents around it, up to its capacity
  const alleys = tiles.filter(o => o.c.t === 'yatai' && info[o.i].road).map(o => Object.assign(o, { left: FOOD_CAP, served: 0 }));
  for (const h of houses) {
    const need = Math.max(1, h.c.pop);
    const a = alleys.filter(a => a.left >= need && dist(a, h) <= FOOD_R).sort((p, q) => dist(p, h) - dist(q, h))[0];
    if (a) { a.left -= need; a.served += h.c.pop; info[h.i].food = true; }
  }
  rate = alleys.reduce((s, a) => s + a.served * YATAI_PAY, 0) + houses.reduce((s, h) => s + h.c.pop * RENT, 0) - plants.length * POWER_UPKEEP;
  return houses;
}
function houseTarget(i) {
  const f = info[i]; if (!f || !f.road) return 0;
  return (f.power ? 1 : 0) + (f.food ? 1 : 0) === 2 ? HOUSE_MAX : f.power || f.food ? 3 : 1;
}
function tick(dt) {
  const houses = solve();
  for (const h of houses) {
    const tgt = houseTarget(h.i);
    h.c.pop = h.c.pop < tgt ? Math.min(tgt, h.c.pop + dt * 1.2) : Math.max(tgt, h.c.pop - dt * 0.6);
  }
  S.money = Math.max(0, S.money + rate * dt);
  const g = GOALS[S.goal];
  if (g && totalPop() >= g.pop) { S.money += g.r; S.goal++; tip('Goal done! +' + yen(g.r) + (GOALS[S.goal] ? '' : ' — the district is full of life')); }
}
const totalPop = () => S.grid.reduce((s, c) => s + (c.t === 'house' ? Math.floor(c.pop) : 0), 0);

// ---------- Building ----------
function place(x, y) {
  const c = at(x, y); if (!c) return;
  if (tool === 'bull') {
    if (!c.t) return;
    S.money += Math.floor(B[c.t].cost / 2); c.t = null; c.pop = 0; save(); return;
  }
  if (c.t) { if (c.t !== tool) tip('Something is already here. Use Remove first.'); return; }
  const b = B[tool]; if (S.money < b.cost) { tip('Not enough money yet.'); return; }
  S.money -= b.cost; c.t = tool; c.pop = 0; save();
  solve(); firstTips(x, y);
}
function firstTips(x, y) {
  const i = y * N + x, f = info[i], c = at(x, y);
  if (c.t === 'house' && !f.road) tip('Housing needs a road right next to it.');
  else if (c.t === 'house' && !f.power) tip('No power here. A power plant lights 5 homes within 3 squares.');
  else if (c.t === 'house' && !f.food) tip('No food nearby. People want a yatai alley within 2 squares.');
  else if (c.t === 'yatai' && !f.road) tip('A yatai alley needs a road next to it, or nobody can reach it.');
  else if (c.t === 'house') tip('Power, food and a road: people are moving in!');
}
let tipT = 0;
function tip(msg) { $('tip').textContent = msg; $('tip').classList.add('on'); tipT = 3.2; }

// ---------- Drawing ----------
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight;
  cv.width = W * DPR; cv.height = H * DPR;
  const top = W < 520 ? 130 : 80, bottom = 90;
  tw = Math.min((W - 24) / N, ((H - top - bottom) / N) * 2 * 0.8); th = tw / 2;
  ox = W / 2; oy = top + (H - top - bottom - N * th - th * 1.4) / 2 + th * 1.4;
}
const sx = (x, y) => ox + (x - y) * tw / 2, sy = (x, y) => oy + (x + y) * th / 2;
function pick(px, py) {
  const a = (px - ox) / (tw / 2), b = (py - oy) / (th / 2);
  const x = Math.floor((a + b) / 2), y = Math.floor((b - a) / 2);
  return x >= 0 && y >= 0 && x < N && y < N ? { x, y } : null;
}
function diamond(x, y) { // top face of a tile
  const cx = sx(x, y), cy = sy(x, y);
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + tw / 2, cy + th / 2); ctx.lineTo(cx, cy + th); ctx.lineTo(cx - tw / 2, cy + th / 2); ctx.closePath();
}
function box(x, y, h, inset, top, left, right, edge) { // an extruded block standing on the tile
  const cx = sx(x, y), cy = sy(x, y) + th / 2, hw = tw / 2 * (1 - inset), hh = th / 2 * (1 - inset);
  const T = [cx, cy - hh - h], R = [cx + hw, cy - h], Bm = [cx, cy + hh - h], L = [cx - hw, cy - h];
  ctx.fillStyle = left; ctx.beginPath(); ctx.moveTo(L[0], L[1]); ctx.lineTo(Bm[0], Bm[1]); ctx.lineTo(Bm[0], Bm[1] + h); ctx.lineTo(L[0], L[1] + h); ctx.fill();
  ctx.fillStyle = right; ctx.beginPath(); ctx.moveTo(R[0], R[1]); ctx.lineTo(Bm[0], Bm[1]); ctx.lineTo(Bm[0], Bm[1] + h); ctx.lineTo(R[0], R[1] + h); ctx.fill();
  ctx.fillStyle = top; ctx.beginPath(); ctx.moveTo(T[0], T[1]); ctx.lineTo(R[0], R[1]); ctx.lineTo(Bm[0], Bm[1]); ctx.lineTo(L[0], L[1]); ctx.closePath(); ctx.fill();
  if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = 1.5; ctx.shadowColor = edge; ctx.shadowBlur = 8; ctx.stroke(); ctx.shadowBlur = 0; }
  return { L, R, Bm, T, cx, cy, hw, hh };
}
const rain = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), v: 0.6 + Math.random() * 0.6 }));
function reachShown() { return tool === 'house' || tool === 'power' || tool === 'yatai'; }
function draw(t) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#140a2c'); g.addColorStop(1, '#05030b');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // skyline far away
  ctx.fillStyle = 'rgba(80,40,140,0.35)';
  for (let k = 0; k < 18; k++) { const bw = W / 18, bh = 40 + ((k * 73) % 90); ctx.fillRect(k * bw, oy - th * 1.6 - bh * 0.6, bw - 4, bh); }
  // ground and reach overlay
  const showReach = reachShown();
  const hv = hover && tool !== 'bull' && tool !== 'road' ? hover : null;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    diamond(x, y); ctx.fillStyle = '#120c22'; ctx.fill(); ctx.strokeStyle = 'rgba(140,100,255,0.18)'; ctx.lineWidth = 1; ctx.stroke();
    if (showReach) {
      const near = (type, r) => S.grid.some((c, i) => c.t === type && dist({ x: i % N, y: Math.floor(i / N) }, { x, y }) <= r);
      if (near('yatai', FOOD_R)) { diamond(x, y); ctx.fillStyle = 'rgba(255,160,60,0.14)'; ctx.fill(); }
      if (near('power', POWER_R)) { diamond(x, y); ctx.fillStyle = 'rgba(47,243,255,0.08)'; ctx.fill(); }
    }
    if (hv && (tool === 'power' || tool === 'yatai') && dist(hv, { x, y }) <= (tool === 'power' ? POWER_R : FOOD_R)) {
      diamond(x, y); ctx.fillStyle = tool === 'power' ? 'rgba(47,243,255,0.2)' : 'rgba(255,160,60,0.24)'; ctx.fill();
    }
  }
  if (hover) { diamond(hover.x, hover.y); ctx.strokeStyle = tool === 'bull' ? '#ff4b6e' : '#ffd35a'; ctx.lineWidth = 2; ctx.stroke(); }
  // buildings back to front
  for (let s = 0; s < N * 2 - 1; s++) for (let y = 0; y < N; y++) {
    const x = s - y; if (x < 0 || x >= N) continue;
    drawTile(x, y, t);
  }
  // rain
  ctx.strokeStyle = 'rgba(190,210,255,0.22)'; ctx.lineWidth = 1; ctx.beginPath();
  for (const d of rain) { d.y += d.v * 0.012; if (d.y > 1) { d.y = 0; d.x = Math.random(); } const px = d.x * W, py = d.y * H; ctx.moveTo(px, py); ctx.lineTo(px - 2, py + 12); }
  ctx.stroke();
}
function drawTile(x, y, t) {
  const c = at(x, y), i = y * N + x, f = info[i] || {};
  if (!c.t) return;
  if (c.t === 'road') {
    diamond(x, y); ctx.fillStyle = '#2a2540'; ctx.fill();
    const cx = sx(x, y), cy = sy(x, y) + th / 2;
    ctx.strokeStyle = 'rgba(255,211,90,0.5)'; ctx.setLineDash([3, 4]); ctx.lineWidth = 1.2;
    const h = at(x + 1, y) && at(x + 1, y).t === 'road' || at(x - 1, y) && at(x - 1, y).t === 'road';
    ctx.beginPath();
    if (h) { ctx.moveTo(cx - tw / 4, cy - th / 4); ctx.lineTo(cx + tw / 4, cy + th / 4); } else { ctx.moveTo(cx + tw / 4, cy - th / 4); ctx.lineTo(cx - tw / 4, cy + th / 4); }
    ctx.stroke(); ctx.setLineDash([]);
    return;
  }
  if (c.t === 'house') {
    const full = c.pop / HOUSE_MAX, h = th * (1.1 + 1.2 * Math.min(1, full + 0.2));
    const b = box(x, y, h, 0.18, '#3a2d5e', '#241a40', '#1a1230', full > 0.95 ? 'rgba(255,63,164,0.8)' : null);
    // lit windows show how full it is
    const lit = Math.round(full * 6);
    for (let k = 0; k < 6; k++) {
      const col = k % 2, row = Math.floor(k / 2), on = k < lit;
      const wx = b.Bm[0] - b.hw * (0.75 - col * 0.35), wy = b.Bm[1] - b.hh * (0.6 - col * 0.35) + 4 + row * (h / 3.4);
      ctx.fillStyle = on ? (k % 3 === 0 ? '#2ff3ff' : '#ff8ad0') : 'rgba(255,255,255,0.06)';
      ctx.fillRect(wx, wy, Math.max(2, tw * 0.07), Math.max(2, th * 0.12));
    }
    // what it is missing
    const miss = !f.road ? 'ROAD' : !f.power && !f.food ? 'POWER + FOOD' : !f.power ? 'POWER' : !f.food ? 'FOOD' : '';
    if (miss) badge(b.T[0], b.T[1] - 8, miss, '#ff4b6e');
    else if (c.pop >= 1) badge(b.T[0], b.T[1] - 8, String(Math.floor(c.pop)), '#2ff3ff', true);
    return;
  }
  if (c.t === 'power') {
    const b = box(x, y, th * 0.6, 0.12, '#1f5f7a', '#133e52', '#0d2c3c', '#2ff3ff');
    const p = 0.5 + 0.5 * Math.sin(t * 4 + x), cx = b.T[0], cy = b.T[1] + th * 0.35, ch = th * 1.3;
    ctx.fillStyle = '#0f3446'; ctx.fillRect(cx - tw * 0.08, cy - ch, tw * 0.16, ch);
    ctx.strokeStyle = 'rgba(47,243,255,' + (0.55 + 0.45 * p) + ')'; ctx.lineWidth = 2; ctx.shadowColor = '#2ff3ff'; ctx.shadowBlur = 12;
    for (let k = 1; k <= 3; k++) { ctx.beginPath(); ctx.ellipse(cx, cy - ch * k / 3.4, tw * 0.13, tw * 0.05, 0, 0, 7); ctx.stroke(); }
    ctx.shadowBlur = 0;
    return;
  }
  if (c.t === 'yatai') {
    const b = box(x, y, th * 0.55, 0.22, '#5a2a1a', '#3a1a10', '#2a120a', null);
    // roof
    ctx.fillStyle = '#c0362c'; ctx.beginPath();
    ctx.moveTo(b.L[0] - 3, b.L[1] - th * 0.35); ctx.lineTo(b.T[0], b.T[1] - th * 0.55); ctx.lineTo(b.R[0] + 3, b.R[1] - th * 0.35); ctx.lineTo(b.Bm[0], b.Bm[1] - th * 0.15); ctx.closePath(); ctx.fill();
    // lanterns
    const sw = Math.sin(t * 2 + y) * 1.5;
    for (const k of [0.3, 0.7]) {
      const lx = b.L[0] + (b.Bm[0] - b.L[0]) * k + sw, ly = b.L[1] + (b.Bm[1] - b.L[1]) * k - th * 0.05;
      ctx.fillStyle = '#ffb347'; ctx.shadowColor = '#ff8a2a'; ctx.shadowBlur = 10; ctx.beginPath(); ctx.ellipse(lx, ly, tw * 0.05, tw * 0.065, 0, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
    }
    if (!f.road) badge(b.T[0], b.T[1] - th * 0.7, 'ROAD', '#ff4b6e');
  }
}
function badge(x, y, txt, col, small) {
  ctx.font = (small ? '800 11px' : '800 11px') + ' system-ui, sans-serif';
  const w = ctx.measureText(txt).width + 10;
  ctx.fillStyle = 'rgba(10,6,20,0.85)'; ctx.strokeStyle = col; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - 16, w, 15, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x, y - 8.5);
}

// ---------- HUD ----------
function hud() {
  $('money').textContent = yen(S.money);
  $('rate').textContent = (rate >= 0 ? '+' : '') + yen(Math.abs(rate)).replace('¥', rate < 0 ? '-¥' : '¥') + ' / sec';
  $('rate').style.color = rate < 0 ? '#ff4b6e' : '';
  const pop = totalPop(); $('pop').textContent = pop;
  const g = GOALS[S.goal];
  $('goalText').textContent = g ? g.t + ' (+' + yen(g.r) + ')' : 'All goals done. Keep building!';
  $('goalBar').style.width = (g ? Math.min(100, pop / g.pop * 100) : 100) + '%';
  document.querySelectorAll('#tools button').forEach(b => {
    b.classList.toggle('on', b.dataset.t === tool);
    const bb = B[b.dataset.t]; b.disabled = !!bb && S.money < bb.cost && b.dataset.t !== tool;
  });
}

// ---------- Input ----------
document.querySelectorAll('#tools button').forEach(b => b.addEventListener('click', () => {
  tool = b.dataset.t;
  if (!S.tips[tool]) {
    S.tips[tool] = 1;
    tip({ road: 'Roads: drag to draw. Housing and yatai alleys must touch a road.',
      house: 'Housing fills up when it has a road, power and food nearby.',
      power: 'Power lights the 5 nearest homes within 3 squares. It costs ¥1.2 / sec to run.',
      yatai: 'A yatai alley feeds homes within 2 squares and earns from every resident it feeds.',
      bull: 'Remove gives half the price back.' }[tool]);
  }
  hud();
}));
const ptr = e => { const r = cv.getBoundingClientRect(); return pick(e.clientX - r.left, e.clientY - r.top); };
cv.addEventListener('pointerdown', e => { const p = ptr(e); hover = p; if (!p) return; painting = tool === 'road' || tool === 'bull'; lastPaint = p.x + ',' + p.y; place(p.x, p.y); hud(); });
cv.addEventListener('pointermove', e => {
  const p = ptr(e); hover = p;
  if (painting && p && lastPaint !== p.x + ',' + p.y) { lastPaint = p.x + ',' + p.y; place(p.x, p.y); hud(); }
});
addEventListener('pointerup', () => { painting = false; });
cv.addEventListener('pointerleave', () => { hover = null; });
addEventListener('resize', resize);

// ---------- Loop ----------
let last = performance.now(), saveT = 0, hudT = 0;
function frame(now) {
  const dt = Math.min(0.25, (now - last) / 1000); last = now;
  tick(dt);
  if ((hudT += dt) > 0.2) { hudT = 0; hud(); }
  if ((saveT += dt) > 5) { saveT = 0; save(); }
  if (tipT > 0 && (tipT -= dt) <= 0) $('tip').classList.remove('on');
  draw(now / 1000);
  requestAnimationFrame(frame);
}
resize(); solve(); hud();
if (!S.tips.start) { S.tips.start = 1; tip('Build a road, then housing, power and a yatai alley next to it.'); }
requestAnimationFrame(frame);
