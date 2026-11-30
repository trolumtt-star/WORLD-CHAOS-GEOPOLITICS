/* ================= RENDER ================= */
const PROJ = M4.n(), VIEW = M4.n(), PV = M4.n(), CAMM = M4.n(), MM = M4.n(), M2 = M4.n(), ID = M4.n();
const ENV = { cam: new Float32Array(3), sunD: new Float32Array(3), sunC: new Float32Array(3), sky: new Float32Array(3), gnd: new Float32Array(3), fogLin: new Float32Array(3), flP: new Float32Array(3), flD: new Float32Array([0, 0, -1]), plp: new Float32Array(12), plc: new Float32Array(12), fog: .02, exp: 1.2, grit: 1, flOn: 0, haze: 0 };
let CW = 0, CH = 0;
const set3 = (a, v) => { a[0] = v[0]; a[1] = v[1]; a[2] = v[2]; };
function resize() {
  const q = Q(), dpr = Math.min(devicePixelRatio || 1, q.dpr) * q.scale;
  const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  if (w !== CW || h !== CH) { CW = cvs.width = w; CH = cvs.height = h; }
}
function computeEnv(zone, clock) {
  let sky, gnd, sunC, fogC, fog, exp = 1.25, sd = [.3, -.6, .4], haze = 0;
  if (zone === 'house') {
    const al = S.phase === 'scramble' || S.phase === 'blast' ? .5 + .5 * Math.sin(T * 6) : 0;
    sky = [.62 + al * .5, .56 - al * .2, .5 - al * .25]; gnd = [.22, .18, .15]; sunC = [0, 0, 0]; fogC = [.75, .7, .64]; fog = .012; exp = 1.15;
  } else if (zone === 'bunker') { sky = [.1, .085, .07]; gnd = [.035, .03, .028]; sunC = [0, 0, 0]; fogC = [.03, .026, .022]; fog = .05; exp = 1.6; }
  else if (zone === 'market') { sky = [.17, .17, .15]; gnd = [.05, .05, .05]; sunC = [0, 0, 0]; fogC = [.05, .05, .045]; fog = .03; exp = 1.45; }
  else {
    const h = clock, k = clamp((h - 5) / 3, 0, 1) * (1 - clamp((h - 18.5) / 2.5, 0, 1)), dusk = Math.max(0, 1 - Math.abs(h - 19) / 1.6) + Math.max(0, 1 - Math.abs(h - 6.5) / 1.4);
    sky = mix3([.06, .065, .09], [.5, .44, .38], k); sky = mix3(sky, [.6, .36, .22], dusk * .35);
    gnd = mix3([.012, .012, .018], [.2, .17, .14], k);
    sunC = mix3([.05, .065, .11], [1, .66, .44], k); sunC = mix3(sunC, [1.1, .5, .25], dusk * .4);
    fogC = mix3([.035, .04, .055], [.5, .46, .41], k); fogC = mix3(fogC, [.55, .38, .28], dusk * .3);
    fog = lerp(.036, .021, k) * Q().fogk;
    const a = (h - 6) / 13 * Math.PI; sd = [-Math.cos(a) * .7, -Math.max(.25, Math.sin(a)), -.5];
    const rd = Math.hypot(P.x - 200, P.z - 60); if (rd < 70 && zone === 'out' && S.phase !== 'menu') { const t = 1 - rd / 70; fogC = mix3(fogC, [.25, .4, .18], t * .6); fog *= 1 + t * .4; }
    haze = 1; exp = 1.3;
  }
  if (S.flicker > 0 && (zone === 'house' || zone === 'bunker')) { S.flicker -= DT; if (R() < .25) { sky = shade(sky, .25); exp *= .6; } }
  const l = Math.hypot(sd[0], sd[1], sd[2]);
  set3(ENV.sky, sky); set3(ENV.gnd, gnd); set3(ENV.sunC, sunC); ENV.sunD[0] = sd[0] / l; ENV.sunD[1] = sd[1] / l; ENV.sunD[2] = sd[2] / l;
  ENV.fogLin[0] = fogC[0] * fogC[0]; ENV.fogLin[1] = fogC[1] * fogC[1]; ENV.fogLin[2] = fogC[2] * fogC[2];
  ENV.fog = fog; ENV.exp = exp; ENV.grit = Q().grit; ENV.haze = haze;
  ENV.clear = ENV.fogLin.map(v => Math.sqrt(1 - Math.exp(-v * exp)));
}
function pickLights(zone, cx, cz) {
  const c = [];
  for (const l of LIGHTS) { if (!l.on || l.zone !== zone) continue; const d = dist2(l.x, l.z, cx, cz); if (d < 50 * 50) c.push([d, l]); }
  c.sort((a, b) => a[0] - b[0]);
  ENV.plp.fill(0); ENV.plc.fill(0);
  let n = 0;
  if (P.muzzle > 0 && S.phase !== 'menu') { const f = camDir().f; ENV.plp[0] = cx + f[0]; ENV.plp[1] = P.eye; ENV.plp[2] = cz + f[2]; ENV.plc[0] = 4; ENV.plc[1] = 2.8; ENV.plc[2] = 1.4; n = 1; }
  for (const r of RP.values()) if (r.fl && r.zone === zone && r.alive && n < 2) { const f = fwd(r.yaw); ENV.plp[n * 3] = r.x + f[0] * 2.8; ENV.plp[n * 3 + 1] = 1.1; ENV.plp[n * 3 + 2] = r.z + f[1] * 2.8; ENV.plc[n * 3] = 1.3; ENV.plc[n * 3 + 1] = 1.25; ENV.plc[n * 3 + 2] = 1.1; n++; }
  for (let i = 0; i < c.length && n < 4; i++, n++) {
    const l = c[i][1]; let k = 1 - l.fl * (.5 + .5 * Math.sin(T * 17 + l.x * 3) * Math.sin(T * 7.3 + l.z));
    if (S.flicker > 0 && zone !== 'out' && R() < .3) k *= .1;
    ENV.plp[n * 3] = l.x; ENV.plp[n * 3 + 1] = l.y; ENV.plp[n * 3 + 2] = l.z;
    ENV.plc[n * 3] = l.c[0] * k * 2.2; ENV.plc[n * 3 + 1] = l.c[1] * k * 2.2; ENV.plc[n * 3 + 2] = l.c[2] * k * 2.2;
  }
}
const pose = {};
function clearPose() { for (const k in pose) delete pose[k]; return pose; }
function allyPose(a) {
  const p = clearPose();
  if (!a.alive) { p.rx = 1.5; p.aL = .3; p.aR = .2; return p; }
  poseWalk(p, a.ph, clamp(a.spd / 5, 0, 1) * .75, clamp(a.spd / 5, 0, 1) * .7);
  if (a.shootT > 0) { p.aR = 1.5; p.fR = .1; p.aL = 1.35; p.aLz = -.35; p.fL = .3; }
  if (P.crouch && P.zone === 'out' && a.spd < 2) { p.lean = -.3; p.kL -= .5; p.kR -= .5; p.lL += .3; p.lR += .3; }
  p.hy = Math.sin(T * .7 + a.ph) * .25;
  if (a.hurtT > 0) p.lean = (p.lean || 0) + .3;
  return p;
}
function monPose(m) {
  const p = clearPose(), sp = m.spd, run = sp > 2.5;
  if (!m.alive) { const k = Math.min(1, m.dead * 2.5); p.rx = 1.45 * k; p.aL = .5; p.aR = -.3; p.lL = .3; return p; }
  poseWalk(p, m.ph, run ? .85 : .45 * Math.min(1, sp + .2), run ? .7 : .25);
  if (m.type === 'crawler') { p.aL = 1.3 - p.lL * 1.2; p.aR = 1.3 - p.lR * 1.2; p.fL = -.3; p.fR = -.3; p.hx = 1.1; p.lL += .6; p.lR += .6; p.kL -= .8; p.kR -= .8; }
  else if (run) { p.aL = 1 + Math.sin(m.ph) * .5; p.aR = 1 - Math.sin(m.ph) * .5; p.lean = -.25; }
  else { p.aL += .5; p.aR += .5; }
  if (m.state === 'sniff') { p.hy = Math.sin(T * 2.2 + m.ph) * .8; p.hx = (m.type === 'crawler' ? 1.1 : 0) - .35; p.hz = Math.sin(T * 9) * .1; }
  else { p.hz = Math.sin(T * 13 + m.ph * 3) * .12 * (R() < .1 ? 3 : 1); p.hx = (p.hx || 0) + Math.sin(T * 5 + m.ph) * .08; }
  if (m.state === 'attack' || m.atkAnim > 0) { const k = m.state === 'attack' ? clamp(m.atkT / .5, 0, 1) : .3; p.aL = p.aR = .6 + k * 2; p.fL = p.fR = -.4; p.lean = -.2 + (1 - k) * -.4; }
  if (m.state === 'slam') { const k = clamp(m.atkT, 0, 1); p.aL = p.aR = 2.8 * k; p.lean = .3 * k - .6 * (1 - k); p.kL = p.kR = -.6; }
  if (m.stun > 0) { p.lean = (p.lean || 0) + .25; p.hz = .4; }
  if (m.type === 'boss') p.sacs = m.sacs;
  m.leanX = p.lean || 0;
  return p;
}
function npcPose(t, ph) { const p = clearPose(); p.aL = .05 + Math.sin(T + ph) * .03; p.aR = .1; p.hy = Math.sin(T * .4 + ph) * .4; p.lean = Math.sin(T * 1.2 + ph) * .02; return p; }
const MARKET_NPC = [['trader', -500, -9.4, 0], ['doctor', -490, -9.4, 0], ['trader', -510, -9.4, 0], ['soldier', -484, -4, Math.PI / 2], ['soldier', -484, 4, Math.PI / 2], ['soldier', -506, 8, Math.PI], ['soldier', -494, 9, Math.PI * 1.1]];
function render() {
  resize();
  const zone = S.phase === 'menu' ? 'out' : P.zone;
  // camera
  let cx, cy, cz, cyaw, cp, roll = 0;
  if (S.phase === 'menu') { const a = T * .03; cx = 30 + Math.sin(a) * 40; cz = 45 + Math.cos(a) * 30; cy = 9 + Math.sin(T * .1) * 2; cyaw = Math.atan2(-(5 - cx), -(0 - cz)); cp = -.12; }
  else if (P.car) { const c = P.car, ca = Math.cos(c.yaw), sa = Math.sin(c.yaw), lx = -.42, lz = c.type === 'armored' ? -.6 : -.25; cx = c.x + ca * lx + sa * lz; cz = c.z - sa * lx + ca * lz; cy = c.type === 'armored' ? 2.05 : 1.55; cyaw = c.yaw + P.lookYaw; cp = P.pitch; roll = -clamp(c.spd, -10, 10) * .002; }
  else {
    cx = P.x; cz = P.z; cyaw = P.yaw; cp = P.pitch;
    const bobA = Math.min(1, Math.hypot(P.vx || 0, P.vz || 0) / 3);
    cy = P.eye + Math.abs(Math.sin(P.bob)) * .045 * bobA; roll = Math.sin(P.bob) * .006 * bobA;
    if (!P.alive) { P.deadT = (P.deadT || 0) + DT; cy = Math.max(.25, P.eye - P.deadT * 1.6); roll = Math.min(1.2, P.deadT * 1.5); }
  }
  if (P.shake > 0) { const s = P.shake * P.shake * .06; cx += rr(-s, s); cy += rr(-s, s); cz += rr(-s, s); cp += rr(-s, s) * .5; }
  M4.trs(CAMM, cx, cy, cz, cp, cyaw, roll, 1); M4.inv(VIEW, CAMM);
  M4.persp(PROJ, (IS_TOUCH ? 78 : 72) * Math.PI / 180, CW / CH, .05, 420); M4.mul(PV, PROJ, VIEW);
  computeEnv(zone, S.phase === 'menu' ? 18.6 : S.clock);
  ENV.cam[0] = cx; ENV.cam[1] = cy; ENV.cam[2] = cz;
  const cpp = Math.cos(cp), spp = Math.sin(cp), cyy = Math.cos(cyaw), syy = Math.sin(cyaw);
  const fx = -syy * cpp, fy = spp, fz = -cyy * cpp;
  ENV.flOn = 0;
  if (P.car && !P.car.dead) { const f = fwd(P.car.yaw); ENV.flP[0] = P.car.x + f[0] * 2.6; ENV.flP[1] = 1.1; ENV.flP[2] = P.car.z + f[1] * 2.6; const l = Math.hypot(f[0], .12, f[1]); ENV.flD[0] = f[0] / l; ENV.flD[1] = -.12 / l; ENV.flD[2] = f[1] / l; ENV.flOn = 2.2; }
  else if (P.flOn && S.phase !== 'menu') {
    ENV.flP[0] = cx + cyy * .25; ENV.flP[1] = cy - .15; ENV.flP[2] = cz - syy * .25;
    const k = Math.min(1, DT * 14); ENV.flD[0] = lerp(ENV.flD[0], fx, k); ENV.flD[1] = lerp(ENV.flD[1], fy, k); ENV.flD[2] = lerp(ENV.flD[2], fz, k);
    const l = Math.hypot(ENV.flD[0], ENV.flD[1], ENV.flD[2]); ENV.flD[0] /= l; ENV.flD[1] /= l; ENV.flD[2] /= l;
    ENV.flOn = P.batt < 15 ? (R() < .15 ? 0 : .7) : 1.15;
  }
  pickLights(zone, cx, cz);
  gl.viewport(0, 0, CW, CH); gl.clearColor(ENV.clear[0], ENV.clear[1], ENV.clear[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  beginMain(PV, ENV);
  const DD = Math.min(150, 2.6 / ENV.fog) ** 2;
  const vis = (x, z, r) => { const dx = x - cx, dz = z - cz, d2 = dx * dx + dz * dz; if (d2 > DD) return false; if (d2 < (r || 3) * (r || 3) * 4) return true; return (dx * fx + dz * fz) > -Math.sqrt(d2) * .35 - (r || 3); };
  if (zone === 'house') {
    draw(BATCH.house, ID);
    for (const p of PROPS) if (!S.taken[p.id]) draw(MESH[ITEMS[p.k].mesh], M4.trs(MM, p.x, p.y, p.z, 0, p.rot, 0, 1), null, PROMPT && PROMPT.id === p.id ? .35 : .06);
    for (const c of CARS) draw(VM.pickup, M4.trs(MM, c.x, 0, c.z, 0, c.yaw, 0, 1));
  } else if (zone === 'bunker') {
    draw(BATCH.bunker, ID);
    const nf = Math.min(S.inv.food, 28), nw = Math.min(S.inv.water, 16);
    for (let i = 0; i < nf; i++) draw(MESH.can, M4.trs(MM, 505.4, .33 + Math.floor(i / 14) * .55, -2.2 + (i % 14) * .3, 0, i, 0, 1));
    for (let i = 0; i < nw; i++) draw(MESH.bottle, M4.trs(MM, 505.4, 1.43 + Math.floor(i / 16) * .55, -2.2 + (i % 16) * .28, 0, 0, 0, 1));
    for (let i = 0; i < Math.min(S.inv.med, 6); i++) draw(MESH.medkit, M4.trs(MM, 505.4, 1.98, -2 + i * .4, 0, Math.PI / 2, 0, 1));
    if (S.inv.radio) draw(MESH.radio, M4.trs(MM, 500, .78, 0, 0, .2, 0, 1), null, S.radioOn ? .4 + Math.random() * .3 : (BROAD[S.day] && !S.heard[S.day] ? .25 + .25 * Math.sin(T * 5) : 0));
    for (let i = 0; i < S.inv.notes.length; i++) draw(MESH.note, M4.trs(MM, 499.6 + i * .25, .79, -.2, 0, i * .3, 0, 1));
  } else if (zone === 'market') {
    draw(BATCH.market, ID);
    MARKET_NPC.forEach((n, i) => drawRig(RIG[n[0]], n[1], 0, n[2], n[3], npcPose(n, i)));
    draw(VM.armored, M4.trs(MM, -487, .1, 6, 0, 2.6, 0, 1));
    if (!S.inv.notes.includes(3)) draw(MESH.note, M4.trs(MM, -517.5, .81, 9, 0, .3, 0, 1), null, .3 + .2 * Math.sin(T * 4));
  } else {
    draw(BATCH.town.always, ID);
    for (const ch of BATCH.town.chunks) if (vis(ch.x, ch.z, 38)) draw(ch.mesh, ID);
    for (const t of TREES) if (vis(t.x, t.z, 6)) draw(S.cut[t.id] ? MESH.stump : MESH.trees[t.v], M4.trs(MM, t.x, 0, t.z, 0, t.x * 3, 0, 1));
    for (const s of SCRAPS) { const left = S.scrap[s.id] == null ? s.left : S.scrap[s.id]; if (left > 0 && vis(s.x, s.z, 3)) draw(MESH.scrap[s.v], M4.trs(MM, s.x, 0, s.z, 0, s.z, 0, .5 + left * .15), null, PROMPT && PROMPT.id === s.id ? .15 : 0); }
    for (const L of LOOTS) if (vis(L.x, L.z, 2)) {
      if (L.kind === 'note') { if (!S.looted[L.id]) draw(MESH.note, M4.trs(MM, L.x, .02, L.z, 0, 1, 0, 1), null, .5 + .3 * Math.sin(T * 4)); continue; }
      const mesh = L.kind === 'trunk' ? null : MESH[L.kind === 'shelf' ? 'crate' : L.kind];
      if (mesh) draw(mesh, M4.trs(MM, L.x, 0, L.z, 0, L.rot != null ? L.rot : L.x, 0, 1), S.looted[L.id] ? [.45, .45, .45] : null, !S.looted[L.id] && PROMPT && PROMPT.id === L.id ? .3 : 0);
    }
    for (const f of FIRES) if (f.mesh && vis(f.x, f.z, 2)) draw(MESH.barrelFire, M4.trs(MM, f.x, 0, f.z, 0, 0, 0, 1), null, 0);
    for (const st of STRUCTS) if (vis(st.x, st.z, 3)) draw(MESH[BT[st.type].m], M4.trs(MM, st.x, 0, st.z, 0, st.rot ? Math.PI / 2 : 0, 0, 1), st.hp < st.maxhp * .5 ? [.6, .55, .5] : null, st.type === 3 ? .2 : 0);
    if (BUILD.on) { const b = BT[BUILD.type]; draw(MESH[b.m], M4.trs(MM, BUILD.x, 0, BUILD.z, 0, BUILD.rot ? Math.PI / 2 : 0, 0, 1), BUILD.ok ? [.6, 1.4, .6] : [1.6, .4, .4], .5 + .2 * Math.sin(T * 6)); }
    for (const c of CARS) if (vis(c.x, c.z, 4)) draw(c === P.car ? (c.type === 'armored' ? VM.armoredIn : VM.pickupIn) : c.type === 'armored' ? VM.armored : VM.pickup, M4.trs(MM, c.x, 0, c.z, 0, c.yaw, 0, 1), c.dead ? [.15, .13, .12] : null);
    if (HELI) { HELI.t += DT; const y = Math.min(0, -12 + HELI.t * 3); draw(VM.heli, M4.trs(MM, 10, y + 12, -165, 0, .5, 0, 1)); draw(VM.rotor, M4.trs(MM, 10, y + 12 + 4.1, -165, 0, T * 18, 0, 1)); if (Math.hypot(P.x - 10, P.z + 165) < 70 && R() < .2) AU.noise(.12, .12, 0, 300, 120, 1, 'lowpass', .2); }
    for (const m of MONS) if (vis(m.x, m.z, 3 * m.sc)) drawRig(RIG[m.type], m.x, 0, m.z, m.yaw, monPose(m), m.sc, m.hitT && T - m.hitT < .1 ? [1.5, .7, .7] : null, m.type === 'boss' ? .05 : 0);
  }
  for (const r of RP.values()) { if (r.zone !== zone || r.car >= 0) continue; if (!vis(r.x, r.z, 3)) continue; drawRig(RIG.players[r.slot % RIG.players.length], r.x, 0, r.z, r.yaw, rpPose(r), 1); }
  for (const a of ALLY) { if (!a || a.zone !== zone || a.inCar || (S.phase === 'scramble' && a.inside && zone === 'house')) continue; if (!a.alive && a.deadT > 120) continue; drawRig(a.rig, a.x, 0, a.z, a.yaw, allyPose(a), 1, a.hurtT > 0 ? [1.5, .7, .7] : null); }
  // particles
  let n = 0; const A = PARR;
  for (const p of PARTS) { if (n >= 2900) break; const k = p.l / p.m, o = n * 7; A[o] = p.x; A[o + 1] = p.y; A[o + 2] = p.z; A[o + 3] = p.c[0]; A[o + 4] = p.c[1]; A[o + 5] = p.c[2]; A[o + 6] = p.s * (.4 + .6 * k); n++; }
  if (zone === 'out') {
    const na = Math.min(ASH.length, Q().ash), dk = S.phase === 'menu' ? .8 : .25 + dayK() * .6;
    for (let i = 0; i < na && n < 2990; i++) {
      const a = ASH[i]; a[1] -= DT * a[3] * .6; a[0] += DT * .5 * Math.sin(T * .3 + i); a[2] += DT * .3;
      if (a[1] < 0) a[1] += 14;
      const x = cx + ((a[0] - cx) % 32 + 48) % 32 - 16, z = cz + ((a[2] - cz) % 32 + 48) % 32 - 16;
      const o = n * 7; A[o] = x; A[o + 1] = cy - 4 + a[1]; A[o + 2] = z; A[o + 3] = .72 * dk; A[o + 4] = .7 * dk; A[o + 5] = .68 * dk; A[o + 6] = 4.5 * a[3]; n++;
    }
  }
  drawPoints(PV, ENV, n, CH * .0069);
  // viewmodel
  if (S.phase === 'menu' || P.car || S.phase === 'intro' || S.phase === 'ending' || !P.alive) return;
  gl.clear(gl.DEPTH_BUFFER_BIT); beginMain(PV, ENV);
  const sp = Math.min(1, Math.hypot(P.vx || 0, P.vz || 0) / 3);
  let bx = Math.sin(P.bob) * .014 * sp, by = -Math.abs(Math.cos(P.bob)) * .012 * sp, bz = P.recoil * .07;
  let rxv = P.recoil * .1, rzv = 0;
  if (P.rel > 0) { const W = WEAP[P.w], k = Math.sin(clamp(1 - P.rel / W.rel, 0, 1) * Math.PI); by -= k * .18; rxv -= k * .5; }
  if (P.sprint) { by -= .05; rzv = .25; rxv -= .2; }
  const wk = BUILD.on ? 'fist' : P.w;
  if (wk === 'axe' && P.swing > 0) { const k = Math.sin((1 - P.swing) * Math.PI); rxv -= k * 1.5; bz -= k * .15; by += k * .05; }
  if (wk === 'fist' && P.swing > 0) { bz -= Math.sin((1 - P.swing) * Math.PI) * .22; }
  M4.trs(M2, bx + .02, by - .025, bz, rxv, 0, rzv, .84); M4.mul(MM, CAMM, M2);
  if (wk === 'axe') { M4.trs(M2, .24, -.28, -.42, 0, 0, 0, 1); M4.mul(MM, CAMM, M2); M4.trs(M2, bx, by, bz, rxv, 0, rzv, 1); M4.mul(MM, MM, M2); M4.trs(M2, -.24, .28, .42, 0, 0, 0, 1); M4.mul(MM, MM, M2); }
  draw(VM[wk], MM);
  if (P.flOn && (wk === 'fist' || wk === 'axe' || wk === 'pistol')) { M4.trs(M2, bx * .7, by, 0, 0, 0, 0, 1); M4.mul(MM, CAMM, M2); draw(VM.flash, MM); }
  if (P.muzzle > 0 && !WEAP[wk].melee) { const z = wk === 'pistol' ? -.6 : wk === 'shotgun' ? -1.02 : -1.04; M4.trs(M2, wk === 'pistol' ? .16 : .14, -.14, z + bz, 0, R() * 3, 0, 1 + R()); M4.mul(MM, CAMM, M2); draw(VM.muzzle, MM, null, 2); }
  if (S.jump > 0) { S.jump -= DT; const k = S.jump; M4.trs(M2, rr(-.02, .02), -.04 + rr(-.02, .02), -.36 - (1 - k) * .1, rr(-.1, .1), Math.PI + rr(-.1, .1), rr(-.1, .1), 1.1); M4.mul(MM, CAMM, M2); draw(VM.face, MM, [1.4, .8, .8], .3); }
}

/* ================= HUD ================= */
let hudT = 0;
function updateSubs(dt) {
  if (!subCur && SUBQ.length) { subCur = SUBQ.shift(); subT = subCur.d; const el = $('sub'); el.className = 'on ' + (subCur.cls || ''); el.innerHTML = (subCur.who ? `<b>${subCur.who}</b>` : '') + `<span>${subCur.txt}</span>`; }
  if (subCur) { subT -= dt; if (subT <= 0) { subCur = null; $('sub').className = ''; } }
}
function hud(dt) {
  hudT -= dt; const B = $('blood');
  B.style.opacity = S.phase === 'dead' ? 1 : clamp(Math.max(P.hurtT, 0) * .8 + (P.hp < 30 ? .35 + .15 * Math.sin(T * 4) : 0), 0, 1);
  if (P.maskOn) $('vig').classList.add('mask'); else $('vig').classList.remove('mask');
  if (hudT > 0) return; hudT = .1;
  const pr = $('prompt');
  if (PROMPT && !S.ui && canAct()) {
    pr.hidden = false; const l = PROMPT.label(); $('ptxt').textContent = (IS_TOUCH ? '' : '[E] ') + l;
    const h = PROMPT.hold || 0; $('pbar').style.display = h > 0 ? '' : 'none'; if (h > 0) $('pbar').firstChild.style.width = clamp(P.holdT / h, 0, 1) * 100 + '%';
  } else pr.hidden = true;
  if (S.phase === 'menu' || S.phase === 'ending') return;
  $('dayl').textContent = S.phase === 'scramble' || S.phase === 'intro' ? 'SON DAKİKA' : `GÜN ${S.day} · ${fmtClock(S.clock)}`;
  const lm = P.zone === 'out' ? LANDMARKS.find(l => dist2(P.x, P.z, l.x, l.z) < l.r * l.r && (l.id !== 'metro' || S.flags.market)) : null;
  $('loc').textContent = P.zone === 'bunker' ? 'Sığınak' : P.zone === 'market' ? 'Laboratuvar Pazarı' : P.zone === 'house' ? 'Ev' : lm ? lm.name : (S.phase === 'menu' ? '' : 'Harabe şehir');
  $('hpB').style.width = clamp(P.hp, 0, 100) + '%'; $('stB').style.width = P.st + '%';
  const st = [];
  if (S.inv.mask) st.push(`<i class="${P.maskOn ? 'on' : ''}">Maske ${P.maskOn ? (P.filterT > 0 ? Math.ceil(P.filterT) + 's' : 'filtresiz') : 'kapalı'} · ${S.inv.filters} filtre</i>`);
  if (S.inv.flash) st.push(`<i class="${P.flOn ? 'on' : ''}">Fener %${Math.ceil(P.batt)}${S.inv.batt ? ' +' + S.inv.batt : ''}</i>`);
  if (P.zone === 'out') st.push(`<i class="${P.rad > 50 ? 'bad' : P.radLvl > .3 ? 'warn' : ''}">Radyasyon ${Math.round(P.rad)}${P.radLvl > .3 ? ' ▲' : ''}</i>`);
  $('stat').innerHTML = st.join('');
  const W = WEAP[P.w];
  $('wname').textContent = BUILD.on ? 'İNŞA MODU' : W.name;
  $('ammo').textContent = BUILD.on ? '' : W.melee ? '' : `${S.inv.mag[P.w]} / ${S.inv.ammo[W.ammo]}`;
  $('res').textContent = `Yiyecek ${S.inv.food} · Su ${S.inv.water} · İlaç ${S.inv.med} · Odun ${S.inv.wood} · Metal ${S.inv.metal} · ${S.inv.cash}₺`;
  $('obj').textContent = objective();
  $('team').innerHTML = [...RP.values()].map(r => `<div class="${r.alive ? '' : 'dead'}"><span style="color:var(--haz)">${escH(r.name)}${r.talk ? ' ◉' : ''}</span><i><b style="width:${clamp(r.hp, 0, 100)}%"></b></i>${r.zone !== P.zone ? `<em>${r.zone === 'bunker' ? 'sığınakta' : r.zone === 'market' ? 'pazarda' : r.zone === 'house' ? 'evde' : 'dışarıda'}</em>` : ''}</div>`).join('') + ALLY.filter(Boolean).map(a => `<div class="${a.alive ? '' : 'dead'}"><span>${a.name}</span>${S.phase === 'scramble' ? `<em>${a.inside ? 'sığınakta' : a.alive ? 'evde' : ''}</em>` : a.alive ? `<i><b style="width:${a.hp / a.maxhp * 100}%"></b></i>${a.mode === 'hold' ? '<em>bekliyor</em>' : ''}` : '<em>öldü</em>'}</div>`).join('');
  const nl = clamp(Math.max(P.noise, MIC.lvl * 140) / 40, 0, 1);
  $('noiseM').firstChild.style.width = nl * 100 + '%'; $('noiseM').className = nl > .6 ? 'hi' : nl > .25 ? 'mid' : '';
  $('noiseL').textContent = nl > .6 ? 'ÇOK GÜRÜLTÜLÜ' : nl > .25 ? 'DUYULUYOR' : nl > .03 ? 'SESSİZ' : 'SESSİZ';
  $('micL').textContent = VC.enabled ? (MIC.talk ? '● KONUŞUYORSUN' : 'MİKROFON AÇIK') : '';
  $('build').hidden = !BUILD.on;
  if (BUILD.on) { const b = BT[BUILD.type]; $('build').innerHTML = `<b>${b.n}</b> · ${costTxt(b.cost)} <span class="${afford(b.cost) ? '' : 'bad'}">(Odun ${S.inv.wood} · Metal ${S.inv.metal})</span><br><small>${IS_TOUCH ? 'ATEŞ: yerleştir · SİLAH: parça · R: döndür' : 'Tık: yerleştir · Z/X: parça · R: döndür · B: çık'}</small>`; }
  $('cross').className = PROMPT ? 'use' : '';
}

/* ================= INPUT ================= */
const locked = () => document.pointerLockElement === cvs;
function gameActive() { return S && S.phase !== 'menu' && S.phase !== 'ending' && !S.ui; }
addEventListener('keydown', e => {
  if (!S) return; AU.init();
  const c = e.code;
  if (c === 'Escape') { if (S.ui === 'map') toggleMap(); else if (S.ui) { if (!$('panel').querySelector('.end')) closePanel(); } else pauseMenu(); return; }
  if (c === 'KeyM') { toggleMap(); return; }
  if (!gameActive()) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(c)) e.preventDefault();
  INP.k[c] = true;
  if (S.phase === 'intro' && (c === 'Space' || c === 'Enter')) { skipIntro(); return; }
  if (e.repeat) return;
  switch (c) {
    case 'KeyE': if (P.car) { exitCar(); P.holdId = 'carint'; P.holdDone = true; } INP.use = true; break;
    case 'KeyF': toggleFlash(); break;
    case 'KeyR': if (BUILD.on) BUILD.rot ^= 1; else reload(); break;
    case 'Digit1': selectWeapon('melee'); break; case 'Digit2': selectWeapon('pistol'); break; case 'Digit3': selectWeapon('shotgun'); break; case 'Digit4': selectWeapon('rifle'); break;
    case 'KeyH': useMed(); break; case 'KeyG': toggleMask(); break; case 'KeyB': toggleBuild(); break;
    case 'KeyQ': teamCmd(); break; case 'KeyV': shout(); break;
    case 'KeyT': toggleMic(); break;
    case 'KeyC': INP.crouch = !INP.crouch; break; case 'ControlLeft': INP.crouch = true; break;
    case 'KeyZ': if (BUILD.on) BUILD.type = (BUILD.type + 3) % 4; break; case 'KeyX': if (BUILD.on) BUILD.type = (BUILD.type + 1) % 4; break;
  }
});
addEventListener('keyup', e => { INP.k[e.code] = false; if (e.code === 'KeyE') INP.use = false; if (e.code === 'ControlLeft') INP.crouch = false; });
addEventListener('blur', () => { INP.k = {}; INP.fire = false; INP.use = false; });
function wantLock() { if (IS_TOUCH || locked()) return; try { const p = cvs.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch (e) { } }
addEventListener('mousedown', e => {
  if (e.target !== cvs || IS_TOUCH) return; AU.init();
  if (!gameActive()) return;
  if (S.phase === 'intro') { skipIntro(); return; }
  if (e.button === 2) { INP.lookDrag = true; return; }
  if (!locked()) { wantLock(); if (!INP.lockTried) { INP.lockTried = 1; return; } }
  if (e.button === 0) { INP.fire = true; INP.firePressed = true; }
});
addEventListener('mouseup', e => { if (e.button === 0) INP.fire = false; if (e.button === 2) INP.lookDrag = false; });
addEventListener('contextmenu', e => { if (e.target === cvs) e.preventDefault(); });
addEventListener('mousemove', e => { if (IS_TOUCH) return; if (locked() || INP.lookDrag) { INP.mx += e.movementX || 0; INP.my += e.movementY || 0; } });
addEventListener('wheel', e => { if (gameActive() && !P.car) { if (BUILD.on) BUILD.type = (BUILD.type + (e.deltaY > 0 ? 1 : 3)) % 4; else cycleWeapon(e.deltaY > 0 ? 1 : -1); } }, { passive: true });
// touch
const TCH = { joy: null, look: null, jx0: 0, jy0: 0, lx: 0, ly: 0 };
function touchSetup() {
  const tz = $('touch');
  tz.addEventListener('touchstart', e => {
    AU.init();
    for (const t of e.changedTouches) {
      const btn = t.target.closest('[data-k]');
      if (btn) { e.preventDefault(); tbtn(btn.dataset.k, true, btn); btn.classList.add('dn'); btn._id = t.identifier; continue; }
      if (S.phase === 'intro') { skipIntro(); continue; }
      if (t.clientX < innerWidth * .42 && TCH.joy == null) { TCH.joy = t.identifier; TCH.jx0 = t.clientX; TCH.jy0 = t.clientY; const s = $('stick'); s.style.left = t.clientX + 'px'; s.style.top = t.clientY + 'px'; s.classList.add('on'); }
      else if (TCH.look == null) { TCH.look = t.identifier; TCH.lx = t.clientX; TCH.ly = t.clientY; }
    }
  }, { passive: false });
  tz.addEventListener('touchmove', e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === TCH.joy) { const dx = t.clientX - TCH.jx0, dy = t.clientY - TCH.jy0, l = Math.hypot(dx, dy), m = 55; const k = l > m ? m / l : 1; INP.jx = dx * k / m; INP.jy = -dy * k / m; $('knob').style.transform = `translate(${dx * k}px,${dy * k}px)`; INP.sprint = l > m * 1.6 || INP.tSprint; }
      else if (t.identifier === TCH.look) { INP.mx += (t.clientX - TCH.lx) * 1.7; INP.my += (t.clientY - TCH.ly) * 1.7; TCH.lx = t.clientX; TCH.ly = t.clientY; }
    }
  }, { passive: false });
  const end = e => {
    for (const t of e.changedTouches) {
      if (t.identifier === TCH.joy) { TCH.joy = null; INP.jx = INP.jy = 0; $('knob').style.transform = ''; $('stick').classList.remove('on'); INP.sprint = INP.tSprint; }
      if (t.identifier === TCH.look) TCH.look = null;
      for (const b of tz.querySelectorAll('.dn')) if (b._id === t.identifier) { b.classList.remove('dn'); tbtn(b.dataset.k, false, b); }
    }
  };
  tz.addEventListener('touchend', end); tz.addEventListener('touchcancel', end);
}
function tbtn(k, down, el) {
  if (!S) return;
  if (k === 'fire') { INP.fire = down; if (down) INP.firePressed = true; return; }
  if (k === 'use') { if (down && P.car) { exitCar(); P.holdId = 'carint'; P.holdDone = true; } INP.use = down; return; }
  if (!down) return;
  if (k === 'pause') { pauseMenu(); return; } if (k === 'mic') { toggleMic(); return; } if (k === 'map') { toggleMap(); return; }
  if (!gameActive()) return;
  ({
    sprint: () => { INP.tSprint = !INP.tSprint; INP.sprint = INP.tSprint; el.classList.toggle('act', INP.tSprint); },
    crouch: () => { INP.crouch = !INP.crouch; el.classList.toggle('act', INP.crouch); },
    flash: toggleFlash, reload: () => BUILD.on ? BUILD.rot ^= 1 : reload(), weap: () => BUILD.on ? BUILD.type = (BUILD.type + 1) % 4 : cycleWeapon(1),
    build: toggleBuild, shout, mic: () => toggleMic(), heal: useMed, mask: toggleMask, team: teamCmd
  })[k]?.();
}

