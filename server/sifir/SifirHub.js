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
import { createHash } from 'crypto';
import { gzipSync, gunzipSync } from 'zlib';
import { badName, censor } from './badname.js';

const CODE_CH = 'ABCDEFGHJKLMNPRSTUVYZ23456789';
const hashPass = (p) => (p ? createHash('sha256').update('sn:' + p).digest('hex') : '');
const cleanRoom = (s) => String(s ?? '').replace(/[<>&"'`]/g, '').trim().slice(0, 24);

/* ---------- kalıcı odalar: World Chaos ile aynı Supabase (ek paket yok, fetch ile) ----------
 * Tablo: sifir_rooms (code, name, owner_name, owner_pid, pass, started, day, names, ck_gz, updated_at)
 * SUPABASE_URL + SUPABASE_SECRET_KEY yoksa odalar sadece sunucu açıkken bellekte yaşar. */
const SB_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SB_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const db = {
  on: !!(SB_URL && SB_KEY),
  async req(path, opts = {}) {
    const res = await fetch(`${SB_URL}/rest/v1/${path}`, { ...opts, headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
    if (!res.ok) throw new Error(`Supabase ${res.status}: ${(await res.text()).slice(0, 160)}`);
    const t = await res.text(); return t ? JSON.parse(t) : null;
  },
  save(r) {
    if (!this.on || !r.started) return Promise.resolve();
    const row = { code: r.code, name: r.name, owner_name: r.owner, owner_pid: r.ownerPid, pass: r.pass, started: true, day: r.day || 1, names: [...new Set(r.known.values())].join(', ').slice(0, 200), ck_gz: r.ck ? gzipSync(Buffer.from(r.ck)).toString('base64') : null, updated_at: new Date().toISOString() };
    return this.req('sifir_rooms?on_conflict=code', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) }).catch((e) => console.error('[sifir kayıt]', e.message));
  },
  list() { return this.on ? this.req('sifir_rooms?select=code,name,owner_name,owner_pid,pass,day,names,updated_at&order=updated_at.desc&limit=40').catch(() => []) : Promise.resolve([]); },
  async load(code) { if (!this.on) return null; const rows = await this.req(`sifir_rooms?code=eq.${encodeURIComponent(code)}&select=*&limit=1`).catch(() => null); return rows && rows[0] || null; },
  remove(code) { return this.on ? this.req(`sifir_rooms?code=eq.${encodeURIComponent(code)}`, { method: 'DELETE' }).catch(() => { }) : Promise.resolve(); },
  prune() { return this.on ? this.req(`sifir_rooms?updated_at=lt.${new Date(Date.now() - 60 * 864e5).toISOString()}`, { method: 'DELETE' }).catch(() => { }) : Promise.resolve(); }
};
if (db.on) { console.log('[sifir] oda kaydı AÇIK (Supabase)'); db.prune(); } else console.log('[sifir] Supabase yok: odalar sadece bellekte');
const MAX_PLAYERS = 10;
const clean = (s) => String(s ?? '').replace(/[<>&"'`]/g, '').trim().slice(0, 16) || 'Oyuncu';
const clampInt = (v, a, b, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };

export function attachSifir(io) {
  const nsp = io.of('/sn');
  const rooms = new Map();
  const mkCode = () => { let c; do { c = Array.from({ length: 5 }, () => CODE_CH[Math.floor(Math.random() * CODE_CH.length)]).join(''); } while (rooms.has(c)); return c; };
  const list = (r) => [...r.players.values()].map((p) => ({ pid: p.pid, name: p.name, slot: p.slot, host: p.pid === r.host, on: !!p.sid }));
  const nkey = (n) => String(n || '').toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();
  // hand the running game from the current host to the founder: the old host sends a fresh save first
  const handover = (r, to) => {
    const hs = sidOf(r, r.host); if (!hs || r.host === to || !r.players.get(to)?.sid) return;
    r.hand = to; nsp.to(hs).emit('handover');
    clearTimeout(r.handT); r.handT = setTimeout(() => finishHand(r), 5000);
  };
  const finishHand = (r) => {
    const to = r.hand; r.hand = null; clearTimeout(r.handT); if (!to) return;
    const tp = r.players.get(to); if (!tp?.sid) return;
    const from = r.players.get(r.host); r.host = to;
    nsp.to(tp.sid).emit('host', { ck: r.started ? r.ck : null, started: r.started, owner: 1 });
    if (from?.sid) { nsp.to(from.sid).emit('unhost'); nsp.to(tp.sid).emit('pjoin', { pid: from.pid, name: from.name, slot: from.slot }); }
    push(r);
  };
  const push = (r) => nsp.to(r.code).emit('lobby', { code: r.code, name: r.name, locked: !!r.pass, players: list(r), started: r.started, ai: r.ai });
  const mkRoom = (o) => ({ code: o.code, name: o.name, pass: o.pass || '', owner: o.owner || '', ownerPid: o.ownerPid || '', host: null, players: new Map(), known: new Map(o.known || []), started: !!o.started, ai: o.ai ?? 1, ck: o.ck || null, day: o.day || 1, t: Date.now(), sleep: o.sleep || 0 });
  const online = (r) => [...r.players.values()].filter((p) => p.sid).length;
  // a room that loses its last player goes to sleep (kept, listed, resumable) instead of disappearing
  const sleepRoom = (r) => { r.host = null; r.players.clear(); if (!r.started) { rooms.delete(r.code); return; } r.sleep = Date.now(); db.save(r); };
  async function getRoom(code) {
    if (rooms.has(code)) return rooms.get(code);
    const row = await db.load(code); if (!row) return null;
    let ck = null; try { ck = row.ck_gz ? gunzipSync(Buffer.from(row.ck_gz, 'base64')).toString() : null; } catch { ck = null; }
    const r = mkRoom({ code: row.code, name: row.name, pass: row.pass, owner: row.owner_name, ownerPid: row.owner_pid, started: true, ck, day: row.day, sleep: Date.now(), known: (row.names || '').split(', ').filter(Boolean).map((n, i) => ['old' + i, n]) });
    if (!rooms.has(code)) rooms.set(code, r);
    return rooms.get(code);
  }
  const sidOf = (r, pid) => r.players.get(pid)?.sid;

  nsp.on('connection', (s) => {
    let room = null, me = null, vWin = 0, vN = 0;
    const bind = (r, p) => { room = r; me = p; p.sid = s.id; clearTimeout(p.gone); p.gone = null; s.join(r.code); r.t = Date.now(); };

    s.on('list', async (_d, cb) => {
      if (typeof cb !== 'function') return;
      const live = [...rooms.values()].map((r) => ({ code: r.code, name: r.name, owner: r.owner, mine: r.ownerPid === String(_d?.pid || ''), locked: !!r.pass, players: online(r), max: MAX_PLAYERS, started: r.started, day: r.day, live: online(r) > 0, names: [...r.known.values()].slice(0, 6).join(', ') }));
      const saved = (await db.list()).filter((w) => !rooms.has(w.code)).map((w) => ({ code: w.code, name: w.name, owner: w.owner_name, mine: w.owner_pid === String(_d?.pid || ''), locked: !!w.pass, players: 0, max: MAX_PLAYERS, started: true, day: w.day, live: false, names: w.names || '' }));
      cb({ ok: true, persistent: db.on, rooms: [...live.sort((a, b) => b.players - a.players || b.day - a.day), ...saved].slice(0, 50) });
    });
    s.on('del', async (d, cb) => {
      const code = String(d?.code || '').toUpperCase().trim(), pid = String(d?.pid || '');
      const r = rooms.get(code) || await getRoom(code);
      if (!r) return typeof cb === 'function' && cb({ ok: false, err: 'Oda bulunamadı.' });
      if (r.ownerPid !== pid) return typeof cb === 'function' && cb({ ok: false, err: 'Sadece odayı kuran silebilir.' });
      if (online(r)) return typeof cb === 'function' && cb({ ok: false, err: 'Odada oyuncu varken silinemez.' });
      rooms.delete(code); await db.remove(code); if (typeof cb === 'function') cb({ ok: true });
    });
    s.on('create', (d, cb) => {
      if (typeof cb !== 'function') return;
      if (room) leave(true);
      if (rooms.size > 200) return cb({ ok: false, err: 'Sunucu dolu, biraz sonra dene.' });
      if (badName(d?.name)) return cb({ ok: false, err: 'Bu isim kullanılamaz: küfür, +18 ya da hakaret içeren isimler yasak.' });
      if (badName(d?.room)) return cb({ ok: false, err: 'Bu oda adı kullanılamaz: küfür, +18 ya da hakaret içeren adlar yasak.' });
      const p = { pid: String(d?.pid || s.id).slice(0, 40), name: clean(d?.name), slot: 0 };
      const r = mkRoom({ code: mkCode(), name: cleanRoom(d?.room) || p.name + ' sığınağı', pass: hashPass(String(d?.pass || '').slice(0, 32)), owner: p.name, ownerPid: p.pid, ai: clampInt(d?.ai, 0, 5, 1) });
      r.host = p.pid; r.players.set(p.pid, p); r.known.set(p.pid, p.name); rooms.set(r.code, r); bind(r, p);
      cb({ ok: true, code: r.code, pid: p.pid, host: true, slot: 0 });
      push(r);
    });

    s.on('join', async (d, cb) => {
      if (typeof cb !== 'function') return;
      const r = await getRoom(String(d?.code || '').toUpperCase().trim());
      if (!r) return cb({ ok: false, err: 'Bu kodla bir oda yok.' });
      const pid = String(d?.pid || s.id).slice(0, 40);
      // returning players and the owner don't need the password again
      if (r.pass && !r.known.has(pid) && r.ownerPid !== pid && hashPass(String(d?.pass || '').slice(0, 32)) !== r.pass) return cb({ ok: false, needPass: true, err: d?.pass ? 'Şifre yanlış.' : 'Bu oda şifreli.' });
      // a name is unique in a room: same name online = refused; same name gone = that person coming back
      if (badName(d?.name)) return cb({ ok: false, err: 'Bu isim kullanılamaz: küfür, +18 ya da hakaret içeren isimler yasak.' });
      const name = clean(d?.name), key = nkey(name);
      const clash = [...r.players.values()].find((x) => x.pid !== pid && nkey(x.name) === key);
      if (clash) {
        if (clash.sid) return cb({ ok: false, err: `"${name}" adı bu odada kullanılıyor. Başka bir isim seç.` });
        clearTimeout(clash.gone); r.players.delete(clash.pid); if (r.host === clash.pid) r.host = null;
      }
      // the founder is whoever carries the founder's name
      const isOwner = nkey(r.owner) === key;
      if (isOwner && r.ownerPid !== pid) { r.ownerPid = pid; db.save(r); }
      // waking a sleeping world: the first one in hosts it from the last save
      if (!online(r)) { r.host = null; r.sleep = 0; }
      let p = r.players.get(pid);
      if (!p) {
        if (r.players.size >= MAX_PLAYERS) return cb({ ok: false, err: 'Oda dolu (en fazla 10 kişi).' });
        const used = new Set([...r.players.values()].map((x) => x.slot));
        let slot = 0; while (used.has(slot)) slot++;
        p = { pid, name, slot };
        r.players.set(pid, p);
      }
      if (room && room !== r) leave(true);
      if (!r.host || !r.players.get(r.host)?.sid) r.host = pid;
      r.known.set(pid, p.name);
      bind(r, p);
      cb({ ok: true, code: r.code, pid, host: r.host === pid, started: r.started, slot: p.slot, ck: r.started ? r.ck : null });
      push(r);
      if (r.started && r.host !== pid) { const hs = sidOf(r, r.host); if (hs) nsp.to(hs).emit('pjoin', { pid, name: p.name, slot: p.slot }); }
      // the founder came back: the running game is handed over to them
      if (isOwner && r.host !== pid) {
        if (!r.started) { r.host = pid; push(r); }
        else setTimeout(() => handover(r, pid), 2500);
      }
    });
    s.on('handed', (ck) => { if (room && me.pid === room.host && room.hand) { if (typeof ck === 'string' && ck.length < 900000) { room.ck = ck; const m = /"day":(\d+)/.exec(ck); if (m) room.day = +m[1]; } finishHand(room); } });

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
    // yazılı sohbet: herkes görür, küfürler yıldızlanır, flood sınırı var
    let cWin = 0, cN = 0;
    s.on('chat', (t) => {
      if (!room || !me || typeof t !== 'string') return;
      const now = Date.now(); if (now - cWin > 10000) { cWin = now; cN = 0; }
      if (++cN > 8) { s.emit('chat', { sys: 1, t: 'Çok hızlı yazıyorsun, biraz bekle.' }); return; }
      const msg = censor(t.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 140)); if (!msg) return;
      nsp.to(room.code).emit('chat', { pid: me.pid, n: me.name, t: msg });
    });
    s.on('voice', (a) => {
      let r = 0; if (a && typeof a === 'object') { r = a.r ? 1 : 0; a = a.a; }
      if (!room || typeof a !== 'string' || a.length > 4000) return;
      const now = Date.now(); if (now - vWin > 1000) { vWin = now; vN = 0; } if (++vN > 25) return;
      s.to(room.code).emit('voice', { pid: me.pid, a, r });
    });
    // WebRTC sesli sohbet için eşleştirme mesajları (teklif/cevap/aday) tek bir oyuncuya iletilir
    s.on('rtc', (d) => {
      if (!room || !d || typeof d.to !== 'string' || !d.d) return;
      if (JSON.stringify(d.d).length > 16000) return;
      const sid = sidOf(room, d.to); if (sid) nsp.to(sid).emit('rtc', { from: me.pid, d: d.d });
    });
    s.on('ck', (d) => { if (room && me.pid === room.host && typeof d === 'string' && d.length < 900000) { room.ck = d; const m = /"day":(\d+)/.exec(d); if (m) room.day = +m[1]; db.save(room); } });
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
        if (!r.players.size) { sleepRoom(r); return; }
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
    for (const [code, r] of rooms) {
      if (online(r)) continue;
      // saved in the database → free the memory after 20 min; without a database keep it a week
      if (r.started ? now - (r.sleep || r.t) > (db.on ? 20 * 60e3 : 7 * 864e5) : now - r.t > 60 * 60e3) rooms.delete(code);
    }
  }, 5 * 60 * 1000);
  iv.unref?.();
  return { rooms, saveAll: () => Promise.all([...rooms.values()].map((r) => db.save(r))) };
}
