// Room system test: named + password rooms, room list, sleeping worlds that can be woken up.
import { chromium } from 'playwright';
const URL = 'http://localhost:3000/sifir-noktasi/debug.html';
const log = (...a) => console.log('[rooms]', ...a);
const fails = []; const check = (ok, what) => { log(ok ? 'OK  ' : 'FAIL', what); if (!ok) fails.push(what); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'];
const errs = [], browsers = [];
async function open(name, pid) {
  const b = await chromium.launch({ args: ARGS }); browsers.push(b);
  const pg = await (await b.newContext({ viewport: { width: 640, height: 360 } })).newPage();
  pg.on('pageerror', e => errs.push(name + ' PE ' + String(e).slice(0, 300)));
  await pg.addInitScript(([n, p]) => { localStorage.clear(); localStorage.setItem('sn_set', JSON.stringify({ q: 0 })); localStorage.setItem('sn_name', n); localStorage.setItem('sn_pid', p); }, [name, pid]);
  await pg.goto(URL); await pg.waitForFunction(() => window.__dbg && document.querySelector('[data-m=mp]'), null, { timeout: 90000 }); await sleep(2000);
  pg.ev = (js) => pg.evaluate('(()=>{const d=__dbg;' + js + '})()');
  return pg;
}
async function until(pg, expr, ms = 30000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await pg.ev('return !!(' + expr + ')')) return true; } catch (e) { } await sleep(500); } return false; }
// A creates a locked room and plays to day 1
const A = await open('Ayse', 'pAyse');
await A.click('[data-m=mp]'); await sleep(1500);
await A.fill('#mpRoom', 'Test Sığınağı'); await A.fill('#mpPass', 'gizli1'); await A.click('[data-a=mpcreate]');
await A.waitForSelector('.code', { timeout: 20000 }); const code = (await A.textContent('.code')).trim(); log('room', code);
check((await A.textContent('.mp .kick')).includes('Test Sığınağı'), 'room has its name');
await A.click('[data-a=mpstart]'); await sleep(3000);
for (let i = 0; i < 20 && (await A.ev('return d.S.phase')) === 'intro'; i++) { await A.ev('d.skipIntro()'); await sleep(1000); }
await A.ev("d.P.x=0; d.P.z=-5; d.ALLY().forEach(a=>{a.inside=true;a.zone='bunker'}); d.S.count=.2");
check(await until(A, "d.S.phase==='day'", 90000), 'host reached day 1');
await A.ev("document.getElementById('panel').hidden=true; d.S.ui=null; d.S.inv.cash=777;");
// next day so a fresh checkpoint (with cash 777) reaches the server
await A.ev("d.openSummary()"); await sleep(800); const sb = await A.$('[data-a=sleep]'); if (sb) await sb.click();
for (let i = 0; i < 40 && (await A.ev('return d.S.day')) < 2; i++) { await sleep(1500); const w = await A.$('#panel button'); if (w && await w.isVisible()) await w.click().catch(() => { }); }
check(await until(A, 'd.S.day>=2', 90000), 'host slept to day 2'); await A.ev("document.getElementById('panel').hidden=true; d.S.ui=null;"); await sleep(3000);
// B sees the room in the list, locked; wrong password is refused, right one works
const B = await open('Bora', 'pBora');
await B.click('[data-m=mp]'); await sleep(4000);
const list = await B.ev("return JSON.stringify(d.NET.rooms)"); log('list', list);
check(/Test Sığınağı/.test(list) && /"locked":true/.test(list) && /"live":true/.test(list), 'B sees the live locked room');
await B.ev(`d.NET.needPass='${code}'; d.mpPanel()`); await sleep(500);
await B.fill('#rp_' + code, 'yanlis'); await B.click(`[data-a=mpjoinc][data-v="${code}"]`); await sleep(2500);
check(!(await B.ev('return d.NET.code')) && /yanlış/i.test(await B.ev('return d.NET.status')), 'wrong password refused');
await B.fill('#rp_' + code, 'gizli1'); await B.click(`[data-a=mpjoinc][data-v="${code}"]`);
check(await until(B, `d.NET.code==='${code}'`, 20000), 'right password accepted');
check(await until(B, "d.S.phase==='day'", 60000), 'B is in the running game');
// names are unique in a room: a second "Ayse" can't get in while Ayse is online
const X = await open('Ayse', 'pX'); await X.click('[data-m=mp]'); await sleep(4000);
const xjoin = async () => { await X.ev(`d.NET.needPass='${code}'; d.mpPanel()`); await sleep(500); await X.fill('#rp_' + code, 'gizli1'); await X.click(`[data-a=mpjoinc][data-v="${code}"]`); };
await xjoin(); await sleep(3000);
const jx = await X.ev('return d.NET.status'); log('dup name', jx);
check(/kullanılıyor/.test(jx || '') && !(await X.ev('return d.NET.code')), 'same name refused while that player is online');
// the founder leaves (Bora takes over), then comes back on a new device with the same name → gets the game back
await A.ev('d.NET.sock.emit("leave")');
check(await until(B, 'd.NET.host', 20000), 'Bora took over when the founder left');
await xjoin();
check(await until(X, `d.NET.code==='${code}'`, 20000), 'founder rejoined from a new device by name');
check(await until(B, '!d.NET.host', 40000), 'Bora handed the game back');
check(await until(X, 'd.NET.host', 30000), 'founder is host again');
const AH = X;
// fresh checkpoint with known cash, then everyone leaves → the room sleeps
await until(AH, "d.S.phase==='day'", 60000); await AH.ev("d.S.inv.cash=777; d.NET.sock.emit('ck', d.snapshot())"); const dayA = await AH.ev('return d.S.day'); await sleep(2000);
await AH.ev('d.NET.sock.emit("leave")'); await B.ev('d.NET.sock.emit("leave")'); await sleep(3000);
for (const b of browsers) await b.close(); browsers.length = 0;
const C = await open('Cem', 'pCem');
await C.click('[data-m=mp]'); await sleep(4000);
const list2 = await C.ev("return JSON.stringify(d.NET.rooms)"); log('list2', list2);
check(/Test Sığınağı/.test(list2) && /"live":false/.test(list2), 'room is listed as sleeping');
await C.ev(`d.NET.sock.emit('join', { code: '${code}', pid: 'pBad', name: 'amk', pass: 'gizli1' }, r => window.__bad = r)`); await sleep(1500);
check(/kullanılamaz/.test(await C.ev('return window.__bad && window.__bad.err') || ''), 'offensive name refused by the server');
// Ayse (owner, returning) wakes it up without typing the password and continues from day 2 with 777₺
const A2 = await open('Ayse', 'pAyse');
await A2.click('[data-m=mp]'); await sleep(4000);
await A2.click(`[data-a=mpjoinc][data-v="${code}"]`);
check(await until(A2, "d.S.phase==='day' && d.NET.host", 60000), 'owner woke the sleeping world as host');
check((await A2.ev('return d.S.day')) === dayA && (await A2.ev('return d.S.inv.cash')) === 777, 'world resumed from save (day ' + (await A2.ev('return d.S.day')) + ', cash ' + (await A2.ev('return d.S.inv.cash')) + ')');
// owner can't delete while inside; after leaving, deletes it
await A2.ev('d.NET.sock.emit("leave")'); await sleep(2000);
await C.ev(`d.NET.sock.emit('del', { code: '${code}', pid: 'pCem' }, r => window.__del1 = r)`); await sleep(1500);
check(!(await C.ev('return window.__del1 && window.__del1.ok')), 'non-owner cannot delete');
await A2.ev(`d.NET.sock.emit('del', { code: '${code}', pid: 'pAyse' }, r => window.__del2 = r)`); await sleep(1500);
check(await A2.ev('return window.__del2 && window.__del2.ok'), 'owner deleted the room');
log('errors:', errs.length); for (const e of errs.slice(0, 20)) log(e);
log('FAILS:', fails.length, fails.join(' | '));
for (const b of browsers) await b.close();
process.exit(fails.length || errs.length ? 1 : 0);
