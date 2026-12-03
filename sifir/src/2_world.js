/* ================= WORLD DATA ================= */
let COL = [], GRID = new Map(), STAMP = 0;
const GS = 8;
const gk = (ix, iz) => (ix + 1000) * 4000 + (iz + 1000);
function colAdd(x0, z0, x1, z1, y1, extra) {
  if (x0 > x1) { const t = x0; x0 = x1; x1 = t; } if (z0 > z1) { const t = z0; z0 = z1; z1 = t; }
  const c = Object.assign({ x0, z0, x1, z1, y1: y1 || 3, _s: 0 }, extra || {});
  COL.push(c);
  for (let ix = Math.floor(x0 / GS); ix <= Math.floor(x1 / GS); ix++) for (let iz = Math.floor(z0 / GS); iz <= Math.floor(z1 / GS); iz++) {
    const k = gk(ix, iz); let a = GRID.get(k); if (!a) { a = []; GRID.set(k, a); } a.push(c);
  }
  return c;
}
function colQuery(x0, z0, x1, z1, out) {
  STAMP++; out.length = 0;
  for (let ix = Math.floor(x0 / GS); ix <= Math.floor(x1 / GS); ix++) for (let iz = Math.floor(z0 / GS); iz <= Math.floor(z1 / GS); iz++) {
    const a = GRID.get(gk(ix, iz)); if (!a) continue;
    for (const c of a) if (c._s !== STAMP && !c.dead) { c._s = STAMP; out.push(c); }
  }
  return out;
}
const QB = [];
let CX = 0, CZ = 0, CHIT = null;
function collide(x, z, r, y) {
  CHIT = null;
  colQuery(x - r, z - r, x + r, z + r, QB);
  for (let it = 0; it < 2; it++) for (const c of QB) {
    if (y > 0 && c.y1 < y + .25) continue;
    const nx = clamp(x, c.x0, c.x1), nz = clamp(z, c.z0, c.z1);
    const dx = x - nx, dz = z - nz, d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      CHIT = c;
      if (d2 > 1e-8) { const d = Math.sqrt(d2); x = nx + dx / d * r; z = nz + dz / d * r; }
      else { const l = x - c.x0, rt = c.x1 - x, b = z - c.z0, f = c.z1 - z, m = Math.min(l, rt, b, f); if (m === l) x = c.x0 - r; else if (m === rt) x = c.x1 + r; else if (m === b) z = c.z0 - r; else z = c.z1 + r; }
    }
  }
  CX = x; CZ = z; return CHIT;
}
function blocked(x, z, r) { colQuery(x - r, z - r, x + r, z + r, QB); for (const c of QB) if (x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r) return c; return null; }
function rayCol(ox, oy, oz, dx, dy, dz, maxT) {
  const ex = ox + dx * maxT, ez = oz + dz * maxT;
  colQuery(Math.min(ox, ex), Math.min(oz, ez), Math.max(ox, ex), Math.max(oz, ez), QB);
  let best = maxT, bc = null;
  for (const c of QB) {
    let t0 = 0, t1 = best;
    const sl = (o, d, a, b) => { if (Math.abs(d) < 1e-9) return o >= a && o <= b; let ta = (a - o) / d, tb = (b - o) / d; if (ta > tb) { const t = ta; ta = tb; tb = t; } t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); return t0 <= t1; };
    if (sl(ox, dx, c.x0, c.x1) && sl(oz, dz, c.z0, c.z1) && sl(oy, dy, c.y0 || 0, c.y1)) { if (t0 < best) { best = t0; bc = c; } }
  }
  CHIT = bc; return best;
}

let INT = [], PROPS = [], LIGHTS = [], TREES = [], SCRAPS = [], LOOTS = [], RAD = [], FIRES = [], NPCS = [], WRECK_LOOT = [];
const BATCH = {};
const C = hex;
const CHAR = [.07, .065, .06];
const burnt = (c, k) => mix3(c, CHAR, k == null ? .55 : k);

function wall(g, x0, z0, x1, z1, h, c, ru, th, coll, y0) {
  th = th || .2; y0 = y0 || 0;
  const horiz = Math.abs(z1 - z0) < 1e-3, len = horiz ? x1 - x0 : z1 - z0;
  if (coll !== false) { if (horiz) colAdd(x0, z0 - th / 2, x1, z0 + th / 2, y0 + h); else colAdd(x0 - th / 2, z0, x0 + th / 2, z1, y0 + h); }
  if (!ru) { if (horiz) box(g, null, (x0 + x1) / 2, y0 + h / 2, z0, len, h, th, c); else box(g, null, x0, y0 + h / 2, (z0 + z1) / 2, th, h, len, c); return; }
  const n = Math.max(1, Math.round(len / .9)), sl = len / n;
  for (let i = 0; i < n; i++) {
    const hh = h * (R() < .3 ? rr(.45, .75) : rr(.85, 1)); const cc = burnt(c, R() * .5);
    const cx = horiz ? x0 + sl * (i + .5) : x0, cz = horiz ? z0 : z0 + sl * (i + .5);
    if (horiz) box(g, null, cx, y0 + hh / 2, cz, sl + .03, hh, th, cc); else box(g, null, cx, y0 + hh / 2, cz, th, hh, sl + .03, cc);
  }
}
function addInt(o) { INT.push(Object.assign({ r: 1.8, hold: 0, zone: 'out', y: 1 }, o)); return o; }
function addLight(x, y, z, c, fl, zone, extra) { const l = Object.assign({ x, y, z, c, fl: fl || 0, zone: zone || 'out', on: true }, extra || {}); LIGHTS.push(l); return l; }

