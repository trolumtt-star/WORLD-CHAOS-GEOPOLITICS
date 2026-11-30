// Sıfır Noktası derleyici: sifir/src/*.js + template.html -> tek dosya oyun.
//   node sifir/build.mjs           -> public/sifir-noktasi/index.html (Render bu adresi yayınlar)
//   node sifir/build.mjs --apk     -> sifir/app/www/ (APK için; socket.io istemcisi gömülü)
//   SERVER_URL=https://... ile APK'nın bağlanacağı sunucu değiştirilebilir.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const apk = process.argv.includes('--apk');
const debug = process.argv.includes('--debug');

const files = fs.readdirSync(path.join(HERE, 'src')).filter((f) => f.endsWith('.js')).sort();
let js = files.map((f) => fs.readFileSync(path.join(HERE, 'src', f), 'utf8')).join('\n');
if (debug) js += '\nwindow.__dbg={get S(){return S},P,NET,RP,ALLY:()=>ALLY,MONS:()=>MONS,CARS:()=>CARS,startDay,bunkerDoor,spawnMon,ending,openSummary,sleep,wake,toMarket,blast,shootRay,STR:()=>STRUCTS,startSiege,loadSnap,get CK(){return CKPT}};\n';
let html = fs.readFileSync(path.join(HERE, 'template.html'), 'utf8').replace('/*__JS__*/', () => '(function(){\n' + js + '\n})();');

if (apk) {
  const url = (process.env.SERVER_URL || 'https://world-chaos-geopolitics.onrender.com').trim().replace(/\/$/, '');
  const head = `<script>window.SN_SERVER=${JSON.stringify(url)};window.SN_APK=true;</script>\n<script src="socket.io.min.js"></script>\n`;
  html = html.replace('<script>\n(function(){', () => head + '<script>\n(function(){');
  const out = path.join(HERE, 'app', 'www');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'index.html'), html);
  const sio = path.join(ROOT, 'node_modules', 'socket.io', 'client-dist', 'socket.io.min.js');
  if (fs.existsSync(sio)) fs.copyFileSync(sio, path.join(out, 'socket.io.min.js'));
  else console.warn('Uyarı: socket.io istemcisi bulunamadı (önce npm install). Oyun sunucudan yüklemeyi deneyecek.');
  console.log(`✅ APK web dosyaları hazır: ${out} (sunucu: ${url})`);
} else {
  const out = path.join(ROOT, 'public', 'sifir-noktasi');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, debug ? 'debug.html' : 'index.html'), html);
  console.log(`✅ ${path.join(out, debug ? 'debug.html' : 'index.html')} (${(html.length / 1024).toFixed(0)} KB)`);
}
