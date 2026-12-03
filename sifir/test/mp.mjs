// Multiplayer smoke test: real server + 3 headless browsers (host + 2 clients).
// Run in CI: node server/index.js & node sifir/test/mp.mjs
import { chromium } from 'playwright';
import fs from 'fs';
const URL = 'http://localhost:3000/sifir-noktasi/debug.html';
const OUT = 'mp-shots'; fs.mkdirSync(OUT, { recursive: true });
const log = (...a) => console.log('[mp]', ...a);
const fails = []; const check = (ok, what) => { log(ok ? 'OK  ' : 'FAIL', what); if (!ok) fails.push(what); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
// CI machines run three software-rendered games at a few fps: poll instead of fixed waits
async function until(pg, expr, ms = 30000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await pg.ev('return !!(' + expr + ')')) return true; } catch (e) { } await sleep(500); } return false; }
// one browser per player so every game loop keeps running at full speed (no background-tab throttling)
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'];
const browsers = [];
const errs = [];
async function open(name, ng) {
  const browser = await chromium.launch({ args: ARGS }); browsers.push(browser);
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 }, permissions: ['microphone'] });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(name + ' PE ' + String(e).slice(0, 300)));
  pg.on('console', m => { if (m.type() === 'error' && !/favicon|fonts|404/.test(m.text())) errs.push(name + ' CE ' + m.text().slice(0, 200)); });
  await pg.addInitScript(([n, g]) => { localStorage.clear(); localStorage.setItem('sn_set', JSON.stringify({ q: 0, name: n, ng: g })); }, [name, ng]);
  await pg.goto(URL); await pg.waitForFunction(() => window.__dbg && document.querySelector('[data-m=mp]'), null, { timeout: 90000 }); await sleep(2500);
  pg.ev = (js) => pg.evaluate('(()=>{const d=__dbg;' + js + '})()');
  return pg;
}
const H = await open('Host', { diff: 1, hc: 0, traitor: 1, melee: 0, nolight: 0, halffood: 0 });
await H.click('[data-m=mp]'); await sleep(500); await H.fill('#mpName', 'Host'); await H.click('[data-a=mpcreate]');
await H.waitForSelector('.code', { timeout: 20000 }); const code = (await H.textContent('.code')).trim(); log('room', code);
const C = [];
for (const n of ['Ali', 'Veli']) { const p = await open(n, {}); await p.click('[data-m=mp]'); await sleep(400); await p.fill('#mpName', n); await p.fill('#mpCode', code); await p.click('[data-a=mpjoin]'); C.push(p); await sleep(1500); }
await sleep(1500);
check((await H.ev("return d.NET.lobby && d.NET.lobby.players.length")) === 3, 'lobby has 3 players');
await H.click('[data-a=mpstart]'); await sleep(4000);
for (let i = 0; i < 20 && (await H.ev('return d.S.phase')) === 'intro'; i++) { await H.ev('d.skipIntro()'); await sleep(1000); }
log('phases after skip', (await Promise.all([H, ...C].map(p => p.ev('return d.S.phase')))).join(','));
// fast-forward the 60 s scramble: everybody into the bunker
for (const p of [H, ...C]) await p.ev("d.P.x=0; d.P.z=-5;");
await H.ev("d.ALLY().forEach(a=>{a.inside=true;a.zone='bunker'}); d.S.count=.2");
for (let i = 0; i < 60; i++) { await sleep(1000); const ph = await Promise.all([H, ...C].map(p => p.ev('return d.S.phase'))); if (ph.every(x => x === 'day')) break; }
const phases = await Promise.all([H, ...C].map(p => p.ev('return d.S.phase + "/" + d.P.zone')));
check(phases.every(x => x.startsWith('day')), 'everyone reached day: ' + phases.join(' '));
for (const p of [H, ...C]) await p.ev("document.getElementById('panel').hidden=true; d.S.ui=null;");
const pids = await Promise.all([H, ...C].map(p => p.ev('return d.NET.pid')));
// traitor: exactly one of the three is secretly infected (assigned ~4 s after start)
await sleep(4000);
const tr = await Promise.all([H, ...C].map(p => p.ev('return !!d.P.traitor')));
check(tr.filter(Boolean).length === 1, 'exactly one traitor: ' + tr.join(','));
for (const p of [H, ...C]) await p.ev("document.getElementById('panel').hidden=true; d.S.ui=null;");
// go outside
await H.ev("d.S.day=12; d.S.clock=12;");
await sleep(1500);
for (const p of [H, ...C]) await p.ev("document.getElementById('panel').hidden=true; d.S.ui=null; d.bunkerDoor()");
for (const p of [H, ...C]) { if (!(await until(p, "d.P.zone==='out'", 40000))) { await p.ev("d.S.ui=null; d.bunkerDoor()"); await until(p, "d.P.zone==='out'", 40000); } }
// the first trip outside plays a cutscene for everyone; the host skips it for all
check(await H.ev("return d.ev('CS.id') === 'exit' || d.S.flags.exitCine === 1"), 'first exit cutscene started');
await H.ev("d.ev('cineSkip()'); for (const k of ['stalker','crawler','screamer','brute','helper','butcher','jumper']) d.S.flags['seen_'+k]=1;"); await sleep(2000);
check((await Promise.all(C.map(p => p.ev("return d.ev('CS.on')")))).every(v => v === false), 'clients left the cutscene when the host skipped');
for (const [i, p] of [H, ...C].entries()) await p.ev(`d.P.x=${40 + i * 2}; d.P.z=22; d.P.yaw=Math.PI/2; d.P.hp=100;`);
await H.ev("d.MONS().length=0; d.S.spawnT=1e9;");
await sleep(2500);
const zones = await Promise.all([H, ...C].map(p => p.ev('return d.P.zone')));
check(zones.every(z => z === 'out'), 'everyone outside: ' + zones.join(','));
const seen = await H.ev(`return [...d.RP.values()].map(r=>r.name+':'+Math.round(r.x)+','+Math.round(r.z)+':'+r.zone).join(' ')`);
log('host sees', seen); check(/Ali:42,22:out/.test(seen) && /Veli:44,22:out/.test(seen), 'host sees client positions');
// client kills a monster spawned by the host
await H.ev("window.__m = d.spawnMon('stalker', 30, 22); __m.state='idle';"); await sleep(2500);
await C[0].ev("const m=d.MONS().find(x=>x.alive); if(m){ const ox=d.P.x, oy=1.6, oz=d.P.z; const dx=m.x-ox, dz=m.z-oz, dy=1.2-oy, l=Math.hypot(dx,dy,dz); d.shootRay(ox,oy,oz,dx/l,dy/l,dz/l,500,80,d.P,false); }");
await sleep(2500);
check(await until(H, '!__m.alive'), 'client shot killed host monster');
// downed + revive
await C[0].ev("d.hurtPlayer(500)"); await sleep(2000);
check(await until(H, `d.RP.get('${pids[1]}').down`), 'host sees Ali downed');
check(await until(C[1], `d.RP.get('${pids[1]}').down`), 'Veli sees Ali downed');
await C[1].ev(`d.hostDo('rev', { pid: '${pids[1]}', by: 'Veli' })`); await sleep(2500);
check(await until(C[0], '!d.P.down'), 'Ali revived by Veli');
// bleed out → zombie player
await C[0].ev("d.hurtPlayer(500)"); await until(C[0], 'd.P.down'); await C[0].ev("d.P.downT=.05"); await until(C[0], 'd.P.zmb===1 && !d.P.zdead', 90000); await C[0].ev('d.P.hp=170');
check((await C[0].ev('return d.P.zmb')) === 1, 'Ali rose as a zombie');
check(await until(H, `d.RP.get('${pids[1]}').zmb`), 'host sees Ali as zombie');
await C[0].ev('d.P.x=36; d.P.z=22;');
for (let i = 0; i < 8; i++) { await sleep(500); log('ali t' + i, await C[0].ev("return JSON.stringify({hp:d.P.hp, zd:d.P.zdead, zmb:d.P.zmb, al:d.P.alive, dn:d.P.down, x:Math.round(d.P.x), z:Math.round(d.P.z), zone:d.P.zone, ph:d.S.phase})")); }
const zhp = await C[0].ev('return d.P.hp');
await H.ev(`const r=d.RP.get('${pids[1]}'); const ox=d.P.x, oy=1.6, oz=d.P.z; const dx=r.x-ox, dz=r.z-oz, dy=1.2-oy, l=Math.hypot(dx,dy,dz); d.shootRay(ox,oy,oz,dx/l,dy/l,dz/l,40,80,d.P,false);`);
for (let i = 0; i < 6; i++) { await sleep(400); log('ali after shot', await C[0].ev("return JSON.stringify({hp:d.P.hp, zd:d.P.zdead})"), 'host sees', await H.ev(`const r=d.RP.get('${pids[1]}'); return [Math.round(r.x),Math.round(r.z),r.zmb,r.hd]`)); }
await until(C[0], 'd.P.hp < 170');
check((await C[0].ev('return d.P.hp')) < zhp, 'host bullet hurts zombie Ali (' + zhp + ' → ' + (await C[0].ev('return d.P.hp')) + ')');
// zombie attacks Veli
const vhp = await C[1].ev('return d.P.hp');
await C[0].ev(`d.P.x=${44 + 1.2}; d.P.z=22; d.P.yaw=Math.PI/2;`); await sleep(1500); await C[0].ev('d.INP.firePressed=true;'); await sleep(1500);
log('claw dbg', await C[0].ev("return JSON.stringify({zmb:d.P.zmb, zd:d.P.zdead, zcd:d.P.zcd, ui:d.S.ui, x:d.P.x, rp:[...d.RP.values()].map(r=>[r.name,Math.round(r.x*10)/10,r.zone,r.alive,!!r.zmb,!!r.hd])})"), 'veli', await C[1].ev('return [d.P.hp, d.P.down, d.P.x]'));
check(await until(C[1], 'd.P.hp < ' + vhp + ' || d.P.down'), 'zombie Ali clawed Veli');
// strangers sync to clients
await C[1].ev('d.P.hp=100; d.P.down=false;');
await H.ev("d.S.sgT=0; d.STRANGERS.length=0;"); await sleep(4000);
const sgH = await H.ev('return d.STRANGERS.length'), sgC = await C[1].ev('return d.STRANGERS.length');
check(sgH >= 1 && sgC === sgH, 'stranger synced to client (' + sgH + '/' + sgC + ')');
// quest accepted by a client
await C[1].ev("d.hostDo('qacc', { i: 0 })"); await sleep(2500);
check(!!(await H.ev('return d.S.flags.q')) && !!(await C[1].ev('return d.S.flags.q')), 'client accepted quest, host+client see it');
// flare from a client reaches host
await C[1].ev("d.S.inv.flares=2; d.throwFlare()"); await sleep(1500);
check(await until(H, 'd.FLARES.length >= 1'), 'client flare simulated on host');
// dog tamed by a client
await H.ev("d.MONS().length=0; d.S.day=12; d.S.flags.dogDead=0; d.DOG=null; d.dogSpawnHost();"); await sleep(1500); log('dog host', await H.ev('return JSON.stringify(d.DOG)'));
await C[1].ev(`d.hostDo('dogtame', { pid: '${pids[2]}' })`); await sleep(2500);
check(await until(C[1], "d.DOG && d.DOG.st === 'follow'"), 'dog tamed by client and synced');
// walkie-talkie voice (fake microphone)
for (const p of [C[1], H]) await p.ev("d.S.inv.walkie=1");
await H.ev("d.S.inv.walkie=1"); await sleep(1500);
await H.ev("d.P.x=200; d.P.z=-100;");
await C[1].ev("d.toggleMic(true)"); await sleep(1500); await C[1].ev("d.radioPTT(true)"); await sleep(4000);
const rx = await H.ev(`return [...d.VC.speakers.keys()].join(',')`);
const rtc = await H.ev(`const p=d.RTC.peers.get('${pids[2]}'); const r=d.RP.get('${pids[2]}'); return JSON.stringify({ up: !!(p&&p.up), lvl: p?+p.lvl.toFixed(3):0, vol: p&&p.el?+p.el.volume.toFixed(2):-1, vr: !!(r&&r.vr), peers: d.RTC.peers.size })`);
log('host speakers', rx, 'rtc', rtc);
check(/"up":true/.test(rtc), 'direct WebRTC voice link host <-> Veli');
const stats = async () => JSON.parse(await H.evaluate(`(async()=>{const p=__dbg.RTC.peers.get('${pids[2]}'); if(!p) return '{}'; let o={}; (await p.pc.getStats()).forEach(s=>{ if(s.type==='inbound-rtp'&&s.kind==='audio') o={b:s.bytesReceived,e:s.totalAudioEnergy||0,lvl:s.audioLevel||0,codec:s.codecId}; }); return JSON.stringify(o)})()`));
const s1 = await stats(); await sleep(3000); const s2 = await stats(); log('rtc stats', JSON.stringify(s1), JSON.stringify(s2));
check(s2.b > s1.b && s2.e > s1.e, 'host hears Veli\'s microphone over WebRTC (audio flowing)');
check(rx.includes(pids[2] + 'r') || (/"vr":true/.test(rtc) && JSON.parse(rtc).vol > 0.5), 'host received Veli over the radio');
await C[1].ev("d.radioPTT(false)");
// vote out Veli (2 of 3 votes)
await H.ev(`d.hostDo('vote', { v: '${pids[2]}' })`); await C[0].ev(`d.hostDo('vote', { v: '${pids[2]}' })`); await sleep(2500);
check(await until(C[1], 'd.P.exiled > 0'), 'Veli voted out (exiled)');
for (const [i, p] of [H, ...C].entries()) await p.screenshot({ path: `${OUT}/p${i}.png` });
// text chat: everyone sees it, swear words are starred
await C[0].ev("d.ev('chatOpen()'); document.getElementById('chatin').value = 'selam ekip amk'; d.ev('chatSend()')"); await sleep(2500);
const hl = await H.ev("return JSON.stringify(d.ev('CHAT.log'))"); log('chat', hl);
check(/selam ekip \*\*\*/.test(hl) && !/amk/.test(hl), 'host got the chat message, swear word starred');
log('errors:', errs.length); for (const e of errs.slice(0, 30)) log(e);
log('FAILS:', fails.length, fails.join(' | '));
for (const b of browsers) await b.close();
process.exit(fails.length || errs.length ? 1 : 0);