/* ================= MENU ================= */
function refreshMenu() {
  $('qv').textContent = QUALS[SET.q].name; $('tv').textContent = SET.team + ' kişi'; $('vv').textContent = SET.voice ? 'Açık' : 'Kapalı'; $('mv').textContent = VC.enabled ? 'Açık' : 'Kapalı'; $('sv').textContent = SET.sens.toFixed(1);
  let has = false; try { has = !!localStorage.getItem('sn_save'); } catch (e) { }
  $('mcont').hidden = !has && !CKPT;
  const n = Object.keys(FOUND).length; $('ends').textContent = n ? `Bulunan sonlar: ${n}/${Object.keys(ENDINGS).length} · ${Object.keys(FOUND).map(k => ENDINGS[k].t).join(' · ')}` : '10 farklı son seni bekliyor.';
}
function toMenu() {
  S.phase = 'menu'; S.ui = null; stopEngine(); RP.clear(); if (P.car) P.car = null; AU.hush(); if (staticLoop) { staticLoop.stop(); staticLoop = null; }
  MONS = []; BUILD.on = false; P.zone = 'out'; P.car = null;
  $('hud').hidden = true; $('touch').hidden = true; $('menu').hidden = false; $('count').hidden = true; setLetterbox(false); refreshMenu();
  try { document.exitPointerLock(); } catch (e) { }
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-m]'); if (!b) return; AU.init(); AU.ui();
  const m = b.dataset.m;
  if (m === 'new') startNewGame();
  else if (m === 'cont') ACT.load();
  else if (m === 'q') { SET.q = (SET.q + 1) % 4; }
  else if (m === 't') { SET.team = SET.team >= 6 ? 2 : SET.team + 1; }
  else if (m === 'v') { SET.voice = !SET.voice; }
  else if (m === 'mic') { toggleMic(); return; }
  else if (m === 'mp') { mpPanel(); return; }
  else if (m === 's') { SET.sens = SET.sens >= 2 ? .5 : Math.round((SET.sens + .25) * 100) / 100; }
  else if (m === 'help') { $('mhelp').hidden = !$('mhelp').hidden; }
  saveSet(); refreshMenu();
});

