/* ================= CHARACTER RIGS ================= */
const RIG = {};
function rigHuman(skin, shirt, pants, hair, opts) {
  opts = opts || {};
  const r = { hipsY: .95, headY: .64, sh: .27, shY: .56, ua: .32, ul: .46, lw: .11 };
  r.torso = mkf(g => {
    box(g, null, 0, .3, 0, .42, .62, .24, shirt); box(g, null, 0, .58, 0, .46, .1, .26, shade(shirt, .9));
    box(g, null, 0, .02, 0, .4, .1, .23, pants);
    if (opts.vest) { box(g, null, 0, .33, 0, .45, .45, .28, opts.vest); for (let i = 0; i < 3; i++) box(g, null, -.12 + i * .12, .25, -.15, .09, .12, .05, shade(opts.vest, .7)); }
    if (opts.pack) { box(g, null, 0, .35, .19, .34, .42, .16, opts.pack); box(g, null, 0, .58, .2, .3, .06, .14, shade(opts.pack, .8)); }
  });
  r.head = mkf(g => {
    cyl(g, null, 0, 0, 0, .055, .055, .08, 6, skin);
    sph(g, null, 0, .15, 0, .105, .125, .115, 9, 7, skin);
    sph(g, null, 0, .2, .015, .112, .09, .12, 9, 5, hair);
    box(g, null, -.04, .16, -.1, .025, .012, .01, C('#1a1412')); box(g, null, .04, .16, -.1, .025, .012, .01, C('#1a1412'));
    box(g, null, 0, .13, -.115, .02, .04, .02, shade(skin, .92));
    if (opts.helmet) sph(g, null, 0, .2, 0, .13, .1, .135, 9, 5, opts.helmet);
    if (opts.mask) { sph(g, null, 0, .1, -.07, .08, .07, .06, 7, 5, C('#262a26')); M4.trs(TM, 0, .06, -.12, 1.2, 0, 0, 1); cyl(g, TM, 0, 0, 0, .035, .035, .05, 7, C('#4a5240')); }
  });
  r.uarm = mkf(g => box(g, null, 0, -.16, 0, .11, .34, .11, shirt));
  r.larm = mkf(g => { box(g, null, 0, -.14, 0, .095, .28, .095, shade(shirt, .93)); box(g, null, 0, -.31, -.01, .08, .1, .06, skin); });
  r.uleg = mkf(g => box(g, null, 0, -.23, 0, .15, .47, .16, pants));
  r.lleg = mkf(g => { box(g, null, 0, -.22, 0, .13, .46, .14, shade(pants, .92)); box(g, null, 0, -.47, -.05, .13, .08, .25, C('#1d1a17')); });
  return r;
}
function rigMonster(kind) {
  const skin = kind === 'crawler' ? C('#8f8576') : kind === 'screamer' ? C('#a39478') : kind === 'boss' ? C('#7d7266') : C('#9c8f84');
  const rot = C('#5a1a14'), dark = C('#2b1d18');
  const r = kind === 'crawler' ? { hipsY: .55, headY: .62, sh: .2, shY: .55, ua: .36, ul: .3, lean: -1.3 }
    : kind === 'screamer' ? { hipsY: 1.02, headY: .66, sh: .3, shY: .56, ua: .4, ul: .5, lean: -.35 }
      : { hipsY: 1.3, headY: .86, sh: .25, shY: .78, ua: .6, ul: .64, lean: -.68 };
  const tl = r.headY;
  r.torso = mkf(g => {
    const w = kind === 'screamer' ? .5 : .34;
    box(g, null, 0, tl * .5, 0, w, tl * .95, .22, skin);
    for (let i = 0; i < 5; i++) { box(g, null, 0, tl * (.45 + i * .09), -.11, w * .9, .03, .02, shade(skin, .55)); }
    for (let i = 0; i < 7; i++) sph(g, null, rr(-w / 2, w / 2), tl * rr(.1, .9), rr(-.12, .12), rr(.03, .08), rr(.03, .08), .03, 5, 4, R() < .5 ? rot : dark);
    for (let i = 0; i < 5; i++) box(g, null, 0, tl * (.15 + i * .17), .115, .05, .07, .05, shade(skin, .7));
    if (kind === 'screamer') for (let i = 0; i < 6; i++) sph(g, null, rr(-.2, .2), tl * rr(.3, .9), rr(-.13, .13), .06, .06, .06, 6, 4, C('#d8c35a'), .5);
    box(g, null, 0, 0, 0, w * .9, .12, .2, shade(skin, .7));
  });
  r.head = mkf(g => {
    const hs = kind === 'screamer' ? 1.5 : 1;
    cyl(g, null, 0, 0, 0, .05, .045, .1, 6, skin);
    sph(g, null, 0, .16 * hs, 0, .11 * hs, .17 * hs, .13 * hs, 9, 7, skin);
    // empty eye sockets (stitched dark), no eyes
    box(g, null, -.045 * hs, .2 * hs, -.115 * hs, .05, .02, .02, C('#140c0a')); box(g, null, .045 * hs, .2 * hs, -.115 * hs, .05, .02, .02, C('#140c0a'));
    // gaping mouth
    box(g, null, 0, .07 * hs, -.1 * hs, .14 * hs, .12 * hs, .06, C('#7a0a06'), 1.4);
    for (let i = 0; i < 6; i++) { box(g, null, -.06 * hs + i * .024 * hs, .12 * hs, -.13 * hs, .012, .04, .012, C('#d8d0b0')); box(g, null, -.06 * hs + i * .024 * hs, .02 * hs, -.13 * hs, .012, .04, .012, C('#d8d0b0')); }
    for (let i = 0; i < 5; i++) box(g, null, rr(-.08, .08), rr(.1, .3), rr(-.05, .1), .01, rr(.05, .12), .01, rot);
  });
  r.uarm = mkf(g => { box(g, null, 0, -r.ua / 2, 0, .08, r.ua, .08, skin); sph(g, null, 0, -r.ua * .4, 0, .06, .08, .06, 5, 4, rot); });
  r.larm = mkf(g => { box(g, null, 0, -r.ua * .5, 0, .065, r.ua, .065, shade(skin, .92)); for (let i = 0; i < 4; i++) { M4.trs(TM, -.03 + i * .02, -r.ua - .02, 0, -.3, 0, 0, 1); box(g, TM, 0, -.07, 0, .012, .16, .012, C('#2a221c')); } });
  r.uleg = mkf(g => box(g, null, 0, -r.ul / 2, 0, .11, r.ul, .12, shade(skin, .9)));
  r.lleg = mkf(g => { box(g, null, 0, -r.ul / 2, 0, .09, r.ul, .1, shade(skin, .85)); box(g, null, 0, -r.ul, -.06, .1, .05, .22, shade(skin, .7)); });
  if (kind === 'boss') {
    r.sacs = [[0, .55, -.14], [-.13, .42, .14], [.13, .42, .14]];
    r.sac = mkf(g => sph(g, null, 0, 0, 0, .09, .1, .07, 8, 6, C('#7aff4a'), 2.2));
  }
  return r;
}
function buildRigs() {
  const F = [
    ['Kerem', C('#c99a78'), C('#3a4a6a'), C('#2e2e33'), C('#2a1a10'), { pack: C('#5a4a2a') }],
    ['Selin', C('#e0b598'), C('#7a2a3a'), C('#252528'), C('#5a2a14'), {}],
    ['Burak', C('#b88866'), C('#4a5a3a'), C('#3a3328'), C('#111'), { pack: C('#3a3a3a') }],
    ['Deniz', C('#d8a888'), C('#2a5a6a'), C('#2a2a2a'), C('#8a6a3a'), {}],
    ['Mert', C('#a87858'), C('#5a5a5a'), C('#2a2522'), C('#1a1410'), { pack: C('#6a3a2a') }],
  ];
  RIG.friends = F.map(f => Object.assign(rigHuman(f[1], f[2], f[3], f[4], f[5]), { name: f[0] }));
  RIG.players = [
    rigHuman(C('#d0a080'), C('#c8a02a'), C('#2a2a30'), C('#1a1410'), { pack: C('#3a3a2a') }),
    rigHuman(C('#b98a68'), C('#2a7a8a'), C('#33302a'), C('#2a1a10'), { pack: C('#5a2a2a') }),
    rigHuman(C('#e2b496'), C('#8a3a7a'), C('#2a2a2a'), C('#6a3a1a'), {}),
    rigHuman(C('#a8785a'), C('#d8d0c0'), C('#3a3a40'), C('#111'), { pack: C('#2a4a2a') }),
    rigHuman(C('#c89878'), C('#c85a2a'), C('#2a2522'), C('#3a2a1a'), {}),
    rigHuman(C('#d8a888'), C('#3a3a8a'), C('#2a2a2a'), C('#8a7a3a'), { pack: C('#4a3a2a') })];
  RIG.soldier = rigHuman(C('#c09070'), C('#4a5238'), C('#3e4430'), C('#222'), { vest: C('#2e3326'), helmet: C('#3a4030'), mask: 1 });
  RIG.trader = rigHuman(C('#b08060'), C('#6a5a48'), C('#2f2a25'), C('#4a4a4a'), { vest: C('#5a3a22') });
  RIG.doctor = rigHuman(C('#e0b090'), C('#d8d8d0'), C('#3a3a40'), C('#222'), {});
  RIG.stalker = rigMonster('stalker'); RIG.crawler = rigMonster('crawler'); RIG.screamer = rigMonster('screamer'); RIG.boss = rigMonster('boss');
}
const _m = [M4.n(), M4.n(), M4.n(), M4.n(), M4.n(), M4.n()], _w = M4.n();
// pose: {lean, twist, hx,hy,hz, aL,aLz,fL,aR,aRz,fR, lL,kL,lR,kR, rx}
function drawRig(r, x, y, z, yaw, p, s, tint, ea) {
  s = s || 1;
  const root = M4.trs(_m[0], x, y, z, p.rx || 0, yaw, p.rz || 0, s);
  const hips = M4.mul(_m[1], root, M4.trs(_w, 0, r.hipsY, 0, 0, 0, 0, 1));
  const torso = M4.mul(_m[2], hips, M4.trs(_w, 0, 0, 0, (r.lean || 0) + (p.lean || 0), p.twist || 0, 0, 1));
  draw(r.torso, torso, tint, ea);
  draw(r.head, M4.mul(_m[3], torso, M4.trs(_w, 0, r.headY, 0, p.hx || 0, p.hy || 0, p.hz || 0, 1)), tint, ea);
  if (r.sacs && p.sacs) for (let i = 0; i < 3; i++) if (p.sacs[i] > 0) { const q = r.sacs[i]; draw(r.sac, M4.mul(_m[3], torso, M4.trs(_w, q[0], q[1], q[2], 0, 0, 0, 1 + Math.sin(T * 6 + i) * .12)), null, .5 + Math.sin(T * 5 + i) * .4); }
  for (const sd of [-1, 1]) {
    const a = sd < 0 ? p.aL : p.aR, az = sd < 0 ? p.aLz : p.aRz, f = sd < 0 ? p.fL : p.fR;
    const ua = M4.mul(_m[4], torso, M4.trs(_w, sd * r.sh, r.shY, 0, a || 0, 0, sd * ((az || 0) + .08), 1));
    draw(r.uarm, ua, tint, ea);
    draw(r.larm, M4.mul(_m[5], ua, M4.trs(_w, 0, -r.ua, 0, f || 0, 0, 0, 1)), tint, ea);
    const l = sd < 0 ? p.lL : p.lR, k = sd < 0 ? p.kL : p.kR;
    const ul = M4.mul(_m[4], hips, M4.trs(_w, sd * .1, 0, 0, l || 0, 0, sd * .03, 1));
    draw(r.uleg, ul, tint, ea);
    draw(r.lleg, M4.mul(_m[5], ul, M4.trs(_w, 0, -r.ul, 0, k || 0, 0, 0, 1)), tint, ea);
  }
}
// world position of a point in torso space
function rigPoint(r, x, z, yaw, s, lx, ly, lz, extraLean) {
  const a = (r.lean || 0) + (extraLean || 0), ca = Math.cos(a), sa = Math.sin(a);
  const y2 = ly * ca - lz * sa, z2 = ly * sa + lz * ca;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  return [x + (cy * lx + sy * z2) * s, (r.hipsY + y2) * s, z + (-sy * lx + cy * z2) * s];
}
const POSE = {};
function poseWalk(o, ph, amp, armAmp) {
  const s = Math.sin(ph), c = Math.cos(ph);
  o.lL = s * amp; o.lR = -s * amp; o.kL = -Math.max(0, -c) * amp * 1.3 - .05; o.kR = -Math.max(0, c) * amp * 1.3 - .05;
  o.aL = -s * armAmp; o.aR = s * armAmp; o.fL = .25 + Math.max(0, s) * .3; o.fR = .25 + Math.max(0, -s) * .3;
  return o;
}

