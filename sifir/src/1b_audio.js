/* ================= AUDIO =================
   Sesler açılışta bir kez "çevrimdışı" (OfflineAudioContext) üretilip hazır kayda çevrilir.
   Oyun sırasında sadece kayıt çalınır: telefonda işlemci yetişemeyince oluşan cızırtı olmaz. */
const SR = 32000;
const AU = {
  on: false, vol: .9, buf: {}, active: 0, ready: false,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = this.ctx = new C({ latencyHint: 'playback' });
    this.master = c.createGain(); this.master.gain.value = SET.vol != null ? SET.vol : this.vol;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -10; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = .005; comp.release.value = .2;
    this.master.connect(comp); comp.connect(c.destination);
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0); let b = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = (b + .02 * w) / 1.02; d[i] = w * .5 + b * 3; } this.nb = nb;
    this.on = true;
    this.bakeAll().then(() => this.loadFiles());
  },
  // ---------- real recorded sounds (CC0, see README credits) ----------
  // name: [files, keepSynth]  — recorded takes replace (or join) the synthesized ones
  FILES: {
    growl: [['groan0', 'groan1', 'groan2', 'groan3', 'groan4', 'growl0', 'growl1', 'growl2', 'growl3']],
    scream: [['scream0', 'alert0', 'alert1', 'alert2', 'scream0'], 1], screech: [['alert0', 'alert1', 'alert2', 'scream0'], 1],
    snarl: [['attack0', 'attack1', 'growl1', 'growl3']], mhit: [['mhit0', 'mhit1', 'mhit2']], die: [['zdie0', 'zdie1', 'edie0', 'edie1', 'edie2']],
    hurt: [['hurt0', 'hurt1']], heart: [['heart0']], shotP: [['shotP']], shotR: [['shotR']], shotS: [['shotS']],
    step: [['step0', 'step1', 'step2']], door: [['door0']], bang: [['slam0']], dry: [['dry0']], reload: [['rel0', 'rel1']], melee: [['melee0', 'melee1']], moans: [['moans']],
    help: [['help0', 'help1', 'help2', 'help3', 'help4', 'help5', 'help6', 'help7']], hm: [['hm0', 'hm1', 'hm2', 'hm3', 'hm4']], hw: [['hw0', 'hw1', 'hw2']]
  },
  // helicopter rotor loop, generated directly (blade slap + turbine whine)
  rotorBuf() {
    if (this.buf.rotor) return this.buf.rotor; const c = this.ctx, n = c.sampleRate * 2, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    let lp = 0, lp2 = 0; const rate = 6, sr = c.sampleRate;
    for (let i = 0; i < n; i++) { const t = i / sr, ph = (t * rate) % 1, env = Math.exp(-ph * 9) * .9 + .1, w = Math.random() * 2 - 1; lp += (w - lp) * .06; lp2 += (lp - lp2) * .2; d[i] = lp2 * 6 * env + Math.sin(TAU * 140 * t) * .03 + Math.sin(TAU * 2600 * t) * .012; }
    const f = 1200; for (let i = 0; i < f; i++) { const k = i / f; d[n - f + i] = d[n - f + i] * (1 - k) + d[i] * k; }
    return this.buf.rotor = b;
  },
  heliTick(near) {
    if (!this.on) return;
    if (near > 0 && !this.rotorL) { this.rotorBuf(); this.rotorL = this.loopBuf('rotor', 0); }
    if (this.rotorL) this.rotorL.g.gain.setTargetAtTime(near, this.ctx.currentTime, .3);
  },
  heliFly() { this.heliFx = 6; },
  help() { this.play('help', .35 + Math.random() * .3, (Math.random() - .5) * 1.8, .95 + Math.random() * .1); },
  helpz(s, ch) { if (s[2] < 7 && Math.random() < .5) this.play('hw', Math.min(1.3, s[0] * 1.6 + .3), s[1]); else this.play('hm', Math.min(1.3, s[0] * (ch ? 1.5 : 1.1) + .1), s[1], .95 + Math.random() * .1); },
  async loadFiles() {
    const base = './assets/sfx/', cache = {};
    const get = n => cache[n] || (cache[n] = fetch(base + n + '.ogg').then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(a => new Promise((ok, no) => this.ctx.decodeAudioData(a, ok, no))).catch(() => null));
    for (const [name, [files, keep]] of Object.entries(this.FILES)) {
      const bufs = (await Promise.all(files.map(get))).filter(Boolean); if (!bufs.length) continue;
      const old = this.buf[name]; this.buf[name] = keep && old ? bufs.concat(Array.isArray(old) ? old : [old]) : bufs;
    }
    this.real = true;
  },
  // ---------- music (streamed, so long tracks cost no memory) ----------
  MUS: { menu: ['m_menu', .5], explore: ['m_explore', .3], amb: ['m_amb', .45], chase: ['m_chase', .62], boss: ['m_boss', .6], safe: ['m_safe', .26], scramble: ['m_chase', .55] },
  mus: {}, musWant: null,
  music(k) { this.musWant = k; },
  musicTick(dt) {
    if (!this.on) return; const vol = (SET.mus != null ? SET.mus : .8) * (SET.vol != null ? SET.vol : .9);
    const want = this.musWant && this.MUS[this.musWant] ? this.MUS[this.musWant][0] : null;
    if (want && !this.mus[want]) { const a = new Audio('./assets/sfx/' + want + '.ogg'); a.loop = true; a.preload = 'auto'; a.volume = 0; this.mus[want] = { a, v: 0 }; }
    for (const [f, m] of Object.entries(this.mus)) {
      const tgt = f === want ? this.MUS[this.musWant][1] * vol : 0;
      m.v += (tgt - m.v) * Math.min(1, dt * (tgt > m.v ? .8 : 1.6)); if (Math.abs(m.v - tgt) < .003) m.v = tgt;
      try { m.a.volume = clamp(m.v, 0, 1); if (m.v > .001 && m.a.paused) m.a.play().catch(() => { }); else if (m.v <= .001 && !m.a.paused) m.a.pause(); } catch (e) { }
    }
  },
  // ---------- playback ----------
  play(name, vol, pan, rate, delay) {
    if (!this.on || !vol || vol < .004) return null; const b = this.buf[name]; if (!b) return null;
    const list = Array.isArray(b) ? b : [b], buf = list[Math.floor(Math.random() * list.length)];
    if (this.active > 26) return null;
    const c = this.ctx, s = c.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate || (1 + (Math.random() - .5) * .08);
    const g = c.createGain(); g.gain.value = Math.min(1.6, vol);
    s.connect(g);
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); p.connect(this.master); } else g.connect(this.master);
    this.active++; s.onended = () => { this.active--; try { g.disconnect(); } catch (e) { } };
    s.start(c.currentTime + (delay || 0)); return s;
  },
  loopBuf(name, vol) {
    if (!this.on || !this.buf[name]) return null; const c = this.ctx, s = c.createBufferSource(); s.buffer = this.buf[name]; s.loop = true;
    const g = c.createGain(); g.gain.value = vol || 0; s.connect(g); g.connect(this.master); s.start();
    return { g, s, stop() { try { s.stop(); } catch (e) { } g.disconnect(); } };
  },
  // ---------- offline synthesis ----------
  async bake(name, dur, fn, n) {
    const out = [];
    for (let k = 0; k < (n || 1); k++) {
      const oc = new OfflineAudioContext(1, Math.ceil(SR * dur), SR);
      fn(oc, oc.destination, k);
      try { out.push(await oc.startRendering()); } catch (e) { }
    }
    this.buf[name] = out.length === 1 ? out[0] : out;
  },
  async bakeAll() {
    const N = (oc, len) => { const b = oc.createBuffer(1, Math.ceil(SR * (len || 2)), SR), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = oc.createBufferSource(); s.buffer = b; return s; };
    const BROWN = (oc, len) => { const b = oc.createBuffer(1, Math.ceil(SR * (len || 2)), SR), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { l = (l + .02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l * 3.5; } const s = oc.createBufferSource(); s.buffer = b; return s; };
    const F = (oc, type, f, q) => { const x = oc.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q || .7; return x; };
    const G = (oc, pts) => { const g = oc.createGain(); g.gain.setValueAtTime(pts[0][1], 0); for (let i = 1; i < pts.length; i++) g.gain[pts[i][2] === 'l' ? 'linearRampToValueAtTime' : 'exponentialRampToValueAtTime'](Math.max(.0001, pts[i][1]), pts[i][0]); return g; };
    const O = (oc, type, f0, f1, t1) => { const o = oc.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, 0); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t1); return o; };
    const SAT = (oc, k) => { const w = oc.createWaveShaper(), c = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; c[i] = Math.tanh(x * k) / Math.tanh(k); } w.curve = c; return w; };
    const chain = (...n) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[n.length - 1]; };
    const echo = (oc, src, dest, times, gain, lp) => { for (let i = 0; i < times.length; i++) { const d = oc.createDelay(3); d.delayTime.value = times[i]; const g = oc.createGain(); g.gain.value = gain * Math.pow(.55, i); const f = F(oc, 'lowpass', lp || 1200); src.connect(d); chain(d, f, g, dest); } };
    const gun = (body0, body1, bodyT, crackF, tail, size) => (oc, dst) => {
      const mix = oc.createGain(); mix.gain.value = .9; const sat = SAT(oc, 2.2); chain(mix, sat, dst);
      const o = O(oc, 'sine', body0, body1, bodyT); chain(o, G(oc, [[0, 1], [.004, 1], [bodyT * 1.3, .001]]), mix); o.start(); o.stop(bodyT * 1.5);
      const n1 = N(oc, .1); chain(n1, F(oc, 'bandpass', crackF, .8), G(oc, [[0, 1.6], [.012, .001]]), mix); n1.start();
      const n2 = N(oc, .4); chain(n2, F(oc, 'lowpass', 2200 * size), G(oc, [[0, .9], [.09 * size, .001]]), mix); n2.start();
      const n3 = BROWN(oc, tail + .3); const tl = chain(n3, F(oc, 'lowpass', 700), G(oc, [[0, .0001], [.02, .5 * size, 'l'], [tail, .001]])); tl.connect(mix); echo(oc, tl, mix, [.19, .43, .8], .45, 600); n3.start();
    };
    const voice = (f0, f1, dur, formants, breath, vib, trem) => (oc, dst, k) => {
      const out = oc.createGain(); out.gain.value = .8; chain(out, SAT(oc, 1.6), dst);
      const kk = 1 + k * .13;
      const o = O(oc, 'sawtooth', f0 * kk, f1 * kk, dur); const v = oc.createOscillator(), vg = oc.createGain(); v.frequency.value = vib[0] + k; vg.gain.value = vib[1]; chain(v, vg); vg.connect(o.frequency);
      const env = G(oc, [[0, .0001], [dur * .15, 1, 'l'], [dur * .7, .7, 'l'], [dur, .0001]]);
      const t = oc.createGain(); t.gain.value = 1; if (trem) { const lfo = oc.createOscillator(), lg = oc.createGain(); lfo.frequency.value = trem; lg.gain.value = .5; chain(lfo, lg); lg.connect(t.gain); lfo.start(); lfo.stop(dur); }
      o.connect(env); env.connect(t);
      for (const [ff, q, gg] of formants) { const bp = F(oc, 'bandpass', ff * (1 + k * .05), q), g = oc.createGain(); g.gain.value = gg; chain(t, bp, g, out); }
      const n = N(oc, dur); chain(n, F(oc, 'bandpass', 1500, .8), G(oc, [[0, .0001], [dur * .2, breath, 'l'], [dur, .0001]]), out);
      o.start(); o.stop(dur); v.start(); v.stop(dur); n.start();
    };
    const T = [];
    T.push(this.bake('shotP', 1.6, gun(190, 48, .16, 2600, 1.1, 1)));
    T.push(this.bake('shotS', 2.2, gun(130, 36, .26, 1800, 1.6, 1.4)));
    T.push(this.bake('shotR', 1.4, gun(170, 52, .12, 3200, .9, 1.1)));
    T.push(this.bake('step', .22, (oc, dst, k) => {
      const o = O(oc, 'sine', 95 + k * 8, 50, .06); chain(o, G(oc, [[0, .0001], [.004, .9, 'l'], [.08, .001]]), dst); o.start(); o.stop(.1);
      const n = N(oc, .3); chain(n, F(oc, 'lowpass', 520 + k * 90), G(oc, [[0, .0001], [.006, .55, 'l'], [.12, .001]]), dst); n.start();
      const n2 = N(oc, .3); chain(n2, F(oc, 'bandpass', 2400 + k * 300, 3), G(oc, [[0, .0001], [.02, .07 + k * .02, 'l'], [.16, .001]]), dst); n2.start();
    }, 4));
    T.push(this.bake('stepIn', .2, (oc, dst, k) => {
      const o = O(oc, 'sine', 120 + k * 10, 70, .05); chain(o, G(oc, [[0, .0001], [.003, .8, 'l'], [.06, .001]]), dst); o.start(); o.stop(.08);
      const n = N(oc, .2); chain(n, F(oc, 'bandpass', 900 + k * 200, 1.2), G(oc, [[0, .0001], [.004, .35, 'l'], [.07, .001]]), dst); n.start();
    }, 3));
    T.push(this.bake('chop', .5, (oc, dst) => {
      const o = O(oc, 'triangle', 210, 120, .15); chain(o, G(oc, [[0, .9], [.18, .001]]), dst); o.start(); o.stop(.2);
      const n = N(oc, .3); chain(n, F(oc, 'bandpass', 1100, 1.5), G(oc, [[0, 1], [.1, .001]]), dst); n.start();
    }));
    T.push(this.bake('metal', 1.2, (oc, dst, k) => { for (const [f, g, d] of [[520, .35, 1], [1290, .2, .7], [2130, .12, .45], [3400, .06, .3]]) { const o = O(oc, 'sine', f * (1 + k * .07)); chain(o, G(oc, [[0, g], [d, .001]]), dst); o.start(); o.stop(d); } const n = N(oc, .1); chain(n, F(oc, 'highpass', 3000), G(oc, [[0, .25], [.03, .001]]), dst); n.start(); }, 2));
    T.push(this.bake('tink', .5, (oc, dst, k) => { for (const [f, g, d] of [[3100, .3, .25], [4700, .2, .18], [6900, .1, .12]]) { const o = O(oc, 'sine', f * (1 + k * .09)); chain(o, G(oc, [[0, g], [d, .001]]), dst); o.start(); o.stop(d); } }, 3));
    T.push(this.bake('pickup', .4, (oc, dst) => { const n = N(oc, .4); chain(n, F(oc, 'bandpass', 1600, 1), G(oc, [[0, .0001], [.08, .5, 'l'], [.3, .001]]), dst); n.start(); const o = O(oc, 'sine', 880, 1320, .06); chain(o, G(oc, [[0, .0001], [.01, .12, 'l'], [.12, .001]]), dst); o.start(); o.stop(.15); }));
    T.push(this.bake('ui', .12, (oc, dst) => { const o = O(oc, 'sine', 1200, 900, .05); chain(o, G(oc, [[0, .25], [.08, .001]]), dst); o.start(); o.stop(.1); }));
    T.push(this.bake('click', .06, (oc, dst) => { const n = N(oc, .06); chain(n, F(oc, 'bandpass', 3200, 2), G(oc, [[0, .8], [.025, .001]]), dst); n.start(); }));
    T.push(this.bake('swing', .35, (oc, dst) => { const n = N(oc, .4); const f = F(oc, 'bandpass', 400, 1.5); f.frequency.exponentialRampToValueAtTime(1800, .2); chain(n, f, G(oc, [[0, .0001], [.12, .6, 'l'], [.3, .001]]), dst); n.start(); }));
    T.push(this.bake('hurt', .5, voice(170, 95, .4, [[700, 3, 1], [1150, 4, .6]], .2, [30, 6], 0), 2));
    T.push(this.bake('heart', .5, (oc, dst) => { for (const [t, g] of [[0, 1], [.19, .7]]) { const o = oc.createOscillator(); o.frequency.setValueAtTime(58, t); o.frequency.exponentialRampToValueAtTime(36, t + .13); const gg = oc.createGain(); gg.gain.setValueAtTime(.0001, t); gg.gain.linearRampToValueAtTime(g, t + .01); gg.gain.exponentialRampToValueAtTime(.001, t + .15); chain(o, gg, dst); o.start(t); o.stop(t + .2); } }));
    T.push(this.bake('geiger', .03, (oc, dst) => { const n = N(oc, .03); chain(n, F(oc, 'highpass', 2500), G(oc, [[0, .6], [.006, .001]]), dst); n.start(); }));
    T.push(this.bake('growl', 1.4, voice(78, 58, 1.3, [[480, 4, 1], [880, 5, .6], [2400, 6, .2]], .35, [7, 9], 14), 3));
    T.push(this.bake('screech', 1.2, voice(780, 380, 1.1, [[2300, 3, 1], [3200, 4, .6], [900, 3, .3]], .5, [24, 70], 0), 2));
    T.push(this.bake('roar', 3.2, voice(62, 38, 3.1, [[420, 3, 1], [760, 4, .7], [2000, 5, .25]], .6, [5, 12], 9)));
    T.push(this.bake('clicks', .7, (oc, dst, k) => { for (let i = 0; i < 6; i++) { const t = i * (.06 + Math.random() * .05); const n = N(oc, .05); const g = oc.createGain(); g.gain.setValueAtTime(.0001, 0); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.7, t + .002); g.gain.exponentialRampToValueAtTime(.001, t + .025); chain(n, F(oc, 'bandpass', 1700 + k * 500 + Math.random() * 400, 6), g, dst); n.start(); } }, 3));
    T.push(this.bake('whisper', 2.4, (oc, dst) => { const n = N(oc, 2.4); const g = oc.createGain(); g.gain.value = 0; for (let t = 0; t < 2.2; t += .18 + Math.random() * .12) { g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.35 + Math.random() * .3, t + .05); g.gain.linearRampToValueAtTime(.02, t + .15); } chain(n, F(oc, 'bandpass', 2600, 2.5), g, dst); n.start(); }));
    T.push(this.bake('scratch', 1.6, (oc, dst) => { for (let i = 0; i < 6; i++) { const t = i * .24 + Math.random() * .05; const n = N(oc, .3); const f = F(oc, 'bandpass', 2600, 3); f.frequency.setValueAtTime(2000, t); f.frequency.linearRampToValueAtTime(3400, t + .18); const g = oc.createGain(); g.gain.setValueAtTime(.0001, 0); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.4, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + .2); chain(n, f, g, dst); n.start(); } }));
    T.push(this.bake('bang', .9, (oc, dst) => { const o = O(oc, 'sine', 80, 38, .3); chain(o, G(oc, [[0, 1], [.5, .001]]), dst); o.start(); o.stop(.6); const n = BROWN(oc, .9); chain(n, F(oc, 'lowpass', 500), G(oc, [[0, .7], [.7, .001]]), dst); n.start(); }));
    T.push(this.bake('thud', .7, (oc, dst) => { const o = O(oc, 'sine', 70, 35, .2); chain(o, G(oc, [[0, 1], [.35, .001]]), dst); o.start(); o.stop(.4); const n = N(oc, .4); chain(n, F(oc, 'lowpass', 300), G(oc, [[0, .6], [.3, .001]]), dst); n.start(); }));
    T.push(this.bake('splat', .4, (oc, dst, k) => { const n = N(oc, .4); chain(n, F(oc, 'bandpass', 420 + k * 120, 1.8), G(oc, [[0, 1.2], [.18, .001]]), dst); n.start(); const n2 = N(oc, .2); chain(n2, F(oc, 'highpass', 2000), G(oc, [[0, .2], [.05, .001]]), dst); n2.start(); }, 2));
    T.push(this.bake('boom', 9, (oc, dst) => { const o = O(oc, 'sine', 50, 18, 7); chain(o, G(oc, [[0, .0001], [.08, 1.2, 'l'], [8.5, .001]]), dst); o.start(); o.stop(9); const n = BROWN(oc, 9); const f = F(oc, 'lowpass', 900); f.frequency.exponentialRampToValueAtTime(60, 8); chain(n, f, G(oc, [[0, .0001], [.05, 1.4, 'l'], [8.8, .001]]), SAT(oc, 2), dst); n.start(); }));
    T.push(this.bake('wind', 8, (oc, dst) => { const n = BROWN(oc, 8); const f = F(oc, 'lowpass', 320); const l = oc.createOscillator(), lg = oc.createGain(); l.frequency.value = .25; lg.gain.value = 120; chain(l, lg); lg.connect(f.frequency); l.start(); chain(n, f, G(oc, [[0, .0001], [.6, 1, 'l'], [7.4, 1, 'l'], [8, .0001, 'l']]), dst); n.start(); }));
    T.push(this.bake('static', 4, (oc, dst) => { const n = N(oc, 4); chain(n, F(oc, 'bandpass', 1700, .9), F(oc, 'lowpass', 3500), G(oc, [[0, .0001], [.2, .45, 'l'], [3.8, .45, 'l'], [4, .0001, 'l']]), dst); n.start(); }));
    T.push(this.bake('door', 1.3, (oc, dst) => { const o = O(oc, 'sawtooth', 70, 110, 1); const f = F(oc, 'bandpass', 900, 8); chain(o, f, G(oc, [[0, .0001], [.1, .25, 'l'], [.9, .2, 'l'], [1.1, .001]]), dst); o.start(); o.stop(1.2); const o2 = O(oc, 'sine', 60, 40, .2); const g2 = G(oc, [[0, .0001], [1.05, .0001], [1.06, .9, 'l'], [1.3, .001]]); chain(o2, g2, dst); o2.start(); o2.stop(1.3); }));
    // --- horror pack: human-like screams, snarls, panting, chase music
    const scream = (dur, f0, fpk, f1, rough) => (oc, dst, k) => {
      const out = oc.createGain(); out.gain.value = .9; chain(out, SAT(oc, 3.2 + k), dst);
      const kk = 1 + k * .09, o = oc.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0 * kk, 0); o.frequency.linearRampToValueAtTime(fpk * kk, dur * .25); o.frequency.linearRampToValueAtTime(fpk * .92 * kk, dur * .6); o.frequency.exponentialRampToValueAtTime(f1 * kk, dur);
      const v = oc.createOscillator(), vg = oc.createGain(); v.frequency.value = rough + k * 4; vg.gain.value = fpk * .06; chain(v, vg); vg.connect(o.frequency);
      const o2 = oc.createOscillator(); o2.type = 'square'; o2.frequency.setValueAtTime(f0 * kk * 1.503, 0); o2.frequency.linearRampToValueAtTime(fpk * kk * 1.49, dur * .25); o2.frequency.exponentialRampToValueAtTime(f1 * kk * 1.5, dur); vg.connect(o2.frequency);
      const env = G(oc, [[0, .0001], [.06, 1, 'l'], [dur * .65, .85, 'l'], [dur, .0001]]);
      const g2 = oc.createGain(); g2.gain.value = .25; o.connect(env); o2.connect(g2); g2.connect(env);
      for (const [ff, q, gg] of [[850, 4, 1], [1250, 5, .8], [2650, 6, .45], [3600, 7, .2]]) { const bp = F(oc, 'bandpass', ff * (1 + k * .07), q), g = oc.createGain(); g.gain.value = gg; chain(env, bp, g, out); }
      const n = N(oc, dur); chain(n, F(oc, 'bandpass', 2200, 1.2), G(oc, [[0, .0001], [.05, .7, 'l'], [dur, .0001]]), out);
      o.start(); o.stop(dur); o2.start(); o2.stop(dur); v.start(); v.stop(dur); n.start();
    };
    T.push(this.bake('scream', 1.6, scream(1.5, 520, 980, 420, 31), 3));
    T.push(this.bake('shriek', 1.1, scream(1, 900, 1500, 700, 47), 2));
    T.push(this.bake('snarl', .8, voice(110, 70, .7, [[520, 3, 1], [1100, 4, .7], [2600, 5, .3]], .8, [19, 14], 26), 3));
    T.push(this.bake('pant', 1.2, (oc, dst, k) => { for (let i = 0; i < 4; i++) { const t = i * .28; const n = N(oc, .3); const g = oc.createGain(); g.gain.setValueAtTime(.0001, 0); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.6, t + .05); g.gain.exponentialRampToValueAtTime(.001, t + .22); chain(n, F(oc, 'bandpass', i % 2 ? 1100 + k * 200 : 700 + k * 150, 2.5), g, dst); n.start(); } }, 2));
    T.push(this.bake('distant', 3.2, (oc, dst, k) => { const tmp = oc.createGain(); tmp.gain.value = .5; const lp = F(oc, 'lowpass', 1300); chain(tmp, lp, dst); echo(oc, lp, dst, [.4, .9, 1.5], .5, 800); scream(1.6, 480 + k * 60, 900, 380, 27)(oc, tmp, k); }, 3));
    T.push(this.bake('stinger', 2.6, (oc, dst) => {
      const out = oc.createGain(); out.gain.value = .7; chain(out, SAT(oc, 2.5), dst);
      for (const f of [196, 207.6, 277, 293.7, 415, 440, 554, 587]) { const o = O(oc, 'sawtooth', f, f * .97, 2.4); chain(o, F(oc, 'lowpass', 2600), G(oc, [[0, .0001], [.015, .18, 'l'], [2.4, .0001]]), out); o.start(); o.stop(2.5); }
      const b = O(oc, 'sine', 70, 28, 1.6); chain(b, G(oc, [[0, 1.4], [1.8, .001]]), out); b.start(); b.stop(2);
      const n = N(oc, 1); chain(n, F(oc, 'highpass', 1500), G(oc, [[0, 1], [.35, .001]]), out); n.start();
    }));
    T.push(this.bake('chaseLoop', 8, (oc, dst) => {
      const out = oc.createGain(); out.gain.value = .8; chain(out, SAT(oc, 1.6), dst);
      for (const f of [55, 58.3]) { const o = O(oc, 'sawtooth', f); chain(o, F(oc, 'lowpass', 260), G(oc, [[0, .25], [8, .25, 'l']]), out); o.start(); o.stop(8); }
      for (let t = 0; t < 8; t += .5) { const acc = (t * 2) % 4 === 0 || (t * 2) % 4 === 3; const o = oc.createOscillator(); o.frequency.setValueAtTime(acc ? 72 : 58, t); o.frequency.exponentialRampToValueAtTime(36, t + .25); const g = oc.createGain(); g.gain.setValueAtTime(.0001, 0); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(acc ? 1.1 : .7, t + .006); g.gain.exponentialRampToValueAtTime(.001, t + .3); chain(o, g, out); o.start(t); o.stop(t + .35); }
      for (let t = .25; t < 8; t += 1) { const n = N(oc, .2); const g = oc.createGain(); g.gain.setValueAtTime(.0001, 0); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.18, t + .003); g.gain.exponentialRampToValueAtTime(.001, t + .08); chain(n, F(oc, 'highpass', 5000), g, out); n.start(); }
      for (const f of [880, 932, 1047]) { const o = O(oc, 'sawtooth', f); const g = oc.createGain(); g.gain.setValueAtTime(.0001, 0); g.gain.linearRampToValueAtTime(.05, 4); g.gain.linearRampToValueAtTime(.0001, 8); const l = oc.createOscillator(), lg = oc.createGain(); l.frequency.value = 5.5; lg.gain.value = 6; chain(l, lg); lg.connect(o.frequency); chain(o, F(oc, 'lowpass', 2200), g, out); o.start(); o.stop(8); l.start(); l.stop(8); }
    }));
    await Promise.all(T);
    this.ready = true;
    if (this.wantWind && P.zone === 'out') this.ambience('out');
  },
  ambience(zone) {
    this.wantWind = true;
    if (!this.ready) return;
    if (!this.windL) this.windL = this.loopBuf('wind', 0);
    if (this.windL) this.windL.g.gain.setTargetAtTime(zone === 'out' ? .32 : zone === 'menu' ? .25 : .03, this.ctx.currentTime, .8);
  },
  // ---------- realtime (light) helpers kept for a few effects ----------
  noise(dur, vol, pan, f0, f1, q, type, rev, att, delay) {
    if (!this.on || vol < .003) return; const c = this.ctx, t = c.currentTime + (delay || 0);
    const s = c.createBufferSource(); s.buffer = this.nb; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); f.Q.value = q || 1;
    const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (att || .005)); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + dur + .05);
  },
  tone(type, f0, f1, dur, vol, pan, rev, att, delay) {
    if (!this.on || vol < .003) return; const c = this.ctx, t = c.currentTime + (delay || 0);
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (att || .01)); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + .05);
  },
  loop(kind) {
    if (!this.on) return null;
    if (kind === 'static') { const l = this.loopBuf('static', 0); return l ? { g: l.g, stop: l.stop } : null; }
    const c = this.ctx, g = c.createGain(); g.gain.value = 0; g.connect(this.master);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400; f.connect(g);
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 40; o.connect(f); o.start();
    const o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = 20; const g2 = c.createGain(); g2.gain.value = .3; o2.connect(g2); g2.connect(f); o2.start();
    return { g, f, o, stop() { try { o.stop(); o2.stop(); } catch (e) { } g.disconnect(); } };
  },
  // ---------- game-facing API ----------
  step(v, surf) { this.play(surf ? 'step' : 'stepIn', .55 * v, (Math.random() - .5) * .15); },
  shot(kind, vol, pan) { this.play(kind === 'p' ? 'shotP' : kind === 's' ? 'shotS' : 'shotR', .95 * (vol == null ? 1 : vol), pan); },
  click() { this.play('click', .5); }, swing() { this.play('swing', .6); }, chop() { this.play('chop', .8); }, metal() { this.play('metal', .5); },
  tink(v, p) { this.play('tink', .25 * (v == null ? 1 : v), p, 1 + Math.random() * .2); }, pickup() { this.play('pickup', .7); }, ui() { this.play('ui', .4); },
  hurt() { this.play('hurt', .8); }, die(v, pan) { this.play('die', .95 * v, pan); }, mhit(v, pan) { this.play('mhit', .7 * v, pan); }, dry() { this.play(this.buf.dry ? 'dry' : 'click', .6); }, reload() { this.play('reload', .55); }, moan(v, pan) { const b = this.buf.moans; if (!b || !this.on || this.active > 24) return; const c = this.ctx, s = c.createBufferSource(); s.buffer = b[0]; s.playbackRate.value = .85 + Math.random() * .25; const g = c.createGain(), t = c.currentTime, d = 2.5 + Math.random() * 2; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(Math.min(1.2, .8 * v), t + .3); g.gain.setValueAtTime(Math.min(1.2, .8 * v), t + d - .4); g.gain.linearRampToValueAtTime(0, t + d); s.connect(g); if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan || 0, -1, 1); g.connect(p); p.connect(this.master); } else g.connect(this.master); this.active++; s.onended = () => { this.active--; }; s.start(t, Math.random() * (b[0].duration - d - .2), d); }, heart(v) { this.play('heart', .9 * v); }, geiger(v) { this.play('geiger', .5 * v, (Math.random() - .5) * .3); },
  boom() { this.play('boom', 1.3, 0, 1); }, bang(v) { this.play('bang', .9 * (v == null ? 1 : v)); }, thud(v, p) { this.play('thud', .8 * v, p); }, splat(v, p) { this.play('splat', .7 * v, p); }, door() { this.play('door', .8); },
  screech(v, pan) { this.play('screech', .75 * v, pan); }, growl(v, pan, p) { this.play('growl', .8 * v, pan, (p || 1) * (.95 + Math.random() * .1)); },
  clicks(v, pan) { this.play('clicks', .8 * v, pan); },
  scream(v, pan) { this.play(Math.random() < .35 ? 'shriek' : 'scream', 1.05 * v, pan); }, snarl(v, pan) { this.play('snarl', .9 * v, pan); }, pant(v) { this.play('pant', .45 * v); },
  distant() { this.play('distant', .55, (Math.random() - .5) * 1.6); }, stinger() { this.play('stinger', 1, 0, 1); },
  chase(on) { if (!this.ready) return; if (!this.chaseL) this.chaseL = this.loopBuf('chaseLoop', 0); if (this.chaseL) this.chaseL.g.gain.setTargetAtTime(on ? (this.real ? .22 : .55) : 0, this.ctx.currentTime, on ? .3 : 1.4); }, roar(v) { this.play('roar', 1.1 * v, 0, .95 + Math.random() * .1); }, whisper(v) { this.play('whisper', .5 * v, Math.random() - .5); }, scratch(v) { this.play('scratch', .8 * v, -.2); },
  siren(dur) {
    if (!this.on) return; const c = this.ctx, t = c.currentTime;
    for (const [det, pan] of [[0, -.4], [6, .4]]) {
      const o = c.createOscillator(); o.type = 'triangle'; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1600;
      const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.16, t + 1.5); g.gain.setValueAtTime(.16, t + dur - 2); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
      for (let k = 0; k < dur; k += 4) { o.frequency.setValueAtTime(300 + det, t + k); o.frequency.linearRampToValueAtTime(680 + det, t + k + 2); o.frequency.linearRampToValueAtTime(300 + det, t + k + 4); }
      const p = c.createStereoPanner ? c.createStereoPanner() : null; o.connect(f); f.connect(g); if (p) { p.pan.value = pan; g.connect(p); p.connect(this.master); } else g.connect(this.master); o.start(t); o.stop(t + dur);
    }
  },
  alarm() { for (let i = 0; i < 6; i++) { this.tone('square', 1050, 1050, .16, .1, 0, 0, .005, i * .3); this.tone('square', 700, 700, .12, .08, 0, 0, .005, i * .3 + .15); } },
  speak(txt, o) {
    o = o || {};
    try { if (!SET.voice) return; const s = window.speechSynthesis; if (!s) return; s.cancel(); const u = new SpeechSynthesisUtterance(txt); u.lang = 'tr-TR'; const v = s.getVoices().find(v => /^tr/i.test(v.lang)); if (v) u.voice = v; u.rate = o.rate || .95; u.pitch = o.pitch || .85; u.volume = o.vol == null ? .9 : o.vol; s.speak(u); } catch (e) { }
  },
  hush() { try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) { } }
};