/* ---------- reusable prop meshes ---------- */
const MESH = {};
function buildPropMeshes() {
  MESH.can = mkf(g => { cyl(g, null, 0, 0, 0, .045, .045, .11, 10, C('#b8483a')); cyl(g, null, 0, .02, 0, .046, .046, .06, 10, C('#e8d9b0')); });
  MESH.bottle = mkf(g => { cyl(g, null, 0, 0, 0, .04, .04, .22, 8, C('#7fb7d8')); cyl(g, null, 0, .22, 0, .04, .015, .05, 8, C('#7fb7d8')); cyl(g, null, 0, .27, 0, .016, .016, .02, 6, C('#2a5fa8')); });
  MESH.jug = mkf(g => { box(g, null, 0, .2, 0, .26, .4, .18, C('#5b8fc4')); cyl(g, null, 0, .4, 0, .04, .04, .05, 6, C('#ddd')); });
  MESH.bread = mkf(g => { sph(g, null, 0, .05, 0, .14, .06, .07, 8, 5, C('#c8955a')); });
  MESH.medkit = mkf(g => { box(g, null, 0, .09, 0, .32, .18, .2, C('#e9e6e0')); box(g, null, 0, .09, .101, .14, .04, .005, C('#d22'), .4); box(g, null, 0, .09, .101, .04, .14, .005, C('#d22'), .4); });
  MESH.shells = mkf(g => { box(g, null, 0, .05, 0, .16, .1, .1, C('#2d5a2d')); box(g, null, 0, .101, 0, .12, .002, .07, C('#d9b13a')); });
  MESH.flash = mkf(g => { M4.trs(TM, 0, .03, 0, Math.PI / 2, 0, 0, 1); cyl(g, TM, 0, -.1, 0, .022, .022, .16, 8, C('#222')); cyl(g, TM, 0, .06, 0, .022, .035, .05, 8, C('#333')); });
  MESH.radio = mkf(g => { box(g, null, 0, .12, 0, .36, .22, .14, C('#3a2e22')); box(g, null, -.07, .12, .071, .14, .14, .005, C('#111')); box(g, null, .1, .15, .071, .1, .04, .005, C('#e8a33a'), 1.2); cyl(g, null, .14, .23, 0, .005, .005, .3, 4, C('#999')); });
  MESH.mask = mkf(g => { sph(g, null, 0, .12, 0, .1, .12, .08, 8, 6, C('#2b2f2a')); M4.trs(TM, 0, .07, .07, Math.PI / 2.4, 0, 0, 1); cyl(g, TM, 0, 0, 0, .05, .05, .07, 8, C('#4a5240')); sph(g, null, -.04, .15, .065, .03, .025, .01, 6, 4, C('#6d8a8a'), .2); sph(g, null, .04, .15, .065, .03, .025, .01, 6, 4, C('#6d8a8a'), .2); });
  MESH.batt = mkf(g => { for (let i = 0; i < 3; i++) cyl(g, null, -.03 + i * .03, 0, 0, .013, .013, .06, 6, C('#c9a227')); });
  MESH.axe = mkf(g => { M4.trs(TM, 0, .03, 0, 0, 0, Math.PI / 2, 1); cyl(g, TM, 0, -.35, 0, .018, .018, .7, 6, C('#7a5432')); box(g, TM, .05, .3, 0, .12, .1, .02, C('#8d9091')); });
  MESH.crate = mkf(g => { box(g, null, 0, .18, 0, .5, .36, .36, C('#8a6a3e')); box(g, null, 0, .37, 0, .52, .02, .1, C('#5a4426')); });
  MESH.cards = mkf(g => { box(g, null, 0, .01, 0, .09, .02, .06, C('#b03030')); });
  MESH.note = mkf(g => { box(g, null, 0, .003, 0, .21, .006, .29, C('#e8e2cf'), .25); });
  MESH.cash = mkf(g => { box(g, null, 0, .02, 0, .15, .04, .07, C('#4d8a4b')); });
  MESH.shotgunW = mkf(g => { M4.trs(TM, 0, .04, 0, 0, Math.PI / 2, 0, 1); box(g, TM, 0, 0, -.1, .05, .06, .75, C('#2a2a2a')); box(g, TM, 0, -.02, .35, .05, .1, .3, C('#6b4423')); });
  MESH.pistolW = mkf(g => { box(g, null, 0, .02, 0, .16, .04, .03, C('#222')); });
  // loot containers
  MESH.cab = mkf(g => { box(g, null, 0, .6, 0, .9, 1.2, .5, C('#6c5a48')); box(g, null, 0, .6, .26, .02, 1.1, .01, C('#222')); });
  MESH.locker = mkf(g => { box(g, null, 0, .95, 0, .6, 1.9, .5, C('#4c5a63')); for (let i = 0; i < 3; i++) box(g, null, 0, 1.6 - i * .05, .26, .4, .015, .01, C('#222')); });
  MESH.fridge = mkf(g => { box(g, null, 0, .9, 0, .75, 1.8, .7, C('#c9c6bf')); box(g, null, .3, 1.1, .36, .03, .4, .03, C('#888')); });
  MESH.body = mkf(g => { box(g, null, 0, .12, 0, .5, .22, 1.6, C('#3b3631')); sph(g, null, 0, .12, -.95, .12, .1, .13, 6, 4, C('#5a4a40')); box(g, null, .1, .03, .3, .9, .02, 1.1, C('#3a0d0a'), 0, .2); });
  MESH.bag = mkf(g => { sph(g, null, 0, .2, 0, .3, .22, .22, 7, 5, C('#4e5a3a')); });
  // trees (dead)
  MESH.trees = [0, 1, 2].map(v => mkf(g => {
    const h = 5 + v * 1.5, tc = C('#2c241d');
    cyl(g, null, 0, 0, 0, .32, .12, h, 7, tc);
    for (let i = 0; i < 6 + v * 2; i++) {
      const y = h * rr(.35, .95), a = R() * TAU, l = rr(1, 2.4);
      M4.trs(TM, 0, y, 0, rr(.6, 1.2), a, 0, 1); cyl(g, TM, 0, 0, 0, .09, .02, l, 5, tc);
    }
  }));
  MESH.treeAlive = mkf(g => { cyl(g, null, 0, 0, 0, .25, .18, 3, 7, C('#4a3826')); sph(g, null, 0, 4, 0, 2, 1.8, 2, 8, 6, C('#3e6b2f')); sph(g, null, .8, 3.3, .5, 1.3, 1.2, 1.3, 7, 5, C('#4a7a35')); });
  MESH.stump = mkf(g => { cyl(g, null, 0, 0, 0, .34, .3, .4, 7, C('#2c241d')); cyl(g, null, 0, .4, 0, .29, .29, .01, 7, C('#9b7b52')); });
  MESH.scrap = [0, 1].map(v => mkf(g => {
    for (let i = 0; i < 9; i++) { M4.trs(TM, rr(-.8, .8), rr(.1, .5), rr(-.8, .8), rr(-.6, .6), R() * TAU, rr(-.6, .6), 1); box(g, TM, 0, 0, 0, rr(.3, 1.3), rr(.04, .3), rr(.2, .7), pick([C('#6b6f72'), C('#7a4b2e'), C('#555'), C('#8a8f93'), C('#5a3a28')])); }
    cyl(g, null, rr(-.5, .5), 0, rr(-.5, .5), .3, .3, .9, 8, C('#5e4030'));
  }));
  MESH.barrelFire = mkf(g => { cyl(g, null, 0, 0, 0, .3, .3, .9, 10, C('#4a3020')); cyl(g, null, 0, .85, 0, .26, .1, .3, 8, C('#ff7a20'), 3); });
  MESH.wallWood = mkf(g => { for (let i = 0; i < 5; i++) box(g, null, 0, .25 + i * .48, 0, 2, .44, .14, mix3(C('#7a5a38'), C('#5b4229'), R())); box(g, null, -.8, 1.2, .09, .12, 2.4, .05, C('#4a3520')); box(g, null, .8, 1.2, .09, .12, 2.4, .05, C('#4a3520')); });
  MESH.wallMetal = mkf(g => { for (let i = 0; i < 3; i++) box(g, null, -.67 + i * .67, 1.2, 0, .66, 2.4, .1, mix3(C('#6e7478'), C('#7a5038'), R() * .6)); box(g, null, 0, .4, .07, 2, .1, .04, C('#3a3a3a')); box(g, null, 0, 2, .07, 2, .1, .04, C('#3a3a3a')); });
  MESH.barricade = mkf(g => { for (let i = 0; i < 2; i++) { M4.trs(TM, 0, .55, 0, 0, 0, (i ? 1 : -1) * .6, 1); box(g, TM, 0, 0, 0, 1.9, .12, .12, C('#5f6365')); } box(g, null, 0, .25, 0, 2, .5, .3, C('#6b5a3a')); for (let i = 0; i < 4; i++) cyl(g, null, -.75 + i * .5, 0, 0, .05, .02, 1.2, 4, C('#777')); });
  MESH.lamp = mkf(g => { cyl(g, null, 0, 0, 0, .25, .2, .5, 8, C('#3a3a3a')); cyl(g, null, 0, .5, 0, .08, .08, .15, 6, C('#ffcf7a'), 3); });
}

