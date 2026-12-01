/**
 * SIFIR NOKTASI — çok oyunculu oda sunucusu (Socket.io "/sn" ad alanı).
 * World Chaos'un ana ad alanından tamamen ayrıdır.
 *
 * Model: "kurucu yetkili" (host-authoritative). Odayı kuran oyuncunun cihazı
 * dünyayı (mutantlar, yapay zekâ arkadaşlar, günler, olaylar) simüle eder.
 * Sunucu sadece mesajları ilgili kişilere iletir:
 *   c / cv : oyuncu -> kurucu        (cv = kaybolabilir, sık konum paketi)
 *   h / hv : kurucu -> herkes         (hv = kaybolabilir anlık görüntü)
 *   to     : kurucu -> tek oyuncu
 *   r      : herhangi biri -> diğer herkes (silah sesi gibi süsler)
 *   voice  : yakınlık sesli sohbeti
 *   ck     : kurucunun gün başı kaydı (kurucu düşerse yeni kurucu buradan devam eder)
 */
const CODE_CH = 'ABCDEFGHJKLMNPRSTUVYZ23456789';
const MAX_PLAYERS = 6;
const clean = (s) => String(s ?? '').replace(/[<>&"'`]/g, '').trim().slice(0, 16) || 'Oyuncu';
const clampInt = (v, a, b, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };

export function attachSifir(io) {
  const nsp = io.of('/sn');
  const rooms = new Map();
  const mkCode = () => { let c; do { c = Array.from({ length: 5 }, () => CODE_CH[Math.floor(Math.random() * CODE_CH.length)]).join(''); } while (rooms.has(c)); return c; };
  const list = (r) => [...r.players.values()].map((p) => ({ pid: p.pid, name: p.name, slot: p.slot, host: p.pid === r.host, on: !!p.sid }));
  const push = (r) => nsp.to(r.code).emit('lobby', { code: r.code, players: list(r), started: r.started, ai: r.ai });
  const sidOf = (r, pid) => r.players.get(pid)?.sid;

  nsp.on('connection', (s) => {
    let room = null, me = null, vWin = 0, vN = 0;
    const bind = (r, p) => { room = r; me = p; p.sid = s.id; clearTimeout(p.gone); p.gone = null; s.join(r.code); r.t = Date.now(); };

    s.on('create', (d, cb) => {
      if (typeof cb !== 'function') return;
      if (room) leave(true);
      if (rooms.size > 200) return cb({ ok: false, err: 'Sunucu dolu, biraz sonra dene.' });
      const r = { code: mkCode(), host: null, players: new Map(), started: false, ai: clampInt(d?.ai, 0, 5, 1), ck: null, t: Date.now() };
      const p = { pid: String(d?.pid || s.id).slice(0, 40), name: clean(d?.name), slot: 0 };
      r.host = p.pid; r.players.set(p.pid, p); rooms.set(r.code, r); bind(r, p);
      cb({ ok: true, code: r.code, pid: p.pid, host: true, slot: 0 });
      push(r);
    });

    s.on('join', (d, cb) => {
      if (typeof cb !== 'function') return;
      const r = rooms.get(String(d?.code || '').toUpperCase().trim());
      if (!r) return cb({ ok: false, err: 'Bu kodla bir oda yok.' });
      const pid = String(d?.pid || s.id).slice(0, 40);
      let p = r.players.get(pid);
      if (!p) {
        if (r.players.size >= MAX_PLAYERS) return cb({ ok: false, err: 'Oda dolu (en fazla 6 kişi).' });
        const used = new Set([...r.players.values()].map((x) => x.slot));
        let slot = 0; while (used.has(slot)) slot++;
        p = { pid, name: clean(d?.name), slot };
        r.players.set(pid, p);
      }
      if (room && room !== r) leave(true);
      bind(r, p);
      cb({ ok: true, code: r.code, pid, host: r.host === pid, started: r.started, slot: p.slot, ck: r.started ? r.ck : null });
      push(r);
      if (r.started && r.host !== pid) { const hs = sidOf(r, r.host); if (hs) nsp.to(hs).emit('pjoin', { pid, name: p.name, slot: p.slot }); }
    });

    s.on('ai', (n) => { if (room && me.pid === room.host && !room.started) { room.ai = clampInt(n, 0, 5, 1); push(room); } });
    s.on('start', (d) => {
      if (!room || me.pid !== room.host) return;
      room.started = true; room.ck = null;
      nsp.to(room.code).emit('start', { ai: room.ai, players: list(room), seed: clampInt(d?.seed, 0, 1e9, 1) });
      push(room);
    });
    s.on('unstart', () => { if (room && me.pid === room.host) { room.started = false; push(room); } });

    s.on('h', (d) => { if (room && me.pid === room.host) s.to(room.code).emit('h', d); });
    s.on('hv', (d) => { if (room && me.pid === room.host) s.to(room.code).volatile.emit('h', d); });
    s.on('to', (d) => { if (room && me.pid === room.host && d) { const sid = sidOf(room, d.pid); if (sid) nsp.to(sid).emit('h', d.m); } });
    const toHost = (d, vol) => { if (!room) return; const hs = sidOf(room, room.host); if (hs && hs !== s.id) (vol ? nsp.to(hs).volatile : nsp.to(hs)).emit('c', { pid: me.pid, m: d }); };
    s.on('c', (d) => toHost(d, false));
    s.on('cv', (d) => toHost(d, true));
    s.on('r', (d) => { if (room) s.to(room.code).emit('r', { pid: me.pid, m: d }); });
    s.on('voice', (a) => {
      let r = 0; if (a && typeof a === 'object') { r = a.r ? 1 : 0; a = a.a; }
      if (!room || typeof a !== 'string' || a.length > 4000) return;
      const now = Date.now(); if (now - vWin > 1000) { vWin = now; vN = 0; } if (++vN > 25) return;
      s.to(room.code).volatile.emit('voice', { pid: me.pid, a, r });
    });
    s.on('ck', (d) => { if (room && me.pid === room.host && typeof d === 'string' && d.length < 600000) room.ck = d; });
    s.on('leave', () => leave(true));
    s.on('disconnect', () => leave(false));

    function leave(now) {
      if (!room) return;
      const r = room, p = me; room = null; me = null;
      try { s.leave(r.code); } catch { /* yok */ }
      if (p.sid !== s.id) return; // başka bir bağlantıyla geri döndü
      p.sid = null;
      const drop = () => {
        if (p.sid || !r.players.has(p.pid)) return;
        r.players.delete(p.pid);
        if (!r.players.size) { rooms.delete(r.code); return; }
        if (r.host === p.pid) {
          const nh = [...r.players.values()].find((x) => x.sid);
          if (nh) { r.host = nh.pid; nsp.to(nh.sid).emit('host', { ck: r.started ? r.ck : null, started: r.started }); }
        } else { const hs = sidOf(r, r.host); if (hs) nsp.to(hs).emit('pleave', { pid: p.pid }); }
        push(r);
      };
      if (now) drop(); else { p.gone = setTimeout(drop, 25000); push(r); }
    }
  });

  // Unutulmuş odaları temizle
  const iv = setInterval(() => {
    const now = Date.now();
    for (const [code, r] of rooms) if (![...r.players.values()].some((p) => p.sid) && now - r.t > 60 * 60 * 1000) rooms.delete(code);
  }, 5 * 60 * 1000);
  iv.unref?.();
  return { rooms };
}