/* ================= VIEWMODELS ================= */
const VM = {};
function buildVM() {
  const sleeve = C('#2e3338'), skin = C('#c49a7a'), glove = C('#3a3530');
  const arm = (g, hx, hy, hz, ex, ey, ez) => { // forearm from elbow to hand
    const dx = hx - ex, dy = hy - ey, dz = hz - ez, L = Math.hypot(dx, dy, dz);
    const yaw = Math.atan2(-dx, -dz), pit = Math.asin(dy / L);
    M4.trs(TM, (hx + ex) / 2, (hy + ey) / 2, (hz + ez) / 2, pit, yaw, 0, 1);
    box(g, TM, 0, 0, 0, .07, .07, L, sleeve);
    box(g, null, hx, hy, hz, .055, .065, .085, skin); box(g, null, hx, hy - .02, hz - .045, .05, .025, .02, shade(skin, .85));
  };
  VM.fist = mkf(g => { arm(g, .21, -.29, -.42, .3, -.5, -.08); arm(g, -.21, -.29, -.42, -.3, -.5, -.08); });
  VM.axe = mkf(g => {
    arm(g, .24, -.28, -.42, .34, -.45, -.05);
    M4.trs(TM, .24, -.28, -.42, .35, 0, .15, 1); cyl(g, TM, 0, -.08, 0, .016, .016, .62, 6, C('#7a5432'));
    box(g, TM, .05, .46, 0, .14, .1, .022, C('#8d9091')); box(g, TM, .13, .46, 0, .03, .14, .02, C('#b9bcbd'));
  });
  VM.pistol = mkf(g => {
    arm(g, .17, -.21, -.38, .3, -.42, -.05); arm(g, .12, -.22, -.39, -.15, -.45, -.08);
    box(g, null, .16, -.14, -.48, .035, .05, .2, C('#1d1d1f')); box(g, null, .16, -.115, -.48, .028, .02, .19, C('#2a2a2c'));
    M4.trs(TM, .16, -.19, -.4, .25, 0, 0, 1); box(g, TM, 0, 0, 0, .03, .1, .045, C('#2a2523'));
    box(g, null, .16, -.105, -.57, .006, .012, .006, C('#ff4a3a'), 1);
  });
  VM.shotgun = mkf(g => {
    box(g, null, .14, -.15, -.6, .045, .05, .8, C('#1f1f20')); box(g, null, .14, -.185, -.55, .04, .03, .6, C('#2a2a2a'));
    box(g, null, .14, -.19, -.66, .06, .06, .2, C('#5a3a20'));
    box(g, null, .14, -.18, -.18, .05, .08, .28, C('#6b4423')); M4.trs(TM, .14, -.22, -.08, -.3, 0, 0, 1); box(g, TM, 0, 0, 0, .05, .1, .2, C('#6b4423'));
    arm(g, .15, -.21, -.24, .3, -.44, .05); arm(g, .12, -.22, -.66, -.12, -.46, -.25);
  });
  VM.rifle = mkf(g => {
    box(g, null, .13, -.14, -.5, .05, .07, .5, C('#262826')); box(g, null, .13, -.135, -.86, .018, .018, .3, C('#151515'));
    box(g, null, .13, -.09, -.45, .03, .03, .2, C('#151515'));
    M4.trs(TM, .13, -.24, -.48, .25, 0, 0, 1); box(g, TM, 0, 0, 0, .035, .16, .07, C('#3a2a1a'));
    box(g, null, .13, -.17, -.66, .065, .06, .22, C('#4a3a26'));
    box(g, null, .13, -.17, -.15, .045, .08, .25, C('#4a3a26'));
    arm(g, .14, -.2, -.33, .3, -.44, .02); arm(g, .12, -.21, -.66, -.12, -.46, -.25);
  });
  VM.flash = mkf(g => { arm(g, -.2, -.26, -.45, -.33, -.45, -.08); M4.trs(TM, -.2, -.22, -.47, -Math.PI / 2, 0, 0, 1); cyl(g, TM, 0, 0, 0, .022, .022, .16, 8, C('#222')); cyl(g, TM, 0, .16, 0, .022, .034, .04, 8, C('#333')); cyl(g, TM, 0, .2, 0, .03, .03, .004, 8, C('#fff8dd'), 3); });
  VM.muzzle = mkf(g => sph(g, null, 0, 0, 0, .05, .05, .12, 6, 4, C('#ffd27a'), 6));
  VM.face = mkf(g => {
    const sk = C('#c2beb0');
    sph(g, null, 0, 0, 0, .16, .22, .14, 12, 9, sk);
    for (let i = 0; i < 14; i++) box(g, null, rr(-.12, .12), rr(-.15, .18), rr(-.12, -.05), .006, rr(.04, .1), .006, C('#6a2a2a'));
    box(g, null, -.06, .07, -.135, .06, .02, .02, C('#120a08')); box(g, null, .06, .07, -.135, .06, .02, .02, C('#120a08'));
    box(g, null, 0, -.08, -.12, .18, .16, .04, C('#8a0806'), 2.5);
    for (let i = 0; i < 9; i++) { box(g, null, -.08 + i * .02, -.01, -.145, .01, .05, .01, C('#e0d8b8')); box(g, null, -.08 + i * .02, -.15, -.145, .01, .05, .01, C('#e0d8b8')); }
    for (const s of [-1, 1]) { M4.trs(TM, s * .14, -.1, -.1, 0, 0, s * .4, 1); box(g, TM, 0, 0, 0, .04, .2, .04, sk); }
  });
  // vehicles
  VM.pickup = mkf(g => {
    const b = C('#8a3a2a');
    box(g, null, 0, .75, 0, 1.9, .6, 4.6, b); box(g, null, 0, 1.35, .3, 1.8, .7, 1.6, b);
    box(g, null, 0, 1.4, -.5, 1.7, .55, .04, C('#16191c')); box(g, null, 0, 1.4, 1.1, 1.7, .5, .04, C('#16191c'));
    for (const s of [-1, 1]) box(g, null, s * .9, 1.4, .3, .04, .5, 1.4, C('#16191c'));
    box(g, null, 0, .9, 1.9, 1.9, .3, 1.4, shade(b, .8));
    for (const s of [-1, 1]) box(g, null, s * .7, .82, -2.31, .35, .15, .02, C('#fff6d0'), 3);
    box(g, null, 0, .55, -2.32, 1.95, .2, .1, C('#999'));
    box(g, null, -.4, 1.05, -.35, .6, .15, .4, C('#222'));
    M4.trs(TM, -.4, 1.2, -.2, -.9, 0, 0, 1); cyl(g, TM, 0, 0, 0, .17, .17, .03, 12, C('#111'));
    for (const [dx, dz] of [[-.95, -1.4], [.95, -1.4], [-.95, 1.4], [.95, 1.4]]) { M4.trs(TM, dx, .4, dz, 0, 0, Math.PI / 2, 1); cyl(g, TM, 0, -.14, 0, .4, .4, .28, 10, C('#151515')); }
  });
  VM.armored = mkf(g => {
    const b = C('#3e4a32');
    box(g, null, 0, 1, 0, 2.3, 1.1, 5.2, b); box(g, null, 0, 1.9, .4, 2.1, .9, 2.8, b);
    for (let i = 0; i < 6; i++) box(g, null, 0, .9, -2.2 + i * .9, 2.36, .2, .7, shade(b, .8));
    box(g, null, 0, 1.95, -1, 1.6, .18, .04, C('#0a0a0a')); for (const s of [-1, 1]) box(g, null, s * 1.06, 1.95, .2, .04, .16, 1.2, C('#0a0a0a'));
    for (const s of [-1, 1]) box(g, null, s * .8, 1, -2.62, .3, .15, .02, C('#fff6d0'), 3);
    box(g, null, 0, .55, -2.7, 2.3, .4, .3, C('#2a2a2a'));
    box(g, null, -.45, 1.5, -.7, .6, .15, .4, C('#222'));
    M4.trs(TM, -.45, 1.65, -.55, -.9, 0, 0, 1); cyl(g, TM, 0, 0, 0, .17, .17, .03, 12, C('#111'));
    cyl(g, null, 0, 2.35, .6, .4, .35, .3, 10, shade(b, .9)); box(g, null, 0, 2.5, -.1, .1, .1, 1.2, C('#1a1a1a'));
    for (const [dx, dz] of [[-1.1, -1.7], [1.1, -1.7], [-1.1, 0], [1.1, 0], [-1.1, 1.7], [1.1, 1.7]]) { M4.trs(TM, dx, .5, dz, 0, 0, Math.PI / 2, 1); cyl(g, TM, 0, -.17, 0, .5, .5, .34, 10, C('#141414')); }
  });
  const interior = (b, hy, armored) => mkf(g => {
    const k = armored ? 1.25 : 1, y = armored ? .45 : 0;
    box(g, null, 0, .95 + y, -1.75 * k, 1.9 * k, .35, 1.5, b);
    box(g, null, 0, 1.08 + y, -.62 * k, 1.75 * k, .22, .35, C('#1c1c1e'));
    box(g, null, -.2, 1.2 + y, -.6 * k, .5, .03, .2, C('#3a3a3a'));
    M4.trs(TM, -.42, 1.24 + y, -.42 * k, -1.05, 0, 0, 1); cyl(g, TM, 0, 0, 0, .19, .19, .025, 14, C('#111'), 0, false); cyl(g, TM, 0, 0, 0, .03, .03, .05, 6, C('#222'));
    for (const s of [-1, 1]) { M4.trs(TM, s * .88 * k, 1.45 + y, -.55 * k, .45, 0, 0, 1); box(g, TM, 0, 0, 0, .07, .62, .07, shade(b, .6)); box(g, null, s * .93 * k, .95 + y, .2, .06, .55, 1.6, shade(b, .8)); box(g, null, s * .9 * k, 1.45 + y, .9, .06, .6, .08, shade(b, .6)); }
    box(g, null, 0, 1.78 + y, .25, 1.8 * k, .05, 1.35, shade(b, .5));
    box(g, null, 0, 1.45 + y, .95, 1.8 * k, .5, .05, C('#16191c'));
    if (armored) { box(g, null, 0, 1.55 + y, -.75 * k, 1.9 * k, .22, .06, shade(b, .7)); box(g, null, 0, 2.05 + y, -.75 * k, 1.9 * k, .25, .06, shade(b, .7)); }
    box(g, null, 0, .9 + y, 2, 1.9 * k, .3, 1.8, shade(b, .8));
  });
  VM.pickupIn = interior(C('#8a3a2a'), 0, false); VM.armoredIn = interior(C('#3e4a32'), 0, true);
  VM.heli = mkf(g => {
    const b = C('#3d4636');
    sph(g, null, 0, 2, 0, 1.7, 1.6, 3.4, 12, 8, b); box(g, null, 0, 2.4, 5.5, .5, .5, 6, b); box(g, null, 0, 3.6, 8.3, .2, 2, 1, b);
    sph(g, null, 0, 2.4, -2.4, 1.2, .9, 1.3, 10, 6, C('#7aa0b0'), .3);
    for (const s of [-1, 1]) { box(g, null, s * 1.3, .3, 0, .12, .12, 4.5, C('#222')); box(g, null, s * 1.3, .9, -1, .1, 1.2, .1, C('#222')); box(g, null, s * 1.3, .9, 1, .1, 1.2, .1, C('#222')); }
    cyl(g, null, 0, 3.5, 0, .25, .2, .6, 8, C('#222'));
    box(g, null, 0, 1.2, 3.3, .3, .2, .3, C('#ff2a2a'), 3);
  });
  VM.rotor = mkf(g => { box(g, null, 0, 0, 0, 13, .06, .4, C('#1a1a1a')); box(g, null, 0, 0, 0, .4, .06, 13, C('#1a1a1a')); });
}