/* ================= LOOP ================= */
let last = 0;
function update(dt) {
  updateSubs(dt);
  if (S.phase === 'menu') { T += dt; return; }
  if (S.ui) return;
  T += dt;
  look();
  if (S.phase === 'intro') updateIntro(dt);
  else if (S.phase === 'scramble') updateScramble(dt);
  else if (S.phase === 'blast') updateBlast(dt);
  else if (S.phase === 'siege') updateSiege(dt);
  else if (S.phase === 'dead') { S.deadT2 = (S.deadT2 || 0) + dt; if (S.deadT2 > 2) { S.deadT2 = 0; ending('olum'); } }
  if (P.alive && (S.phase === 'scramble' || S.phase === 'day' || S.phase === 'siege' || S.phase === 'blast')) { updatePlayer(dt); updateWeapon(dt); updateInteract(dt); updateBuild(); }
  interpRP(dt);
  updateAllies(dt); updateMonsters(dt); director(dt); bossCheck(); updateSurvival(dt); updateMic(dt); updateParts(dt);
  netHost(dt); netClient(dt);
  P.noise = Math.max(0, P.noise - dt * 14); P.shake = Math.max(0, P.shake - dt * 2.2);
}
function loop(t) {
  requestAnimationFrame(loop);
  const now = t / 1000; DT = Math.min(.05, Math.max(.001, now - last || .016)); last = now;
  try { update(DT); render(); hud(DT); drawTags(); } catch (e) { console.error(e); if (!loop.err) { loop.err = 1; toast('Hata: ' + e.message, 8); } }
}
function boot() {
  try { glInit($('cv')); } catch (e) { $('loading').innerHTML = '<p>Bu cihaz WebGL desteklemiyor. Oyun çalışamıyor.</p>'; return; }
  setTimeout(() => {
    buildAll();
    for (const t of TREES) t.col = colAdd(t.x - .3, t.z - .3, t.x + .3, t.z + .3, 5);
    S = newState(); S.phase = 'menu'; resetPlayer(); P.zone = 'out';
    initAsh(); touchSetup(); if (IS_TOUCH) document.body.classList.add('touch');
    $('loading').hidden = true; $('menu').hidden = false; $('fade').style.opacity = 0; refreshMenu();
    requestAnimationFrame(loop);
  }, 50);
}
// grain overlay
(function grain() {
  const c = $('grain'); if (!c) return; const g = c.getContext('2d'), id = g.createImageData(c.width, c.height);
  setInterval(() => { if (SET.q === 0) return; for (let i = 0; i < id.data.length; i += 4) { const v = Math.random() * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; } g.putImageData(id, 0, 0); }, 80);
})();
boot();