/* ---------- HOUSE ---------- */
function buildHouse(g, ru) {
  const wc = ru ? C('#6b655d') : C('#ddd3c2'), ext = ru ? C('#4a4540') : C('#cdbda4');
  const k = c => ru ? burnt(c, .5) : c;
  // floors
  box(g, null, -4.5, .05, 0, 7, .1, 12, k(C('#8a6440')));
  box(g, null, 0, .05, 0, 2, .1, 12, k(C('#7d5a3a')));
  box(g, null, 4.5, .05, 3, 7, .1, 6, k(C('#c9c3b5')));
  box(g, null, 4.5, .05, -3, 7, .1, 6, k(C('#9fb3b8')));
  box(g, null, 11, .05, 0, 6, .1, 12, k(C('#77746f')));
  // tile grid kitchen
  for (let x = 1.5; x < 8; x += .6) box(g, null, x, .102, 3, .02, .005, 6, k(C('#a8a294')));
  const H = 3;
  // exterior
  wall(g, -8, 6, -.75, 6, H, ext, ru); wall(g, .75, 6, 8, 6, H, ext, ru);
  wall(g, -8, -6, -1, -6, H, ext, ru); wall(g, 1, -6, 8, -6, H, ext, ru);
  wall(g, -8, -6, -8, 6, H, ext, ru);
  wall(g, 8, -6, 8, 1.5, H, ext, ru); wall(g, 8, 3, 8, 6, H, ext, ru);
  // garage
  wall(g, 8, -6, 14, -6, H, ext, ru); wall(g, 14, -6, 14, 6, H, ext, ru);
  if (!ru) { colAdd(8, 5.9, 14, 6.1, 3); box(g, null, 11, 1.4, 6, 5.8, 2.8, .12, C('#9aa0a3')); for (let y = .3; y < 2.8; y += .35) box(g, null, 11, y, 6.07, 5.8, .03, .02, C('#777')); }
  else { M4.trs(TM, 11, .3, 8.5, -.15, .3, .05, 1); box(g, TM, 0, 0, 0, 5.6, .1, 2.6, burnt(C('#9aa0a3'), .4)); }
  // front door
  if (!ru) { colAdd(-.75, 5.9, .75, 6.1, 3); box(g, null, 0, 1.1, 6, 1.5, 2.2, .1, C('#5a3a22')); box(g, null, .5, 1.05, 5.93, .05, .05, .05, C('#d8b04a'), .5); box(g, null, 0, 2.6, 6, 1.5, .8, .2, ext); }
  else { M4.trs(TM, .5, .06, 7.6, -Math.PI / 2, .4, 0, 1); box(g, TM, 0, 0, 0, 1.5, 2.2, .1, burnt(C('#5a3a22'), .6)); box(g, null, 0, 2.7, 6, 1.5, .6, .2, ext); }
  // interior walls
  for (const x of [-1, 1]) { wall(g, x, -6, x, -3.4, H, wc, ru, .14); wall(g, x, -2, x, 2, H, wc, ru, .14); wall(g, x, 3.4, x, 6, H, wc, ru, .14); }
  wall(g, -8, 0, -1, 0, H, wc, ru, .14); wall(g, 1, 0, 8, 0, H, wc, ru, .14);
  // headers above doors
  for (const x of [-1, 1]) for (const z of [-2.7, 2.7]) box(g, null, x, 2.6, z, .14, .8, 1.4, wc);
  box(g, null, 8, 2.6, 2.25, .2, .8, 1.5, ext);
  // windows
  const wglass = ru ? C('#111214') : C('#bfe3ff'), we = ru ? 0 : 1.6;
  const win = (x, z, alongX) => {
    const fr = ru ? C('#222') : C('#efe9dc');
    if (alongX) { box(g, null, x, 1.6, z, 1.5, 1.2, .26, fr); box(g, null, x, 1.6, z, 1.3, 1.0, .28, wglass, we); box(g, null, x, 1.6, z, .05, 1.0, .3, fr); }
    else { box(g, null, x, 1.6, z, .26, 1.2, 1.5, fr); box(g, null, x, 1.6, z, .28, 1.0, 1.3, wglass, we); box(g, null, x, 1.6, z, .3, 1.0, .05, fr); }
  };
  win(-5.5, 6, 1); win(-3, 6, 1); win(4.5, 6, 1); win(-5, -6, 1); win(5, -6, 1); win(-8, 3, 0); win(-8, -3, 0); win(14, 0, 0);
  // ceiling
  if (!ru) {
    box(g, null, 3, 3.05, 0, 22, .1, 12.2, C('#efebe3'));
    for (const [x, z] of [[-4.5, 3], [4.5, 3], [-4.5, -3], [4.5, -3], [0, 0], [11, 0]]) box(g, null, x, 2.98, z, .6, .04, .6, C('#fff6dc'), 3);
  } else {
    for (let i = 0; i < 10; i++) { M4.trs(TM, rr(-7, 13), rr(2.6, 3.1), rr(-5, 5), rr(-.4, .4), R() * 3, rr(-.4, .4), 1); box(g, TM, 0, 0, 0, rr(1.5, 3.5), .12, rr(1, 3), C('#3c3834')); }
    for (let i = 0; i < 40; i++) { M4.trs(TM, rr(-7.5, 13.5), .1, rr(-5.5, 5.5), rr(-.5, .5), R() * 3, rr(-.5, .5), 1); box(g, TM, 0, 0, 0, rr(.1, .7), rr(.05, .25), rr(.1, .6), pick([C('#4a4540'), C('#5d544a'), C('#2c2925'), C('#6b655d')])); }
    for (let i = 0; i < 25; i++) gquad(g, rr(-7.5, 13.5), .105, rr(-5.5, 5.5), rr(.5, 2), rr(.5, 2), C('#8a8682'), 0, R() * 3);
  }
  // FURNITURE
  // living: sofa facing west, TV on west wall
  box(g, null, -3.6, .25, 2.8, .9, .5, 2.4, k(C('#5b6e7a'))); box(g, null, -3.2, .7, 2.8, .25, .5, 2.4, k(C('#4e606b')));
  box(g, null, -3.6, .45, 1.5, .9, .3, .2, k(C('#4e606b'))); box(g, null, -3.6, .45, 4.1, .9, .3, .2, k(C('#4e606b')));
  colAdd(-4.1, 1.4, -3.05, 4.2, .9);
  box(g, null, -5.3, .22, 2.8, 1, .44, 1.6, k(C('#6a4a30'))); colAdd(-5.8, 2, -4.8, 3.6, .5);
  box(g, null, -7.7, .3, 2.8, .5, .6, 2, k(C('#3a2c22'))); colAdd(-8, 1.8, -7.4, 3.8, .6);
  box(g, null, -7.75, 1.25, 2.8, .1, .75, 1.35, C('#111'));
  if (!ru) box(g, null, -7.69, 1.25, 2.8, .02, .65, 1.25, C('#c83030'), 2.2);
  box(g, null, -3, 1, 5.75, 2.2, 2, .4, k(C('#5a4030'))); colAdd(-4.1, 5.5, -1.9, 6, 2);
  for (let i = 0; i < 4; i++) box(g, null, -3, .4 + i * .5, 5.75, 2.1, .04, .38, k(C('#6a4a36')));
  for (let i = 0; i < 12; i++) box(g, null, -3.9 + i * .16, .65 + (i % 3) * .5, 5.7, .1, .3, .22, k(pick([C('#7a2b2b'), C('#2b4a7a'), C('#c9a23a'), C('#3a6b3a')])));
  gquad(g, -5, .11, 2.8, 3, 2.4, k(C('#7a3a2a')));
  // kitchen
  box(g, null, 4.7, .45, 5.65, 5.6, .9, .6, k(C('#e3ddd0'))); box(g, null, 4.7, .92, 5.65, 5.7, .05, .65, k(C('#3a3a3a'))); colAdd(1.9, 5.3, 7.5, 6, .95);
  box(g, null, 4.7, 2.1, 5.8, 5.6, .7, .35, k(C('#e3ddd0')));
  box(g, null, 7.45, .95, .55, .8, 1.9, .8, k(C('#d2d0cb'))); colAdd(7.05, .15, 7.9, .95, 1.9);
  box(g, null, 4.3, .74, 2.5, 1.6, .06, 1, k(C('#8a6a48'))); for (const [x, z] of [[3.6, 2.1], [5, 2.1], [3.6, 2.9], [5, 2.9]]) box(g, null, x, .37, z, .06, .74, .06, k(C('#6a4a30')));
  colAdd(3.5, 2, 5.1, 3, .8);
  for (const [x, z] of [[3.8, 1.6], [4.8, 1.6], [3.8, 3.4], [4.8, 3.4]]) { box(g, null, x, .45, z, .42, .05, .42, k(C('#6a4a30'))); box(g, null, x, .7, z + (z < 2.5 ? -.2 : .2), .42, .5, .04, k(C('#6a4a30'))); }
  // bedroom
  box(g, null, -6, .3, -4, 2, .45, 2.4, k(C('#6a4a36'))); box(g, null, -6, .55, -4, 1.9, .14, 2.3, k(C('#d8d2c4'))); box(g, null, -6, .75, -5.1, 2, .8, .1, k(C('#5a3a26')));
  colAdd(-7, -5.2, -5, -2.8, .8);
  box(g, null, -2.3, .38, -5.5, 1.4, .05, .7, k(C('#7a5a3a'))); for (const [x, z] of [[-2.9, -5.8], [-1.7, -5.8], [-2.9, -5.2], [-1.7, -5.2]]) box(g, null, x, .19, z, .05, .38, .05, k(C('#5a3a26')));
  box(g, null, -2.3, .4, -5.5, 1.4, .05, .7, k(C('#7a5a3a')));
  box(g, null, -2.3, .75, -5.5, 1.4, .04, .7, k(C('#7a5a3a'))); colAdd(-3, -5.9, -1.6, -5.1, .8);
  box(g, null, -7.6, 1.1, -1.2, .7, 2.2, 1.6, k(C('#5a3a26'))); colAdd(-8, -2, -7.2, -.4, 2.2);
  // bathroom
  box(g, null, 6.8, .3, -4.6, 1.6, .6, 2.4, k(C('#f0f0ee'))); box(g, null, 6.8, .58, -4.6, 1.3, .02, 2.1, k(C('#6c8a94'))); colAdd(6, -5.9, 7.7, -3.4, .6);
  box(g, null, 2.2, .45, -5.6, .9, .9, .5, k(C('#ececec'))); box(g, null, 2.2, .91, -5.6, .6, .02, .35, k(C('#bcd'))); colAdd(1.75, -5.9, 2.65, -5.35, .9);
  box(g, null, 2.2, 1.6, -5.95, .7, .8, .04, ru ? C('#222') : C('#cfe3ea'), ru ? 0 : .5);
  box(g, null, 4.2, .25, -5.6, .4, .5, .6, k(C('#f4f4f4')));
  box(g, null, 7.7, 1.2, -1, .5, .5, .9, k(C('#e8e8e8')));
  // garage
  box(g, null, 13.4, .45, 2, .9, .9, 3, k(C('#6b5a48'))); box(g, null, 13.4, .93, 2, 1, .06, 3.1, k(C('#4a3a2a'))); colAdd(12.9, .5, 14, 3.5, .95);
  box(g, null, 13.6, 1, -4, .7, 2, 2.6, k(C('#566068'))); for (let i = 0; i < 4; i++) box(g, null, 13.55, .3 + i * .5, -4, .65, .04, 2.5, k(C('#3a3a3a'))); colAdd(13.2, -5.3, 14, -2.7, 2);
  for (let i = 0; i < 6; i++) box(g, null, rr(9, 12.5), .35, -5.5, .5, .7, .5, k(C('#5a6a7a')));
  colAdd(8.7, -5.9, 12.8, -5.1, .7);
  // basement/bunker door frame (the door itself is an animated object)
  box(g, null, 0, 2.38, -5.95, 1.5, .14, .2, C('#3a3f42')); for (const s of [-1, 1]) box(g, null, s * .7, 1.15, -5.95, .1, 2.3, .2, C('#3a3f42'));
  box(g, null, 0, 2.55, -5.85, .3, .08, .06, C('#ff3a2a'), 3);
  colAdd(-1, -6.1, 1, -5.8, 3);
  if (!ru) { addLight(-4.5, 2.7, 3, [1.1, .95, .75], .02, 'house'); addLight(4.5, 2.7, 3, [1.1, .95, .75], .02, 'house'); addLight(-4.5, 2.7, -3, [1, .9, .7], .02, 'house'); addLight(11, 2.7, 0, [.9, .9, .9], .05, 'house'); addLight(0, 2.7, -3, [1, .85, .7], .03, 'house'); }
}

