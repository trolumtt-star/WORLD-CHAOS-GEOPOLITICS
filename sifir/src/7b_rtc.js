/* ---------- WebRTC voice: direct phone-to-phone Opus audio (clear, low delay, echo cancelled).
   The old socket voice stays as a fallback for anyone a direct link can't reach. ---------- */
const RTC_CFG = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const RTC = {
  peers: new Map(), t: 0, track: null,
  ok(pid) { const p = this.peers.get(pid); return !!(p && p.up); },
  allUp() { if (!RP.size) return true; for (const pid of RP.keys()) if (!this.ok(pid)) return false; return true; },
  sig(pid, d) { if (NET.sock) NET.sock.emit('rtc', { to: pid, d }); },
  tick(dt) {
    if (!window.RTCPeerConnection) return;
    if (!NET.on || !NET.sock || S.phase === 'menu') { if (this.peers.size) this.closeAll(); return; }
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 1;
      for (const pid of [...this.peers.keys()]) if (!RP.has(pid)) this.close(pid);
      for (const pid of RP.keys()) {
        const p = this.peers.get(pid);
        if (!p) { if (NET.pid < pid) this.open(pid, true); }
        else if (!p.up && T - p.t0 > 15) this.close(pid); // stuck: start over (socket voice covers meanwhile)
      }
    }
    for (const [pid, p] of this.peers) this.mix(pid, p, dt);
  },
  open(pid, offer) {
    const pc = new RTCPeerConnection(RTC_CFG), p = { pc, up: false, t0: T, rd: false, q: [], occ: false, occT: 0, lvl: 0 };
    this.peers.set(pid, p);
    if (offer) { p.tr = pc.addTransceiver('audio', { direction: 'sendrecv' }); if (this.track) p.tr.sender.replaceTrack(this.track).catch(() => { }); }
    pc.onicecandidate = e => { if (e.candidate) this.sig(pid, { c: e.candidate.toJSON() }); };
    const st = () => {
      const s = pc.iceConnectionState; p.up = s === 'connected' || s === 'completed';
      if (p.up) p.t0 = T;
      if ((s === 'failed' || s === 'closed') && this.peers.get(pid) === p) this.close(pid);
    };
    pc.oniceconnectionstatechange = st;
    pc.ontrack = e => this.play(p, e.streams && e.streams[0] ? e.streams[0] : new MediaStream([e.track]));
    if (offer) pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => this.sig(pid, { sdp: pc.localDescription.toJSON() })).catch(() => this.close(pid));
    return p;
  },
  async onSig(from, d) {
    if (!window.RTCPeerConnection || !NET.on || !d) return;
    let p = this.peers.get(from);
    try {
      if (d.sdp && d.sdp.type === 'offer') {
        if (p) this.close(from);
        p = this.open(from, false);
        await p.pc.setRemoteDescription(d.sdp);
        p.tr = p.pc.getTransceivers()[0];
        if (p.tr) { p.tr.direction = 'sendrecv'; if (this.track) await p.tr.sender.replaceTrack(this.track); }
        await p.pc.setLocalDescription(await p.pc.createAnswer());
        this.sig(from, { sdp: p.pc.localDescription.toJSON() });
        p.rd = true; for (const c of p.q) p.pc.addIceCandidate(c).catch(() => { }); p.q = [];
      } else if (d.sdp && p) {
        await p.pc.setRemoteDescription(d.sdp);
        p.rd = true; for (const c of p.q) p.pc.addIceCandidate(c).catch(() => { }); p.q = [];
      } else if (d.c && p) { if (p.rd) await p.pc.addIceCandidate(d.c); else p.q.push(d.c); }
    } catch (e) { }
  },
  play(p, stream) {
    const ctx = AU.ctx;
    if (!p.el) { p.el = document.createElement('audio'); p.el.autoplay = true; p.el.setAttribute('playsinline', ''); p.el.volume = 0; }
    p.el.srcObject = stream;
    // iPhone ignores <audio>.volume, so route through WebAudio there (iOS echo-cancels everything it plays)
    if (IS_IOS && ctx && !p.g) { try { const g = ctx.createGain(); g.gain.value = 0; ctx.createMediaStreamSource(stream).connect(g); g.connect(AU.master); p.g = g; p.el.muted = true; } catch (e) { p.g = null; } }
    p.el.play().catch(() => { });
    if (ctx && !p.an) { try { const an = ctx.createAnalyser(); an.fftSize = 512; ctx.createMediaStreamSource(stream).connect(an); p.an = an; p.buf = new Float32Array(512); } catch (e) { } }
  },
  mix(pid, p, dt) {
    const r = RP.get(pid); if (!r || !p.el) return;
    let al = 0; if (p.an) { p.an.getFloatTimeDomainData(p.buf); let s = 0; for (let i = 0; i < p.buf.length; i++) s += p.buf[i] * p.buf[i]; al = Math.sqrt(s / p.buf.length); }
    // also read the receiver's own level (works even where WebAudio can't tap a remote stream)
    p.stT = (p.stT || 0) - dt;
    if (p.stT <= 0 && p.up) { p.stT = .25; p.pc.getStats().then(rs => rs.forEach(x => { if (x.type === 'inbound-rtp' && x.kind === 'audio') { const e = x.totalAudioEnergy || 0, du = x.totalSamplesDuration || 0; p.slvl = p.lastE != null && du > p.lastD ? Math.sqrt(Math.max(0, e - p.lastE) / (du - p.lastD)) : (x.audioLevel || 0); p.lastE = e; p.lastD = du; } })).catch(() => { }); }
    p.lvl = Math.max(al, p.slvl || 0);
    const talking = p.lvl > .012; if (talking) r.talkT = T;
    const d = r.zone === P.zone ? Math.hypot(r.x - P.x, r.z - P.z) : 999;
    let v = 0;
    if (r.vr && S.inv.walkie && d > 6) { v = .85; if (talking) radioRx(); }
    else if (d < VC.range) {
      p.occT -= dt;
      if (p.occT <= 0 && d > 1.5) { p.occT = .3; const dx = (r.x - P.x) / d, dz = (r.z - P.z) / d, t = rayCol(P.x, 1.6, P.z, dx, 0, dz, d); p.occ = t != null && isFinite(t) && t < d - .6; }
      if (d <= 1.5) p.occ = false;
      v = Math.pow(Math.max(0, 1 - d / VC.range), 1.2) * (p.occ ? .4 : 1);
      v = Math.min(1, v * 1.25);
    }
    if (p.g) p.g.gain.setTargetAtTime(v * 1.5, AU.ctx.currentTime, .1);
    else p.el.volume = clamp(v * (SET.vol == null ? 1 : SET.vol), 0, 1);
  },
  setTrack(t) { this.track = t; for (const p of this.peers.values()) if (p.tr) p.tr.sender.replaceTrack(t).catch(() => { }); },
  close(pid) {
    const p = this.peers.get(pid); if (!p) return; this.peers.delete(pid);
    try { p.pc.close(); } catch (e) { }
    try { if (p.el) { p.el.pause(); p.el.srcObject = null; } if (p.g) p.g.disconnect(); } catch (e) { }
  },
  closeAll() { for (const pid of [...this.peers.keys()]) this.close(pid); }
};
