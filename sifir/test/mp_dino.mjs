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

const H = await open('Host', { world: 'dino', diff: 1, hc: 0 });
await H.click('[data-m=mp]'); await sleep(500); await H.fill('#mpName', 'Host'); await H.click('[data-a=mpcreate]');
await H.waitForSelector('.code', { timeout: 20000 }); const code = (await H.textContent('.code')).trim(); log('room', code);
const C = [];
for (const n of ['Ali', 'Veli']) { const p = await open(n, {}); await p.click('[data-m=mp]'); await sleep(400); await p.fill('#mpName', n); await p.fill('#mpCode', code); await p.click('[data-a=mpjoin]'); C.push(p); await sleep(1500); }
await sleep(1500);
check((await H.ev("return d.NET.lobby && d.NET.lobby.players.length")) === 3, 'lobby has 3 players');
await H.click('[data-a=mpstart]');
check(await until(H, "d.ev('CS.on && CS.id===\"dino_intro\"')", 90000), 'dino intro started on host');
const cin = await Promise.all(C.map(p => until(p, "d.ev('CS.on && CS.id===\"dino_intro\"')", 60000))); check(cin.every(Boolean), 'clients got the dino intro: ' + cin);
await sleep(3000); await H.ev("d.ev('cineSkip()')"); await sleep(4000);
for (const p of C) if (await p.ev("return d.ev('CS.on')")) await p.ev("d.ev('cineSkip()')");
const st = await Promise.all([H, ...C].map(p => p.ev("return d.S.phase + '/' + d.P.zone + '/' + d.ev('CS.on') + '/' + d.ev('isDino()') + '/' + Math.round(d.P.x) + ',' + Math.round(d.P.z)")));
log('after intro', st.join(' | '));
check(st.every(s => s.startsWith('day/out/false/true')), 'everyone in the jungle, no cine');
// frames keep running on every machine
const t1 = await Promise.all([H, ...C].map(p => p.ev("return d.ev('T')"))); await sleep(5000); const t2 = await Promise.all([H, ...C].map(p => p.ev("return d.ev('T')")));
check(t2.every((v, i) => v > t1[i] + .1), 'game loop running everywhere: ' + t1.map((v, i) => (t2[i] - v).toFixed(1)).join(','));
for (const [i, p] of [H, ...C].entries()) await p.screenshot({ path: `${OUT}/d_intro${i}.png` });
// a raptor near Ali: Ali knocks it out with a club and tames it
const ax = await C[0].ev("return [d.P.x, d.P.z]");
const mid = await H.ev(`return d.ev("(()=>{ S.dspawnT=1e9; for (let k=0;k<60;k++){ const m=spawnDino((DKEY.velo||DKEY.raptor).i, ${ax[0]}+3+(k%8)*1.5, ${ax[1]}-4-Math.floor(k/8)*1.5); if (m) { m.state='graze'; m.t=999; return m.id; } } return 0; })()")`);
check(mid > 0, 'raptor spawned near Ali');
check(await until(C[0], `d.ev('MONS.some(m=>m.id===${mid})')`, 15000), 'Ali sees the raptor');
await C[0].ev(`d.ev("S.inv.w.club=1; P.w='club'")`);
for (let i = 0; i < 20; i++) { await C[0].ev(`d.ev("(()=>{ const m=MONS.find(m=>m.id===${mid}); if (m) hitMon(m, 22, P.x, P.z, P); })()")`); await sleep(250); if (await H.ev(`return d.ev("!!(MONS.find(m=>m.id===${mid})||{}).ko")`)) break; }
check(await H.ev(`return d.ev("!!(MONS.find(m=>m.id===${mid})||{}).ko")`), 'club knocked the raptor out (host)');
for (let i = 0; i < 8; i++) { await C[0].ev(`d.ev("hostDo('dfeed', { id: ${mid}, k: 'meat', n: 1 })")`); await sleep(200); }
check(await until(C[0], `d.ev("!!(MONS.find(m=>m.id===${mid})||{}).tamed")`, 15000), 'Ali sees the raptor tamed');
// a saddled tamed trex near Veli: Veli rides it
const vx = await C[1].ev("return [d.P.x, d.P.z]");
const tid = await H.ev(`return d.ev("(()=>{ for (let k=0;k<60;k++){ const m=spawnDino(DKEY.trex.i, ${vx[0]}+5+(k%8)*2, ${vx[1]}+(Math.floor(k/8))*2); if (m) { tameDone(m); m.saddle=1; return m.id; } } return 0; })()")`);
check(await until(C[1], `d.ev("!!(MONS.find(m=>m.id===${tid})||{}).saddle")`, 15000), 'Veli sees the saddled trex');
await C[1].ev(`d.ev("mountDino(MONS.find(m=>m.id===${tid}))")`); await sleep(2500);
const pv = await C[1].ev('return d.NET.pid');
check(await H.ev(`return d.ev("(MONS.find(m=>m.id===${tid})||{}).rider")`) === pv, 'host knows Veli rides the trex');
await C[1].ev("d.ev('INP.k.KeyW = true')"); await sleep(3000); await C[1].ev("d.ev('INP.k.KeyW = false')"); await sleep(1500);
const dv = await H.ev(`return d.ev("(()=>{ const m=MONS.find(m=>m.id===${tid}); const r=[...RP.values()].find(r=>r.pid==='${pv}'); return Math.hypot(m.x-r.x, m.z-r.z); })()")`);
check(dv < 2, 'ridden trex follows Veli on host (' + Number(dv).toFixed(2) + ')');
for (const [i, p] of [H, ...C].entries()) await p.screenshot({ path: `${OUT}/d_ride${i}.png` });
await C[1].ev("d.ev('dismount()')");
// Ali dies: respawn + bag, no zombie
await C[0].ev("d.ev('S.inv.wood += 10; P.hp = 1; die()')"); await sleep(4000);
const ad = await C[0].ev("return d.P.alive + '/' + d.P.zmb + '/' + Math.round(d.P.hp)");
check(ad.startsWith('true/0') || ad.startsWith('true/undefined'), 'Ali respawned as a human: ' + ad);
check(await until(H, "d.ev('(S.flags.bags||[]).length > 0')", 10000), 'death bag on host');
// sleep to the next day; everyone moves on, tamed survive
await H.ev("d.ev('S.clock = 21; dinoSleep()')"); await sleep(6000);
const days = await Promise.all([H, ...C].map(p => p.ev("return d.S.day + '/' + d.S.phase")));
check(days.every(x => x === '2/day'), 'day 2 everywhere: ' + days.join(' '));
check(await H.ev(`return d.ev("MONS.filter(m=>m.tamed&&m.alive).length")`) >= 2, 'tamed survived the night');
const t3 = await Promise.all([H, ...C].map(p => p.ev("return d.ev('T')"))); await sleep(4000); const t4 = await Promise.all([H, ...C].map(p => p.ev("return d.ev('T')")));
check(t4.every((v, i) => v > t3[i] + .1), 'still running after the night');
log('errors:', errs.length); for (const e of errs.slice(0, 30)) log(e);
log('FAILS:', fails.length, fails.join(' | '));
for (const b of browsers) await b.close();
process.exit(fails.length || errs.length ? 1 : 0);
