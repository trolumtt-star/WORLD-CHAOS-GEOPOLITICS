// Sıfır Noktası derleyici: sifir/src/*.js -> public/sifir-noktasi/game.js (ES modülü, Three.js)
//   node sifir/build.mjs           -> public/sifir-noktasi/ (Render bu klasörü yayınlar)
//   node sifir/build.mjs --apk     -> sifir/app/www/ (APK için; socket.io istemcisi gömülü)
//   node sifir/build.mjs --debug   -> test kancalarıyla (window.__dbg)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const PUB = path.join(ROOT, 'public', 'sifir-noktasi');
const apk = process.argv.includes('--apk');
const debug = process.argv.includes('--debug');

const files = fs.readdirSync(path.join(HERE, 'src')).filter((f) => f.endsWith('.js')).sort();
let js = files.map((f) => `// ---- ${f}\n` + fs.readFileSync(path.join(HERE, 'src', f), 'utf8')).join('\n');
js += '\nboot();\n';
if (debug) js += '\nwindow.__dbg={ev:s=>eval(s),get S(){return S},P,NET,RP,ALLY:()=>ALLY,MONS:()=>MONS,CARS:()=>CARS,startDay,bunkerDoor,spawnMon,ending,openSummary,snapshot,RTC,toggleMic,mpPanel,mpRefresh,mpJoin,sleep,wake,toMarket,blast,shootRay,STR:()=>STRUCTS,startSiege,loadSnap,get CK(){return CKPT},THREE,get scene(){return scene},QUALS,setupPost,get renderer(){return renderer},CHARS,get PROMPT(){return PROMPT},LOOTS,loot,HOUSE_CH,AU,BUILD,placeBuild,collide,STRANGERS,FLARES,goDown,reviveMe,throwFlare,toggleNV,cctvToggle,questAccept,questBoard,upgradePanel,hostDo,hurtPlayer,get RADIO(){return RADIO},HIDES,hideIn,BDOORS,blocked,COLQ:(x0,z0,x1,z1)=>{const o=[];colQuery(x0,z0,x1,z1,o);return o.slice()},skipIntro,VC,radioPTT,toggleMic,get MYNAME(){return MYNAME},unhide,get DOG(){return DOG},set DOG(v){DOG=v},dogSpawnHost,becomeZombie,PHOTO,photoToggle,newGamePanel,recordsPanel,unlock,SEASON,WX_SNOW,WX_WET,MODELS,RIG,Char,charFor,traitorPanel,votePanel,becomeTraitor,lightFire,nearestCar,carUpgrade,updateBuild,INP,pauseMenu,get chaseOn(){return chaseOn}};\n';
const V = Date.now().toString(36);
let html = fs.readFileSync(path.join(HERE, 'template.html'), 'utf8').replace('__V__', V);

const out = apk ? path.join(HERE, 'app', 'www') : PUB;
if (apk) {
  const url = (process.env.SERVER_URL || 'https://world-chaos-geopolitics.onrender.com').trim().replace(/\/$/, '');
  html = html.replace('<!--__EXTRA__-->', `<script>window.SN_SERVER=${JSON.stringify(url)};window.SN_APK=true;</script>\n<script src="socket.io.min.js"></script>`);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  fs.cpSync(path.join(PUB, 'vendor'), path.join(out, 'vendor'), { recursive: true });
  fs.cpSync(path.join(PUB, 'assets'), path.join(out, 'assets'), { recursive: true });
  const sio = path.join(ROOT, 'node_modules', 'socket.io', 'client-dist', 'socket.io.min.js');
  if (fs.existsSync(sio)) fs.copyFileSync(sio, path.join(out, 'socket.io.min.js'));
  else console.warn('Uyarı: socket.io istemcisi bulunamadı (önce npm install).');
} else html = html.replace('</head>', '<link rel="manifest" href="manifest.webmanifest">\n</head>').replace('<!--__EXTRA__-->', `<script>if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));</script>`);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, debug ? 'debug.html' : 'index.html'), debug ? html.replace('./game.js', './game.debug.js') : html);
fs.writeFileSync(path.join(out, debug ? 'game.debug.js' : 'game.js'), js);
console.log(`✅ ${out} (${(js.length / 1024).toFixed(0)} KB oyun kodu)`);