/* ---------- BUNKER (x=500) ---------- */
function buildBunker(g) {
  const ox = 500, cc = C('#7d7a72'), cd = C('#5b5953');
  box(g, null, ox, -.05, 0, 13, .1, 11, C('#5f5c55'));
  for (let x = -6; x <= 6; x += 1.5) box(g, null, ox + x, .002, 0, .02, .01, 10, C('#4a4842'));
  box(g, null, ox, 2.65, 0, 13, .1, 11, cd);
  wall(g, ox - 6, -5, ox + 6, -5, 2.6, cc, false, .3); wall(g, ox - 6, 5, ox + 6, 5, 2.6, cc, false, .3);
  wall(g, ox - 6, -5, ox - 6, 5, 2.6, cc, false, .3); wall(g, ox + 6, -5, ox + 6, 5, 2.6, cc, false, .3);
  for (let x = -5; x <= 5; x += 2.5) box(g, null, ox + x, 2.45, 0, .3, .3, 10, cd);
  M4.trs(TM, ox, 2.3, -4.6, 0, 0, Math.PI / 2, 1); cyl(g, TM, 0, -6, 0, .08, .08, 12, 8, C('#4e5d63'));
  M4.trs(TM, ox, 2.1, -4.6, 0, 0, Math.PI / 2, 1); cyl(g, TM, 0, -6, 0, .05, .05, 12, 8, C('#8a4a2a'));
  // door
  for (const s of [-1, 1]) box(g, null, ox - 5.85, 1.15, s * .72, .2, 2.3, .1, C('#3a3f42'));
  box(g, null, ox - 5.8, 2.35, 0, .05, .1, .3, C('#3aff6a'), 3);
  // cots
  for (const [x, z] of [[-3.5, -4], [-1, -4], [1.5, -4], [-3.5, 4], [-1, 4], [1.5, 4]]) {
    box(g, null, ox + x, .35, z, 2, .1, .8, C('#4e5a3a')); for (const dx of [-.9, .9]) for (const dz of [-.35, .35]) box(g, null, ox + x + dx, .17, z + dz, .05, .35, .05, C('#333'));
    box(g, null, ox + x - .75, .45, z, .4, .1, .6, C('#ccc6b5')); colAdd(ox + x - 1, z - .4, ox + x + 1, z + .4, .4);
  }
  // table
  box(g, null, ox, .75, 0, 1.6, .06, 1, C('#5a4a3a')); for (const [dx, dz] of [[-.7, -.4], [.7, -.4], [-.7, .4], [.7, .4]]) box(g, null, ox + dx, .37, dz, .06, .74, .06, C('#3a2e22'));
  colAdd(ox - .8, -.5, ox + .8, .5, .8);
  // shelves
  box(g, null, ox + 5.6, 1.1, 0, .6, 2.2, 5, C('#4a4f52')); for (let i = 0; i < 4; i++) box(g, null, ox + 5.5, .3 + i * .55, 0, .65, .04, 4.9, C('#2e3133'));
  colAdd(ox + 5.2, -2.5, ox + 6, 2.5, 2.2);
  // water barrels & generator
  for (const z of [-3.5, -2.8]) cyl(g, null, ox + 5.4, 0, z + 6.5, .3, .3, .9, 10, C('#2d5ea8'));
  box(g, null, ox + 4.2, .4, -4.2, 1.2, .8, .8, C('#a8832a')); colAdd(ox + 3.6, -4.6, ox + 4.8, -3.8, .8);
  // lamp
  cyl(g, null, ox, 2.1, 0, .01, .01, .5, 3, C('#222')); sph(g, null, ox, 2.05, 0, .08, .1, .08, 6, 5, C('#ffd27a'), 4);
  sph(g, null, ox - 4.5, 2.4, 0, .06, .08, .06, 6, 5, C('#ffd27a'), 3);
  addLight(ox, 1.9, 0, [1.2, .85, .5], .15, 'bunker'); addLight(ox - 4.5, 2.2, 0, [.8, .6, .35], .1, 'bunker');
  // posters/scratches
  box(g, null, ox + 1, 1.5, 4.84, .6, .8, .02, C('#c9b78a'), .1);
  for (let i = 0; i < 8; i++) box(g, null, ox - 2 + i * .12, 1.4, -4.84, .02, .3, .01, C('#222'));
}

/* ---------- MARKET (x=-500): old underground lab ---------- */
function buildMarket(g) {
  const ox = -500, tile = C('#a9b3aa'), dark = C('#3e4440');
  box(g, null, ox, -.05, 0, 42, .1, 26, C('#4b4f4c'));
  for (let x = -20; x <= 20; x += 2) box(g, null, ox + x, .002, 0, .03, .01, 24, C('#3a3e3b'));
  box(g, null, ox, 6.05, 0, 42, .1, 26, dark);
  wall(g, ox - 20, -12, ox + 20, -12, 6, tile, false, .4); wall(g, ox - 20, 12, ox + 20, 12, 6, tile, false, .4);
  wall(g, ox - 20, -12, ox - 20, 12, 6, tile, false, .4); wall(g, ox + 20, -12, ox + 20, -2, 6, tile, false, .4); wall(g, ox + 20, 2, ox + 20, 12, 6, tile, false, .4);
  for (let x = -19; x < 20; x += 1) box(g, null, ox + x, 1.2, -11.78, .95, .05, .02, C('#6a8a7a'));
  // stairs exit
  for (let i = 0; i < 8; i++) box(g, null, ox + 20.5 + i * .5, .2 + i * .4, 0, .5, .4, 3.8, C('#55595a'));
  box(g, null, ox + 19.8, 4.8, 0, .2, .5, 3, C('#2e9e4a'), 2.5);
  // pillars
  for (let x = -14; x <= 14; x += 7) for (const z of [-5, 5]) { box(g, null, ox + x, 3, z, .8, 6, .8, C('#8d948e')); colAdd(ox + x - .4, z - .4, ox + x + .4, z + .4, 6); }
  // lamps
  for (let x = -14; x <= 14; x += 7) { cyl(g, null, ox + x, 4.6, 0, .01, .01, 1.4, 3, C('#222')); box(g, null, ox + x, 4.55, 0, 1.6, .1, .3, C('#fff2c8'), 3); }
  addLight(ox - 10, 4.2, -6, [1.3, 1, .7], .05, 'market'); addLight(ox + 6, 4.2, -6, [1.2, .95, .7], .08, 'market'); addLight(ox - 3, 4.2, 6, [1, .9, .8], .05, 'market'); addLight(ox + 14, 3, 0, [.5, 1, .6], .03, 'market');
  // stalls
  const stall = (x, z, c) => { box(g, null, ox + x, .5, z, 4, 1, 1.2, C('#5a4632')); box(g, null, ox + x, 1.02, z, 4.1, .05, 1.3, c); colAdd(ox + x - 2, z - .6, ox + x + 2, z + .6, 1); for (let i = 0; i < 6; i++) box(g, null, ox + x - 1.6 + i * .6, 1.15, z + rr(-.3, .3), .4, .2, .25, pick([C('#2a2a2a'), C('#3a5a3a'), C('#6b4423'), C('#9a9a9a')])); box(g, null, ox + x, 2.6, z - 1.5, 4.2, .08, 2.4, c); for (const dx of [-2, 2]) box(g, null, ox + x + dx, 1.3, z - 2.6, .08, 2.6, .08, C('#333')); };
  stall(0, -8, C('#7a2b2b')); stall(10, -8, C('#2b5a7a')); stall(-10, -8, C('#3a5a2a'));
  // racks with guns
  for (let i = 0; i < 7; i++) { M4.trs(TM, ox - 2.6 + i * .8, 1.9, -11.6, 0, 0, Math.PI / 2 - .1, 1); box(g, TM, 0, 0, 0, 1.1, .08, .05, C('#222')); }
  // sandbags & barrels
  for (let i = 0; i < 10; i++) sph(g, null, ox + 13 + (i % 5) * .7, .2 + Math.floor(i / 5) * .35, 9.5, .38, .2, .25, 6, 4, C('#8a7a58'));
  colAdd(ox + 12.5, 9.1, ox + 16.6, 9.9, 1);
  cyl(g, null, ox - 5, 0, 3, .3, .3, .9, 10, C('#4a3020')); cyl(g, null, ox - 5, .85, 3, .26, .1, .3, 8, C('#ff7a20'), 3); colAdd(ox - 5.3, 2.7, ox - 4.7, 3.3, 1);
  addLight(ox - 5, 1.4, 3, [1.4, .7, .25], .4, 'market'); FIRES.push({ x: ox - 5, y: 1.1, z: 3, zone: 'market' });
  // back room (lab office)
  wall(g, ox - 14, 4, ox - 14, 8.5, 3.5, tile, false, .2); wall(g, ox - 14, 10.5, ox - 14, 12, 3.5, tile, false, .2); wall(g, ox - 20, 4, ox - 14, 4, 3.5, tile, false, .2);
  box(g, null, ox - 17.5, .4, 9, 1.8, .8, .9, C('#5a5a52')); colAdd(ox - 18.4, 8.55, ox - 16.6, 9.45, .8);
  for (let i = 0; i < 4; i++) box(g, null, ox - 19.6, .9, 5 + i * 1.6, .5, 1.8, 1.2, C('#4c5a63'));
  box(g, null, ox - 17, 2.5, 11.85, 2.4, 1.2, .04, C('#e8eee8'), .15);
  for (let i = 0; i < 5; i++) box(g, null, ox - 18 + i * .5, 2.6 + rr(-.3, .3), 11.82, .3, .02, .01, C('#a33'), .5);
  addLight(ox - 17, 3, 8, [.6, 1, .7], .3, 'market');
  // armored truck display base
  box(g, null, ox + 13, .05, 6, 6, .1, 4, C('#3a3a2a'));
}

/* ---------- TOWN (post) ---------- */
const ROADS_Z = [22, -80, 115, -270, 300], ROADS_X = [-48, 48, 140, -230, 330];
// world bounds: interiors live at x=+500 (bunker) and x=-500 (market), keep clear of them
const WX0 = -420, WX1 = 470;
const LANDMARKS = [
  { id: 'home', name: 'Sığınak (Evin)', x: 3, z: 0, r: 22 },
  { id: 'super', name: 'Süpermarket', x: 75, z: 45, r: 24 },
  { id: 'police', name: 'Polis Merkezi', x: -80, z: -40, r: 18 },
  { id: 'hosp', name: 'Devlet Hastanesi', x: 95, z: -40, r: 22 },
  { id: 'gas', name: 'Benzinlik', x: -20, z: 45, r: 16 },
  { id: 'metro', name: 'Eski Metro / Laboratuvar Pazarı', x: -85, z: 50, r: 12 },
  { id: 'stad', name: 'Stadyum (Tahliye)', x: 10, z: -165, r: 60 },
  { id: 'reactor', name: 'Reaktör Krateri', x: 200, z: 60, r: 50 },
  { id: 'base', name: 'Askeri Üs', x: -320, z: -330, r: 48, ic: 'tank' },
  { id: 'mall', name: 'Yıkık AVM', x: 260, z: 230, r: 34, ic: 'building-store' },
  { id: 'farm', name: 'Çiftlik', x: -330, z: 230, r: 44, ic: 'tractor' },
  { id: 'forest', name: 'Kara Orman', x: 395, z: -320, r: 65, ic: 'trees' },
  { id: 'nest', name: 'Devlerin Yuvası', x: 410, z: 90, r: 38, ic: 'skull' },
  { id: 'camp', name: 'Terk Edilmiş Kamp', x: -360, z: -40, r: 26, ic: 'tent' },
  { id: 'church', name: 'Kilise (İmdat sesleri)', x: 150, z: 410, r: 26, ic: 'building-church' },
];
function nearLandmark(x, z, pad) { for (const l of LANDMARKS) if (dist2(x, z, l.x, l.z) < (l.r + pad) ** 2) return l; return null; }
function onRoad(x, z, pad) { for (const rz of ROADS_Z) if (Math.abs(z - rz) < 4.5 + pad) return true; for (const rx of ROADS_X) if (Math.abs(x - rx) < 4.5 + pad) return true; return false; }

const BDOORS = [];
function shell(g, x, z, w, d, h, door, c, ru) { // door side: 'n','s','e','w' ; gap 4m
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, gw = 2.2;
  if (door) BDOORS.push(door === 'n' ? [x, z0, 0, -1] : door === 's' ? [x, z1, 0, 1] : door === 'w' ? [x0, z, -1, 0] : [x1, z, 1, 0]);
  const side = (s, a0, a1, b) => {
    if (door === s) { if (s === 'n' || s === 's') { wall(g, a0, b, x - gw, b, h, c, ru, .3); wall(g, x + gw, b, a1, b, h, c, ru, .3); box(g, null, x, h - .5, b, gw * 2, 1, .3, c); } else { wall(g, b, a0, b, z - gw, h, c, ru, .3); wall(g, b, z + gw, b, a1, h, c, ru, .3); box(g, null, b, h - .5, z, .3, 1, gw * 2, c); } }
    else if (s === 'n' || s === 's') wall(g, a0, b, a1, b, h, c, ru, .3); else wall(g, b, a0, b, a1, h, c, ru, .3);
  };
  side('n', x0, x1, z0); side('s', x0, x1, z1); side('w', z0, z1, x0); side('e', z0, z1, x1);
  box(g, null, x, .04, z, w, .08, d, C('#5a5853'));
  for (let i = 0; i < 6; i++) { M4.trs(TM, x + rr(-w / 2.5, w / 2.5), h - .1, z + rr(-d / 2.5, d / 2.5), rr(-.3, .3), R() * 3, rr(-.3, .3), 1); box(g, TM, 0, 0, 0, rr(2, 5), .25, rr(2, 4), burnt(c, .4)); }
}
function building(g, x, z, kind, rot) {
  const ru = true;
  let w, d, fl;
  if (kind === 'apt') { w = rr(12, 16); d = rr(10, 14); fl = Math.floor(rr(3, 7)); }
  else if (kind === 'shop') { w = rr(10, 14); d = rr(8, 11); fl = 1; }
  else { w = rr(7, 10); d = rr(7, 9); fl = R() < .5 ? 1 : 2; }
  const fh = 3, H = fl * fh;
  const pal = kind === 'apt' ? [C('#9a8f80'), C('#857a6c'), C('#a39a8c'), C('#7b6f62')] : [C('#b8a58a'), C('#9d8a72'), C('#a08c7a'), C('#8a7b6a'), C('#c2b49c')];
  const c = burnt(pick(pal), rr(.15, .5));
  if (R() < .12) { // collapsed
    for (let i = 0; i < 26; i++) { M4.trs(TM, x + rr(-w / 2, w / 2), rr(0, 2.5), z + rr(-d / 2, d / 2), rr(-.8, .8), R() * 3, rr(-.8, .8), 1); box(g, TM, 0, 0, 0, rr(1, 4), rr(.3, 1.5), rr(1, 3), burnt(c, R() * .5)); }
    colAdd(x - w / 3, z - d / 3, x + w / 3, z + d / 3, 2.5); return;
  }
  colAdd(x - w / 2, z - d / 2, x + w / 2, z + d / 2, H);
  // body with jagged top
  const cols = Math.max(2, Math.round(w / 4)), rows = Math.max(2, Math.round(d / 4));
  box(g, null, x, H * .45, z, w, H * .9, d, c);
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    if (R() < .25) continue; const hh = H * rr(.05, .14);
    box(g, null, x - w / 2 + (i + .5) * w / cols, H * .9 + hh / 2, z - d / 2 + (j + .5) * d / rows, w / cols + .02, hh, d / rows + .02, burnt(c, R() * .4));
  }
  // window bands
  const wc = C('#0d0e10');
  for (let f = 0; f < fl; f++) {
    const y = f * fh + 1.6;
    const nw = Math.max(1, Math.floor(w / 2.6)), nd = Math.max(1, Math.floor(d / 2.6));
    for (let i = 0; i < nw; i++) { const xx = x - w / 2 + (i + .5) * w / nw; for (const s of [-1, 1]) { const lit = R() < .05; vquad(g, xx, y, z + s * (d / 2 + .03), 1.1, 1.3, 0, s, lit ? C('#ff8a3a') : wc, lit ? .8 : 0); } }
    for (let i = 0; i < nd; i++) { const zz = z - d / 2 + (i + .5) * d / nd; for (const s of [-1, 1]) vquad(g, x + s * (w / 2 + .03), y, zz, 1.1, 1.3, s, 0, wc); }
    if (f > 0) { for (const s of [-1, 1]) { vquad(g, x, f * fh, z + s * (d / 2 + .06), w + .2, .14, 0, s, shade(c, .75)); vquad(g, x + s * (w / 2 + .06), f * fh, z, d + .2, .14, s, 0, shade(c, .75)); } }
  }
  if (kind === 'house' && R() < .7) { // broken pitched roof
    const rc = burnt(C('#6b3a2a'), .4);
    for (const s of [-1, 1]) { if (R() < .3) continue; M4.trs(TM, x, H + 1, z + s * d / 4, s * .55, 0, 0, 1); box(g, TM, 0, 0, 0, w + .4, .15, d / 2 + .6, rc); }
  }
  if (kind === 'shop') { box(g, null, x, H - .3, z + d / 2 + .5, w * .8, .6, .1, pick([C('#8a2a2a'), C('#2a5a8a'), C('#8a7a2a')]), R() < .3 ? .5 : 0); }
  // rubble
  for (let i = 0; i < 8; i++) { M4.trs(TM, x + rr(-w / 2 - 2, w / 2 + 2), .15, z + (R() < .5 ? -1 : 1) * (d / 2 + rr(.5, 2.5)), rr(-.5, .5), R() * 3, rr(-.5, .5), 1); box(g, TM, 0, 0, 0, rr(.2, 1.2), rr(.1, .5), rr(.2, 1), burnt(c, R() * .6)); }
}
function car(g, x, z, rot, burn, col) {
  M4.trs(TM, x, 0, z, 0, rot, 0, 1);
  const bc = burn ? burnt(col, .75) : col;
  box(g, TM, 0, .65, 0, 1.8, .6, 4.2, bc); box(g, TM, 0, 1.2, .2, 1.6, .55, 2.1, bc);
  box(g, TM, 0, 1.2, -.86, 1.5, .45, .06, C('#0c0d0e')); box(g, TM, 0, 1.2, 1.26, 1.5, .45, .06, C('#0c0d0e'));
  for (const [dx, dz] of [[-.9, -1.3], [.9, -1.3], [-.9, 1.3], [.9, 1.3]]) { const M = M4.mul(M4.n(), TM, M4.trs(M4.n(), dx, .35, dz, 0, 0, Math.PI / 2, 1)); cyl(g, M, 0, -.12, 0, .35, .35, .24, 8, C('#151515')); }
  const ext = Math.abs(Math.sin(rot)) * 2.1 + Math.abs(Math.cos(rot)) * .9, exz = Math.abs(Math.cos(rot)) * 2.1 + Math.abs(Math.sin(rot)) * .9;
  colAdd(x - ext, z - exz, x + ext, z + exz, 1.5);
}
function buildOutskirts(g) {
  // hiding spots: dumpsters by the roads + every wardrobe/locker
  for (let i = 0; i < 70; i++) {
    const onX = R() < .5, rd = onX ? pick(ROADS_X) : pick(ROADS_Z), side = R() < .5 ? -1 : 1, t = rr(WX0 + 30, WX1 - 30);
    const x = onX ? rd + side * 7.2 : t, z = onX ? t : rd + side * 7.2; if (nearLandmark(x, z, 6) || blocked(x, z, 1.4)) continue;
    // keep clear of walls so a dumpster never plugs a doorway or an alley
    { const near = []; colQuery(x - 2.8, z - 2.8, x + 2.8, z + 2.8, near); if (near.some(c => !c.dead && c.y1 > 1.3)) continue; }
    const yaw = onX ? side * Math.PI / 2 : (side > 0 ? 0 : Math.PI), rot = onX ? Math.PI / 2 : 0;
    M4.trs(TM, x, 0, z, 0, rot, 0, 1); box(g, TM, 0, .6, 0, 1.9, 1.2, 1.1, pick([C('#2f4a33'), C('#3a3f46'), C('#5a3a22')])); box(g, TM, 0, 1.24, -.05, 1.95, .08, 1.2, C('#2a2a28')); box(g, TM, -.95, .3, 0, .05, .2, .9, C('#222'));
    colAdd(x - (onX ? .55 : .95), z - (onX ? .95 : .55), x + (onX ? .55 : .95), z + (onX ? .95 : .55), 1.25);
    HIDES.push({ x, z, yaw, k: 'dumpster' });
  }
  for (const L of LOOTS) if (L.kind === 'cab' || L.kind === 'locker') HIDES.push({ x: L.x, z: L.z, yaw: (L.rot || 0) + Math.PI, k: L.kind });
  const L = id => LANDMARKS.find(l => l.id === id), lt = (x, z, kind, table, rot) => LOOTS.push({ id: 'lt' + LOOTS.length, x, y: 0, z, kind, table, rot });
  // --- military base: fence, barracks, tanks, ammo lockers
  { const { x, z } = L('base'), olive = C('#4e5236'), concrete = C('#8a8a80');
    for (let i = -40; i <= 40; i += 4) for (const [fx, fz, rot] of [[x + i, z - 42, 0], [x + i, z + 42, 0], [x - 42, z + i, 1], [x + 42, z + i, 1]]) { if (fz === z + 42 && Math.abs(i) < 7) continue; if (R() < .15) continue; M4.trs(TM, fx, 1.3, fz, rr(-.1, .1), rot ? Math.PI / 2 : 0, rr(-.15, .15), 1); box(g, TM, 0, 0, 0, 3.9, 2.6, .06, C('#6a6a62')); colAdd(fx - (rot ? .1 : 2), fz - (rot ? 2 : .1), fx + (rot ? .1 : 2), fz + (rot ? 2 : .1), 2.6); }
    shell(g, x - 20, z - 18, 24, 12, 4, 's', concrete, true); shell(g, x + 20, z - 18, 24, 12, 4, 's', concrete, true); shell(g, x, z + 18, 30, 14, 5, 'n', olive, true);
    for (let i = 0; i < 5; i++) { lt(x - 30 + i * 4, z - 22, 'locker', 'base', 0); lt(x + 10 + i * 4, z - 22, 'locker', 'base', 0); }
    for (let i = 0; i < 6; i++) lt(x - 12 + i * 5, z + 22, 'crate', 'base', 0);
    for (const [tx, tz, a] of [[x - 22, z + 2, .3], [x + 24, z + 4, -.5], [x + 2, z - 4, 1.4]]) { M4.trs(TM, tx, 0, tz, 0, a, 0, 1); box(g, TM, 0, .9, 0, 3.6, 1.4, 7, burnt(olive, .3)); box(g, TM, 0, 2, -.4, 2.6, 1, 3, burnt(olive, .4)); box(g, TM, 0, 2.1, 2.6, .3, .3, 4.5, burnt(C('#3a3c2a'), .4)); box(g, TM, -1.9, .5, 0, .4, 1, 7.2, C('#222')); box(g, TM, 1.9, .5, 0, .4, 1, 7.2, C('#222')); colAdd(tx - 3, tz - 3.5, tx + 3, tz + 3.5, 2.6); }
    for (let i = 0; i < 30; i++) { const a = R() * TAU, r = rr(8, 36); M4.trs(TM, x + Math.cos(a) * r, .4, z + Math.sin(a) * r, 0, R() * 3, 0, 1); box(g, TM, 0, 0, 0, 1.2, .8, .9, C('#8a7a50')); }
    addLight(x, 4, z, [1.4, .3, .2], .5, 'out'); }
  // --- mall
  { const { x, z } = L('mall'); shell(g, x, z, 48, 30, 8, 'n', C('#a8a8a0'), true);
    box(g, null, x, 8.8, z - 15.2, 24, 2, .4, C('#2a6ab0'), .5);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) { const sx = x - 15 + k * 10, sz = z - 6 + r * 5; box(g, null, sx, .9, sz, 7, 1.8, .9, C('#6c7a80')); colAdd(sx - 3.5, sz - .45, sx + 3.5, sz + .45, 1.8); if (R() < .7) lt(sx + rr(-2, 2), sz + 1.2, 'shelf', 'super'); }
    for (let i = 0; i < 4; i++) lt(x - 20 + i * 2.5, z + 13, 'fridge', 'super', Math.PI); }
  // --- farm: barn, fields, silo, well
  { const { x, z } = L('farm'); shell(g, x + 10, z - 10, 20, 14, 6, 'w', C('#7a3a2a'), true);
    cyl(g, null, x - 18, 0, z - 20, 4, 4, 14, 16, C('#9a9a92')); colAdd(x - 22, z - 24, x - 14, z - 16, 14);
    for (let r = 0; r < 10; r++) box(g, null, x + 2, .12, z + 8 + r * 2.4, 36, .22, .9, C('#4a3e22'));
    for (let i = 0; i < 40; i++) { M4.trs(TM, x + rr(-16, 20), .45, z + rr(8, 32), rr(-.4, .4), R() * 3, rr(-.4, .4), 1); box(g, TM, 0, 0, 0, .1, .9, .1, C('#6a6a2a')); }
    cyl(g, null, x - 6, 0, z - 2, 1.2, 1.2, .9, 12, C('#6a6460')); colAdd(x - 7.2, z - 3.2, x - 4.8, z - .8, 1);
    for (let i = 0; i < 6; i++) lt(x + 4 + (i % 3) * 5, z - 14 + Math.floor(i / 3) * 6, i % 2 ? 'fridge' : 'crate', 'farm');
    lt(x - 6, z + 1.5, 'bag', 'farm'); for (let i = 0; i < 8; i++) TREES.push({ id: 'tr' + TREES.length, x: x - 34 + rr(-4, 4), z: z - 30 + i * 8, v: Math.floor(R() * 3), hp: 3 }); }
  // --- black forest
  { const { x, z, r } = L('forest'); for (let i = 0; i < 70; i++) { const a = R() * TAU, d = Math.sqrt(R()) * r; const tx = x + Math.cos(a) * d, tz = z + Math.sin(a) * d; if (tx > WX1 - 6 || tz < WX0 + 6) continue; TREES.push({ id: 'tr' + TREES.length, x: tx, z: tz, v: Math.floor(R() * 3), hp: 3 }); }
    for (let i = 0; i < 8; i++) lt(x + rr(-40, 30), z + rr(-30, 40), pick(['body', 'bag']), 'camp'); }
  // --- giants' nest: bones, flesh mounds, glowing sacs, rich loot
  { const { x, z } = L('nest'); cyl(g, null, x, .02, z, 30, 30, .04, 24, C('#2a1e1a'), 0, true);
    for (let i = 0; i < 50; i++) { const a = R() * TAU, r = rr(4, 32); M4.trs(TM, x + Math.cos(a) * r, rr(0, .6), z + Math.sin(a) * r, rr(-1, 1), R() * 3, rr(-1, 1), 1); box(g, TM, 0, 0, 0, rr(.1, .25), rr(.1, .2), rr(.8, 2.2), C('#d8d0b8')); }
    for (let i = 0; i < 14; i++) { const a = R() * TAU, r = rr(6, 26); const mx = x + Math.cos(a) * r, mz = z + Math.sin(a) * r, s = rr(1.5, 3.5); sph(g, null, mx, s * .3, mz, s, s * .5, s, 8, 5, C('#5a3a32')); colAdd(mx - s * .7, mz - s * .7, mx + s * .7, mz + s * .7, s * .6); }
    for (let i = 0; i < 9; i++) { const a = R() * TAU, r = rr(3, 20); sph(g, null, x + Math.cos(a) * r, .6, z + Math.sin(a) * r, .7, .9, .7, 8, 6, C('#9aff5a'), 2.2); }
    addLight(x, 2, z, [.5, 1.3, .3], .4, 'out');
    for (let i = 0; i < 6; i++) lt(x + rr(-14, 14), z + rr(-14, 14), pick(['body', 'bag', 'crate']), 'nest');
    RAD.push({ x, z, r: 30, k: 1.2 }); }
  // --- abandoned camp
  { const { x, z } = L('camp'); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, tx = x + Math.cos(a) * 12, tz = z + Math.sin(a) * 12; M4.trs(TM, tx, 0, tz, 0, -a, 0, 1); box(g, TM, 0, .9, 0, 3, 1.8, 3.6, pick([C('#4a5a3a'), C('#6a5a3a'), C('#3a4a5a')])); colAdd(tx - 1.6, tz - 1.6, tx + 1.6, tz + 1.6, 1.8); lt(tx - Math.cos(a) * 2.6, tz - Math.sin(a) * 2.6, i % 3 ? 'bag' : 'body', 'camp'); }
    FIRES.push({ x, y: .5, z, zone: 'out' }); addLight(x, 1.2, z, [1.6, .7, .25], .5, 'out'); cyl(g, null, x, 0, z, 1.2, 1.2, .3, 10, C('#2a2622')); colAdd(x - 1, z - 1, x + 1, z + 1, .4); }
  // --- church (the cries come from here)
  { const { x, z } = L('church'); shell(g, x, z, 14, 26, 9, 's', C('#b0a898'), true);
    box(g, null, x, 13, z - 12, 5, 8, 5, burnt(C('#a09888'), .3)); colAdd(x - 2.5, z - 14.5, x + 2.5, z - 9.5, 17); box(g, null, x, 18, z - 12, .4, 3, .4, C('#3a3a3a')); box(g, null, x, 18.6, z - 12, 1.8, .4, .4, C('#3a3a3a'));
    for (let r = 0; r < 6; r++) for (const sx of [-3.5, 3.5]) { box(g, null, x + sx, .5, z - 6 + r * 3, 4.5, 1, .5, C('#5a3e2a')); colAdd(x + sx - 2.25, z - 6.25 + r * 3, x + sx + 2.25, z - 5.75 + r * 3, 1); }
    for (let i = 0; i < 4; i++) lt(x + rr(-5, 5), z + rr(-10, 10), pick(['body', 'bag', 'cab']), 'home');
    addLight(x, 3, z, [1.3, .9, .5], .5, 'out'); }
}
function buildTown(g) {
  R = mulberry(4242); NOBOT = true;
  // ground
  const S0 = WX0, S1 = WX1, N = 76, cs = (S1 - S0) / N;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = S0 + (i + .5) * cs, z = S0 + (j + .5) * cs;
    let c = mix3(C('#57524b'), C('#6d665c'), R());
    if (dist2(x, z, 200, 60) < 60 * 60) c = mix3(c, C('#2d2f26'), .6);
    if (dist2(x, z, -330, 230) < 50 * 50 || dist2(x, z, 395, -320) < 75 * 75) c = mix3(c, C('#3d3a26'), .55);
    if (R() < .15) c = mix3(c, C('#3e3a33'), .6);
    gquad(g, x, 0, z, cs + .01, cs + .01, c);
  }
  // ash drifts
  for (let i = 0; i < 700; i++) { const x = rr(S0, S1), z = rr(S0, S1); gquad(g, x, .015, z, rr(1, 5), rr(1, 5), mix3(C('#8d8880'), C('#a29d95'), R()), 0, R() * 3); }
  // roads
  const asph = C('#2c2c2e'), line = C('#c8b450'), curb = C('#76726b');
  for (const z of ROADS_Z) { box(g, null, (WX0 + WX1) / 2, .03, z, WX1 - WX0, .05, 9, asph); for (let x = WX0 + 2; x < WX1 - 2; x += 6) box(g, null, x, .06, z, 3, .01, .15, line, .05); box(g, null, (WX0 + WX1) / 2, .08, z - 5.2, WX1 - WX0, .16, 1.4, curb); box(g, null, (WX0 + WX1) / 2, .08, z + 5.2, WX1 - WX0, .16, 1.4, curb); }
  for (const x of ROADS_X) { box(g, null, x, .035, (WX0 + WX1) / 2, 9, .05, WX1 - WX0, asph); for (let z = WX0 + 2; z < WX1 - 2; z += 6) box(g, null, x, .065, z, .15, .01, 3, line, .05); box(g, null, x - 5.2, .085, (WX0 + WX1) / 2, 1.4, .16, WX1 - WX0, curb); box(g, null, x + 5.2, .085, (WX0 + WX1) / 2, 1.4, .16, WX1 - WX0, curb); }
  // cracks / craters on road
  for (let i = 0; i < 200; i++) { const onX = R() < .5; const x = onX ? pick(ROADS_X) + rr(-4, 4) : rr(WX0 + 10, WX1 - 10), z = onX ? rr(WX0 + 10, WX1 - 10) : pick(ROADS_Z) + rr(-4, 4); gquad(g, x, .07, z, rr(.1, .3), rr(1, 4), C('#141414'), 0, R() * 3); }
  // our yard: broken fence & house
  for (let x = -16; x <= 16; x += 2) for (const z of [-14, 16]) if (R() < .6 && !(z === 16 && Math.abs(x) < 3)) { M4.trs(TM, x, .6, z, rr(-.2, .2), 0, rr(-.3, .3), 1); box(g, TM, 0, 0, 0, 1.9, 1.2, .08, burnt(C('#8a7a5a'), .5)); }
  for (let z = -14; z <= 16; z += 2) for (const x of [-16, 16]) if (R() < .6) { M4.trs(TM, x, .6, z, 0, 0, rr(-.3, .3), 1); box(g, TM, 0, 0, 0, .08, 1.2, 1.9, burnt(C('#8a7a5a'), .5)); }
  buildHouse(g, true);
  // chests and cupboards inside our own (ruined) house
  for (const [x, z, k, rot] of [[6.6, 4.7, 'cab', Math.PI], [-6.6, 5.2, 'cab', Math.PI], [-3.2, -1, 'crate', 0], [-7.2, -4.6, 'crate', .3], [4.6, -.9, 'cab', Math.PI], [9.6, 3.8, 'crate', 0], [12.6, -2.2, 'crate', 1], [10.4, -3.6, 'locker', 0]]) LOOTS.push({ id: 'hl' + LOOTS.length, x, y: 0, z, kind: k, table: 'home', rot });
  // buildings
  const BL = [];
  for (let x = WX0 + 22; x <= WX1 - 22; x += 24) for (let z = WX0 + 22; z <= WX1 - 22; z += 24) {
    const jx = x + rr(-3, 3), jz = z + rr(-3, 3);
    if (onRoad(jx, jz, 9)) continue; if (nearLandmark(jx, jz, 10)) continue; if (Math.abs(jx) < 26 && jz > -24 && jz < 22) continue;
    const d0 = Math.hypot(jx, jz), outer = Math.max(Math.abs(jx - 40), Math.abs(jz - 40)) > 300;
    if (R() < (d0 < 60 ? .55 : outer ? .38 : .75)) { building(g, jx, jz, outer ? pick(['house', 'house', 'shop']) : d0 > 140 && R() < .5 ? 'apt' : pick(['house', 'house', 'shop', 'apt']), 0); BL.push([jx, jz]); }
    else {
      // empty lot: trees, scrap, loot
      if (R() < .7) TREES.push({ id: 'tr' + TREES.length, x: jx + rr(-4, 4), z: jz + rr(-4, 4), v: Math.floor(R() * 3), hp: 3 });
      if (R() < .6) SCRAPS.push({ id: 'sc' + SCRAPS.length, x: jx + rr(-5, 5), z: jz + rr(-5, 5), v: Math.floor(R() * 2), left: 3 });
      if (R() < .5) LOOTS.push({ id: 'lt' + LOOTS.length, x: jx + rr(-5, 5), y: 0, z: jz + rr(-5, 5), kind: pick(['crate', 'body', 'bag', 'cab']), table: 'street' });
    }
  }
  // loot near buildings (door-side cabinets/fridges)
  for (const [bx, bz] of BL) for (let q = 0; q < (R() < .4 ? 2 : 1); q++) if (R() < .7) LOOTS.push({ id: 'lt' + LOOTS.length, x: bx + rr(-4, 4), y: 0, z: bz + (R() < .5 ? -1 : 1) * rr(7.5, 9), kind: pick(['cab', 'fridge', 'crate', 'body']), table: 'home' });
  // yard trees near home
  for (const [x, z] of [[-12, -10], [12, 12], [-12, 12]]) TREES.push({ id: 'tr' + TREES.length, x, z, v: 2, hp: 3 });
  SCRAPS.push({ id: 'sc' + SCRAPS.length, x: -10, z: 9, v: 0, left: 4 }, { id: 'sc' + SCRAPS.length + 1, x: 18, z: -6, v: 1, left: 4 });
  // wreck cars
  const carCols = [C('#7a2a22'), C('#2a3f6a'), C('#bdbdb5'), C('#3a3a3a'), C('#6a6a2a'), C('#2a5a4a')];
  for (let i = 0; i < 110; i++) {
    const onX = R() < .5, x = onX ? pick(ROADS_X) + rr(-3, 3) : rr(WX0 + 20, WX1 - 20), z = onX ? rr(WX0 + 20, WX1 - 20) : pick(ROADS_Z) + rr(-3, 3);
    if (dist2(x, z, 6, 22) < 100 || nearLandmark(x, z, -8) && nearLandmark(x, z, -8).id === 'stad') continue;
    const rot = (onX ? 0 : Math.PI / 2) + rr(-.5, .5) + (R() < .5 ? Math.PI : 0), burn = R() < .55;
    car(g, x, z, rot, burn, pick(carCols));
    if (R() < .35) LOOTS.push({ id: 'lt' + LOOTS.length, x: x + Math.cos(rot) * 1.6, y: 0, z: z - Math.sin(rot) * 1.6, kind: 'trunk', table: 'car' });
    if (burn && R() < .25) { addLight(x, 1.8, z, [1.6, .7, .2], .5, 'out'); FIRES.push({ x, y: 1.4, z, zone: 'out' }); box(g, null, x, 1.5, z, 1.2, .3, 1.5, C('#ff6a1a'), 3); }
  }
  // street lamps / poles
  for (const z of ROADS_Z) for (let x = WX0 + 20; x < WX1 - 10; x += 30) { const xx = x + rr(-2, 2), zz = z + 6.3; if (nearLandmark(xx, zz, 0)) continue; M4.trs(TM, xx, 0, zz, rr(-.25, .25), 0, rr(-.25, .25), 1); cyl(g, TM, 0, 0, 0, .1, .07, 7, 6, C('#3a3d40')); box(g, TM, .6, 7, 0, 1.4, .1, .2, C('#3a3d40')); }
  // fire barrels
  for (let i = 0; i < 30; i++) { const x = rr(WX0 + 40, WX1 - 40), z = rr(WX0 + 40, WX1 - 40); if (blocked(x, z, 1)) continue; FIRES.push({ x, y: 1.1, z, zone: 'out', mesh: 1 }); addLight(x, 1.6, z, [1.5, .7, .25], .5, 'out'); colAdd(x - .3, z - .3, x + .3, z + .3, 1); }
  // ---- LANDMARKS ----
  // supermarket
  shell(g, 75, 45, 30, 20, 5, 'n', C('#b0aaa0'), true);
  box(g, null, 75, 5.6, 34.6, 16, 1.4, .3, C('#c43a2a'), .7);
  for (let i = 0; i < 4; i++) { const sx = 66 + i * 6; box(g, null, sx, .9, 47, 1, 1.8, 12, C('#6c7a80')); colAdd(sx - .5, 41, sx + .5, 53, 1.8); for (let k = 0; k < 3; k++) LOOTS.push({ id: 'lt' + LOOTS.length, x: sx + .9, y: 0, z: 43 + k * 4, kind: 'shelf', table: 'super' }); }
  box(g, null, 82, .5, 39, 6, 1, 1.2, C('#5a5a5a')); colAdd(79, 38.4, 85, 39.6, 1);
  // police
  shell(g, -80, -40, 20, 16, 4.5, 'e', C('#8a9298'), true);
  box(g, null, -69.8, 3.6, -40, .3, .5, 10, C('#2a4a9a'), .6);
  for (let i = 0; i < 5; i++) LOOTS.push({ id: 'lt' + LOOTS.length, x: -89, y: 0, z: -46 + i * 2.4, kind: 'locker', table: 'police', rot: Math.PI / 2 });
  car(g, -64, -30, .3, false, C('#e8e8e8')); box(g, null, -64, 1.55, -30, .9, .12, .3, C('#2a4aff'), 2);
  // hospital
  shell(g, 95, -40, 26, 18, 6, 'w', C('#d7d7cf'), true);
  box(g, null, 81.8, 6.6, -40, .3, 1.2, 1.2, C('#ff2a2a'), 1.4); box(g, null, 81.8, 6.6, -40, .32, .4, 3, C('#ff2a2a'), 1.4); box(g, null, 81.8, 6.6, -40, .32, 3, .4, C('#ff2a2a'), 1.4);
  for (let i = 0; i < 6; i++) { box(g, null, 90 + (i % 3) * 5, .4, -46 + Math.floor(i / 3) * 12, 2, .6, 1, C('#cfd6d6')); colAdd(89 + (i % 3) * 5, -46.5 + Math.floor(i / 3) * 12, 91 + (i % 3) * 5, -45.5 + Math.floor(i / 3) * 12, .7); }
  for (let i = 0; i < 5; i++) LOOTS.push({ id: 'lt' + LOOTS.length, x: 105 + rr(-1, 1), y: 0, z: -46 + i * 3, kind: 'cab', table: 'hosp', rot: -Math.PI / 2 });
  // gas station
  for (const [dx, dz] of [[-6, -4], [6, -4], [-6, 4], [6, 4]]) { cyl(g, null, -20 + dx, 0, 45 + dz, .25, .25, 4.5, 8, C('#cfcfc8')); colAdd(-20 + dx - .25, 45 + dz - .25, -20 + dx + .25, 45 + dz + .25, 4.5); }
  M4.trs(TM, -20, 4.8, 45, .05, 0, -.04, 1); box(g, TM, 0, 0, 0, 16, .5, 12, C('#c9c3b5')); box(g, TM, 0, -.1, 6.05, 16, .3, .1, C('#2a7a3a'), .4);
  for (const dx of [-3, 3]) { box(g, null, -20 + dx, .8, 45, .8, 1.6, .5, C('#8a2a2a')); colAdd(-20 + dx - .4, 44.75, -20 + dx + .4, 45.25, 1.6); }
  shell(g, -20, 58, 10, 7, 3.5, 'n', C('#bdb6a6'), true);
  for (let i = 0; i < 3; i++) LOOTS.push({ id: 'lt' + LOOTS.length, x: -23 + i * 3, y: 0, z: 60.5, kind: 'shelf', table: 'gas' });
  // metro entrance
  box(g, null, -85, 1.6, 47, 7, 3.2, .3, C('#7a7a72')); box(g, null, -88.4, 1.6, 50, .3, 3.2, 6, C('#7a7a72')); box(g, null, -81.6, 1.6, 50, .3, 3.2, 6, C('#7a7a72'));
  colAdd(-88.6, 46.8, -81.4, 47.2, 3.2); colAdd(-88.6, 47, -88.2, 53, 3.2); colAdd(-81.8, 47, -81.4, 53, 3.2);
  box(g, null, -85, 3.4, 50, 7.4, .2, 6.6, C('#55554f'));
  for (let i = 0; i < 6; i++) box(g, null, -85, -.1 - i * .25, 49 + i * .6, 6.4, .3, .6, C('#3a3a38'));
  box(g, null, -85, .02, 51, 6.4, .02, 3.5, C('#050505'));
  box(g, null, -85, 3.9, 46.8, 3, .8, .2, C('#d9c22a'), 1.2);
  addLight(-85, 2.8, 51, [.4, .9, .5], .2, 'out', { metro: 1 });
  // stadium
  const sx = 10, sz = -165;
  for (let i = 0; i < 48; i++) {
    const a = i / 48 * TAU; if (Math.abs(a - Math.PI / 2) < .2) continue;
    const ex = Math.cos(a), ez = Math.sin(a);
    for (let t = 0; t < 4; t++) { const rx = 52 + t * 3, rz = 36 + t * 3; M4.trs(TM, sx + ex * rx, 0, sz + ez * rz, 0, -a + Math.PI / 2, 0, 1); box(g, TM, 0, 1 + t * 1.6, 0, 7.5, 2 + t * 3.2, 3, burnt(C('#9a9890'), .2 + R() * .3)); }
    const cx = sx + ex * 58, cz = sz + ez * 42; colAdd(cx - 4, cz - 4, cx + 4, cz + 4, 10);
  }
  box(g, null, sx, .03, sz, 90, .04, 60, C('#3d4a2e'));
  for (let x = -40; x <= 40; x += 20) box(g, null, sx + x, .06, sz, .2, .01, 58, C('#9a9a8a'));
  cyl(g, null, sx, .02, sz, 9, 9, .06, 24, C('#2a2a2a'), 0, true);
  box(g, null, sx - 2, .1, sz, .8, .02, 6, C('#eeeeee'), 1.5); box(g, null, sx + 2, .1, sz, .8, .02, 6, C('#eeeeee'), 1.5); box(g, null, sx, .1, sz, 4, .02, .8, C('#eeeeee'), 1.5);
  for (const [dx, dz] of [[-45, -32], [45, -32], [-45, 32], [45, 32]]) { cyl(g, null, sx + dx, 0, sz + dz, .5, .4, 26, 6, C('#5a5a5a')); box(g, null, sx + dx, 26, sz + dz, 4, 2, .6, C('#ffffff'), R() < .5 ? 1 : 0); }
  addLight(sx, 6, sz, [.4, .5, .6], 0, 'out', { stad: 1 });
  // reactor
  const rx = 200, rz = 60;
  cyl(g, null, rx + 25, 0, rz + 25, 18, 11, 30, 20, C('#8d8a82'), 0, false);
  for (let i = 0; i < 12; i++) { const a = R() * TAU; M4.trs(TM, rx + 25 + Math.cos(a) * 11, 30 + rr(-3, 1), rz + 25 + Math.sin(a) * 11, rr(-.4, .4), a, rr(-.4, .4), 1); box(g, TM, 0, 0, 0, rr(3, 6), rr(1, 4), 1, C('#7a776f')); }
  colAdd(rx + 10, rz + 10, rx + 40, rz + 40, 30);
  box(g, null, rx - 20, 6, rz + 30, 20, 12, 16, burnt(C('#9a9a92'), .5)); colAdd(rx - 30, rz + 22, rx - 10, rz + 38, 12);
  for (let i = 0; i < 60; i++) { const a = R() * TAU, r = rr(24, 34); M4.trs(TM, rx + Math.cos(a) * r, rr(0, 1.5), rz + Math.sin(a) * r, rr(-.6, .6), R() * 3, rr(-.6, .6), 1); box(g, TM, 0, 0, 0, rr(1, 4), rr(.5, 2.5), rr(1, 3), pick([C('#3a3833'), C('#4a463e'), C('#2a2824')])); }
  cyl(g, null, rx, .01, rz, 24, 24, .03, 28, C('#1c1e18'), 0, true);
  for (let i = 0; i < 9; i++) { const a = R() * TAU, r = rr(4, 20); cyl(g, null, rx + Math.cos(a) * r, .05, rz + Math.sin(a) * r, rr(1.5, 3.5), rr(1.5, 3.5), .02, 12, C('#5aff3a'), 2.5, true); }
  addLight(rx, 2, rz, [.4, 1.4, .3], .3, 'out'); addLight(rx + 10, 2, rz - 8, [.3, 1.2, .3], .3, 'out');
  RAD.push({ x: rx, z: rz, r: 48, k: 5 });
  for (let i = 0; i < 10; i++) { const x = rr(WX0 + 50, WX1 - 50), z = rr(WX0 + 50, WX1 - 50); if (nearLandmark(x, z, 5) || onRoad(x, z, 0)) continue; RAD.push({ x, z, r: 10, k: 1.6 }); for (let k = 0; k < 3; k++) cyl(g, null, x + rr(-4, 4), .05, z + rr(-4, 4), rr(.8, 2), rr(.8, 2), .02, 10, C('#6aff3a'), 2, true); addLight(x, 1, z, [.2, .8, .2], .3, 'out'); }
  // NOTES
  LOOTS.push({ id: 'note1', x: -85, y: 0, z: -44, kind: 'note', table: 'note', note: 1 });
  LOOTS.push({ id: 'note2', x: 102, y: 0, z: -33, kind: 'note', table: 'note', note: 2 });
  // map boundary
  NOBOT = false;
  NOBOT = true; buildOutskirts(g); NOBOT = false;
  colAdd(WX0 - 2, WX0 - 2, WX0 + 2, WX1 + 2, 20); colAdd(WX1 - 2, WX0 - 2, WX1 + 2, WX1 + 2, 20); colAdd(WX0 - 2, WX0 - 2, WX1 + 2, WX0 + 2, 20); colAdd(WX0 - 2, WX1 - 2, WX1 + 2, WX1 + 2, 20);
  R = mulberry(Date.now() & 0xffff);
}
