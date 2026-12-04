/* ================= SETTINGS ================= */
const IS_TOUCH = (window.matchMedia && matchMedia('(pointer:coarse)').matches) || ('ontouchstart' in window);
const SET = { q: IS_TOUCH ? 1 : 2, team: 4, voice: true, mic: false, sens: 1, vol: .9, mus: .8 };
try { Object.assign(SET, JSON.parse(localStorage.getItem('sn_set') || '{}')); } catch (e) { }
const saveSet = () => { try { localStorage.setItem('sn_set', JSON.stringify(SET)); } catch (e) { } };
const QUALS = [
  { name: 'Düşük', scale: .7, mon: 11, ash: 120, dpr: 1, grit: 0, fogk: 1.15, shadow: 0, post: 0, bloom: 0, msaa: 0, rag: 1, shafts: 0, ao: 0, gore: 1 },
  { name: 'Orta', scale: .85, mon: 16, ash: 260, dpr: 1.25, grit: 1, fogk: 1.05, shadow: 1, post: 1, bloom: 0, msaa: 0, rag: 1, shafts: 1, ao: 0, gore: 1 },
  { name: 'Yüksek', scale: 1, mon: 22, ash: 420, dpr: 1.5, grit: 1, fogk: 1, shadow: 2, post: 1, bloom: 0, msaa: 0, rag: 1, shafts: 1, ao: 0, gore: 1 },
  { name: 'Ultra', scale: 1, mon: 28, ash: 650, dpr: 2, grit: 1, fogk: .92, shadow: 2, post: 1, bloom: 1, msaa: 4, rag: 1, shafts: 1, ao: 1, gore: 1 },
  // for weak or hot phones: half resolution, short view distance, nothing extra
  { name: 'Aşırı düşük', scale: .45, mon: 6, ash: 0, dpr: 1, grit: 0, fogk: 1.5, shadow: 0, post: 0, bloom: 0, msaa: 0, rag: 0, shafts: 0, ao: 0, gore: 1, far: 120, cd: 55, lite: 1 }];
const PRESET_ORDER = [4, 0, 1, 2, 3];
// Oyuncunun tek tek değiştirebildiği grafik ayarları (hazır ayar seçince hepsi o ayara göre dolar)
const GFX_KEYS = ['scale', 'shadow', 'post', 'bloom', 'grit', 'ash', 'fogk', 'dpr', 'rag', 'shafts', 'ao', 'gore'];
function applyPreset(i) { SET.q = i; for (const k of GFX_KEYS) SET['g_' + k] = QUALS[i][k]; SET.custom = false; }
if (SET['g_scale'] == null) applyPreset(SET.q);
if (SET.fov == null) SET.fov = IS_TOUCH ? 78 : 72;
if (SET.fps == null) SET.fps = false;
// frame limit and the heat guard: on phones by default (less heat, longer battery, steadier frames)
if (SET.cap == null) SET.cap = IS_TOUCH ? 30 : 0;
if (SET.cool == null) SET.cool = IS_TOUCH;
if (SET.aim == null) SET.aim = IS_TOUCH ? 'manual' : 'off';
const ADAPT = { k: 1, lo: 0, hi: 0 };
const Q = () => { const b = QUALS[SET.q] || QUALS[1], o = { name: SET.custom ? 'Özel' : b.name, mon: b.mon, msaa: b.msaa, far: b.far || 450, cd: b.cd || 130, lite: !!b.lite }; for (const k of GFX_KEYS) o[k] = SET['g_' + k] != null ? SET['g_' + k] : b[k]; o.msaa = o.bloom && o.post ? b.msaa : 0; return o; };
const gfxSig = () => GFX_KEYS.map(k => SET['g_' + k]).join('|');
const $ = id => document.getElementById(id);

/* ================= STATE ================= */
let T = 0, DT = 0;
const P = {};
let S = null;
let ALLY = [], MONS = [], CARS = [], STRUCTS = [], PARTS = [], HELI = null, BOSS = null;
const INP = { k: {}, fire: false, firePressed: false, use: false, mx: 0, my: 0, jx: 0, jy: 0, lookDrag: false };
const NAMES_DEAD = [];
function resetPlayer() {
  Object.assign(P, { zmb: 0, zdead: 0, down: false, hidden: null, traitor: null, exiled: 0, san: 100, cold: 100, breath: 100, nv: false }); try { document.body.classList.remove('zmb', 'nv'); } catch (e) { }
  Object.assign(P, { vx: 0, vz: 0, radLvl: 0, x: -2.2, z: 1.6, yaw: Math.PI / 2, pitch: -.05, hp: 100, st: 100, crouch: false, sprint: false, zone: 'house', w: 'fist', cd: 0, rel: 0, bob: 0, stepT: 0, flOn: false, batt: 100, maskOn: false, filterT: 0, rad: 0, noise: 0, lastNoiseT: -9, car: null, eye: 1.65, swing: 0, recoil: 0, hurtT: 0, alive: true, muzzle: 0, lookYaw: 0, holdT: 0, holdId: null, shake: 0, kickT: 0 });
}
function newState() {
  return {
    phase: 'menu', ui: null, day: 1, clock: 7, morale: 70, kills: 0,
    inv: { w: { fist: 1, axe: 0, spear: 0, bow: 0, club: 0, tbow: 0, bola: 0, pistol: 0, shotgun: 0, rifle: 0 }, mag: { pistol: 0, shotgun: 0, rifle: 0, bow: 0, tbow: 0, bola: 0 }, ammo: { p: 0, s: 0, r: 0, a: 0, t: 0, b: 0 }, hide: 0, bone: 0, berry: 0, narko: 0, seed: 0, saddle: 0, food: 0, water: 0, med: 0, filters: 0, batt: 0, wood: 0, metal: 0, cloth: 0, chem: 0, meat: 0, dirty: 0, flares: 0, walkie: 0, nvg: 0, cash: 0, mask: 0, radio: 0, flash: 0, cards: 0, notes: [] },
    team: [], structs: [], looted: {}, cut: {}, scrap: {}, flags: {}, heard: {}, cars: null, taken: {}
  };
}

/* ================= DEFINITIONS ================= */
const WEAP = {
  fist: { name: 'Yumruk', melee: 1, dmg: 14, range: 1.9, rate: .45, noise: 3 },
  axe: { name: 'Balta', melee: 1, dmg: 48, range: 2.4, rate: .7, noise: 5 },
  spear: { name: 'Taş mızrak', melee: 1, dmg: 55, range: 3.4, rate: .85, noise: 4 },
  bow: { name: 'Yay', dmg: 50, range: 70, rate: 1.05, mag: 1, ammo: 'a', noise: 4, spread: .006, rel: .55, kick: .01 },
  pistol: { name: 'Tabanca', dmg: 34, range: 70, rate: .2, mag: 12, ammo: 'p', noise: 32, spread: .012, rel: 1.3, kick: .025 },
  shotgun: { name: 'Av Tüfeği', dmg: 15, pellets: 8, range: 28, rate: .85, mag: 6, ammo: 's', noise: 44, spread: .065, rel: 2.2, kick: .07 },
  rifle: { name: 'Piyade Tüfeği', dmg: 30, range: 90, rate: .1, auto: 1, mag: 30, ammo: 'r', noise: 46, spread: .018, rel: 2, kick: .018 }
};
const WLIST = ['fist', 'axe', 'spear', 'bow', 'pistol', 'shotgun', 'rifle'];
const MDEF = {
  stalker: { hp: 160, walk: 1.1, run: 5.0, dmg: 22, reach: 1.9, hear: 1, sc: 1 },
  crawler: { hp: 75, walk: 1.5, run: 6.4, dmg: 14, reach: 1.5, hear: 1.2, sc: 1 },
  brute: { hp: 480, walk: .8, run: 3.4, dmg: 40, reach: 2.9, hear: .9, sc: 2.3 },
  screamer: { hp: 95, walk: .9, run: 4.3, dmg: 12, reach: 1.6, hear: 1.4, sc: 1 },
  helper: { hp: 150, walk: .75, run: 4.7, dmg: 24, reach: 1.8, hear: 1.15, sc: 1.04 },
  butcher: { hp: 1100, walk: 1.15, run: 3.6, dmg: 55, reach: 2.3, hear: 1.3, sc: 1.45 },
  boss: { hp: 9999, walk: 2.2, run: 5.6, dmg: 42, reach: 5, hear: 2.2, sc: 3.4 },
  jumper: { hp: 120, walk: 1.2, run: 5.4, dmg: 26, reach: 1.8, hear: 1.25, sc: 1 }
};
const ITEMS = {
  can: { name: 'Konserve', mesh: 'can', give: i => i.food += 2 },
  bread: { name: 'Ekmek', mesh: 'bread', give: i => i.food += 1 },
  bottle: { name: 'Su şişesi', mesh: 'bottle', give: i => i.water += 2 },
  jug: { name: 'Su bidonu', mesh: 'jug', give: i => i.water += 4 },
  medkit: { name: 'İlk yardım çantası', mesh: 'medkit', give: i => i.med += 1 },
  shotgun: { name: 'Av tüfeği', mesh: 'shotgunW', give: i => { i.w.shotgun = 1; i.mag.shotgun = 4; } },
  shells: { name: 'Fişek kutusu', mesh: 'shells', give: i => i.ammo.s += 8 },
  flash: { name: 'El feneri', mesh: 'flash', give: i => i.flash = 1 },
  radio: { name: 'Pilli radyo', mesh: 'radio', give: i => i.radio = 1 },
  mask: { name: 'Gaz maskesi', mesh: 'mask', give: i => { i.mask = 1; i.filters += 2; } },
  batt: { name: 'Piller', mesh: 'batt', give: i => i.batt += 3 },
  axe: { name: 'Balta', mesh: 'axe', give: i => i.w.axe = 1 },
  crate: { name: 'Konserve kolisi', mesh: 'crate', give: i => i.food += 4 },
  cards: { name: 'Kart destesi', mesh: 'cards', give: i => i.cards = 1 },
};
const HOUSE_ITEMS = [
  ['can', 2.5, .97, 5.5], ['can', 3.3, .97, 5.6], ['can', 6.9, .97, 5.5], ['can', 4.3, .78, 2.3], ['bread', 3.8, .78, 2.8], ['bottle', 4.7, .78, 2.75],
  ['jug', 6.5, .1, .5], ['bottle', 5.3, .97, 5.55], ['medkit', 2.2, .92, -5.55], ['medkit', 7.7, 1.46, -1], ['shotgun', -6, .63, -4],
  ['shells', -2.1, .78, -5.5], ['flash', -2.6, .78, -5.45], ['radio', -3.6, 1.42, 5.68], ['mask', 13.55, 1.32, -4.5], ['batt', 13.55, .82, -3.5],
  ['axe', 13.4, .97, 1.5], ['crate', 10, .72, -5.5], ['jug', 9.2, .72, -5.4], ['cards', -5.1, .45, 2.9], ['bottle', -7.6, .62, 2.3]
];
// chests/cupboards to empty during the 60-second scramble
const HOUSE_CH = [{ id: 'hc0', x: -7.1, z: 4.6, kind: 'crate', rot: .2 }, { id: 'hc1', x: -7.2, z: -4.4, kind: 'crate', rot: -.3 }, { id: 'hc2', x: 9.4, z: 4.2, kind: 'crate', rot: 0 }, { id: 'hc3', x: 12.9, z: -1.6, kind: 'cab', rot: -Math.PI / 2 }, { id: 'hc4', x: 1.4, z: -4.9, kind: 'cab', rot: 0 }];
const BROAD = {
  3: { who: 'Afet ve Acil Durum Yayını', l: ['Bu bir acil durum yayınıdır.', 'Şehrimize nükleer saldırı gerçekleştirilmiştir.', 'Sığınaklarınızdan en az kırk sekiz saat çıkmayın.', 'Suyunuzu ve yiyeceğinizi paylaştırın. Yardım yolda.'] },
  4: { who: 'Parazit', l: ['...cızzzt...', '...kuzey bölgesi... temas yok...', '...cızzzzzt...'], stat: 1 },
  5: { who: 'Afet ve Acil Durum Yayını', l: ['Radyasyon seviyeleri düşmeye başladı.', 'Yüzeye çıkmak zorundaysanız mutlaka gaz maskesi takın.', 'Dikkat: bazı bölgelerde saldırgan bireyler bildirildi. Yaklaşmayın.'] },
  6: { who: 'Afet ve Acil Durum Yayını', l: ['Etkilenen bireyler görme yetisini tamamen kaybetmiştir.', 'Ancak işitme duyuları olağanüstü gelişmiştir.', 'Sessiz kalın. Koşmayın. Konuşmayın.', 'Tekrar ediyorum: SESSİZ KALIN.'] },
  7: { who: '??? Bilinmeyen frekans', l: ['...duyuyor musunuz...', '...Ana... Ana uyanıyor...', '...reaktörün oradan bağırıyor... hepsi ona gidiyor...'], creepy: 1 },
  8: { who: 'Rıza, Karaborsa', l: ['Hayatta kalanlar, dinleyin.', 'Eski metro istasyonunun altındaki laboratuvarda bir pazar kurduk.', 'Silah, mermi, ilaç... Parası olan asker de kiralar, zırhlı araç da alır.', 'Kapıya üç kez vurun. Sessizce.'], unlock: 'market' },
  9: { who: 'Afet ve Acil Durum Yayını', l: ['Günlük duyuru: yağmur suyunu içmeyin.', 'Şişmiş konserve kutularını atın.', 'Kızılay su dağıtımı... iptal edilmiştir.'] },
  10: { who: 'Afet ve Acil Durum Yayını', l: ['UYARI: Bu gece büyük sürü hareketleri bekleniyor.', 'Sığınağınızın girişini barikatlarla güçlendirin.', 'Işık onları çekmez. Ses çeker. Unutmayın.'], warn: 'siege' },
  11: { who: 'Kuzey Tahliye Komutanlığı', l: ['Burası Kuzey Tahliye Komutanlığı.', 'Son tahliye 100. GÜNDE eski stadyumdan yapılacak.', 'Reaktör bölgesindeki büyük yaratık hava sahasını kapatıyor. Ona Ana diyoruz.', 'Ana ölürse helikopter daha erken iner. Ölmezse yüzüncü güne kadar dayanın.'], unlock: 'boss' },
  12: { who: 'Askeri kanal (parazitli)', l: ['...tahliye listesi... sadece temiz olanlar...', '...laboratuvara transfer... denek sayısı yetersiz...', '...bu kayıt silinsin...'], creepy: 1 },
  13: { who: 'Hayatta kalan (Ahmet, kilise)', l: ['Geceleri kilisenin oradan yardım çığlıkları geliyor.', 'Gitme. Onlar insan değil. Bizi taklit ediyorlar.', '"Yardım et" diye bağıranlara yaklaşma.'], creepy: 1 },
  25: { who: 'Kuzey Tahliye Komutanlığı', l: ['Tahliyeye 75 gün. Kuzeydeki askeri üs düştü.', 'Üsteki silah dolapları hâlâ dolu olabilir. Ama devler orada yuva yaptı.'] },
  40: { who: '??? Bilinmeyen frekans', l: ['...geceleri daha hızlılar...', '...ama karanlıkta düşürdükleri de daha çok...', '...gece avla, gündüz saklan...'], creepy: 1 },
  50: { who: 'Kuzey Tahliye Komutanlığı', l: ['Yarı yoldasınız. Tahliyeye 50 gün.', 'Yakıt, ilaç ve mermi üretmeyi öğrenin. Kimse size getirmeyecek.'] },
  75: { who: 'Kuzey Tahliye Komutanlığı', l: ['Tahliyeye 25 gün. Devler çoğalıyor.', 'Doğudaki ormanın ötesinde yuvaları var. Sakın gece yaklaşmayın.'] },
  90: { who: 'Kuzey Tahliye Komutanlığı', l: ['On gün kaldı. Stadyuma giden yolu temizleyin.', 'Bu gece de sürü geliyor. Barikatlarınızı güçlendirin.'], warn: 'siege' },
  95: { who: 'Kuzey Tahliye Komutanlığı', l: ['Beş gün. Helikopter 100. günün sabahı stadyuma inecek.', 'Gün batımına kadar bekleyecek. Sonra kalkacak. Bir daha gelmeyecek.'] },
  99: { who: 'Kuzey Tahliye Komutanlığı', l: ['Yarın. Yarın sabah. Stadyum, kuzey.', 'Hayatta olan herkes gelsin. Tekrar ediyorum: YARIN.'] },
  100: { who: 'Kuzey Tahliye Komutanlığı', l: ['Helikopter iniyor. Stadyumdayız.', 'Gün batımında kalkıyoruz. Çabuk olun!'] },
};
for (let d = 20; d < 100; d += 10) if (!BROAD[d]) BROAD[d] = { who: 'Afet ve Acil Durum Yayını', l: ['UYARI: Bu gece yine büyük sürü hareketi bekleniyor.', 'Sayıları her seferinde artıyor. Devler de aralarında.', 'Barikatlarınızı güçlendirin. Ses çıkarmayın.'], warn: 'siege' };
const FILLER = ['Kayıp ilanı: yedi yaşında bir kız çocuğu, kırmızı montlu. Gören...', 'Hava durumu: kül yağışı devam edecek. Görüş mesafesi elli metre.', 'Eczanelerin yağmalandığı bildiriliyor.', 'Bir dinleyici: annem hâlâ dışarıda. Duyan varsa lütfen...', 'Elektrik şebekesi devre dışı. Tekrar ediyorum, devre dışı.', 'Kilisenin oradan geceleri imdat sesleri geliyor. Gitmeyin.', 'Çiftlikte hâlâ yiyecek olabilir. Batıda, şehrin dışında.', 'AVM yıkıldı ama alt kat raflar dolu diyorlar.'];
const siegeDue = () => S.day % 10 === 0 && S.day < 100 && !S.flags['sg' + S.day];
const NOTES = {
  1: { t: 'Polis olay raporu #44', b: 'Şehir laboratuvarındaki "SESSİZLİK" projesinin personeli, saldırıdan üç gün önce karantinaya alındı. Bir laborant gözlerini kaybettiğini, ama "duvarların arkasındaki kalp atışlarını duyabildiğini" söyledi. Rapor üst makam tarafından GİZLİ olarak işaretlendi.' },
  2: { t: 'Hasta dosyası: Sıfır Numaralı Hasta', b: 'Ayla K., 34, laboratuvar araştırmacısı. Hamile. Gözlerde hızlı dejenerasyon, işitme eşiği normalin kırk katı. Hasta sürekli "çocuğum onları çağırıyor" diye tekrarlıyor. Reaktör bölgesindeki tesise sevk edildi. Not: bu kadın Ana olarak bilinen şeyin ta kendisi.' },
  3: { t: 'Laboratuvar dosyası: TEMİZLİK PROTOKOLÜ', b: 'Bomba bir saldırı değildi. Salgını gömmek için atılan bir "temizlik" operasyonuydu. Tahliye edilen sağ kalanlar güvenli bölgeye değil, aşı denemeleri için kuzey laboratuvarına götürülecek. Pilotlara gerçeği söylemeyin.' }
};
const ENDINGS = {
  d_eaten: { t: 'AV', d: 1, x: 'Kretase seni yuttu. 68 milyon yıl sonra bir jeolog, garip bir fosil bulacak.' },
  d_starve: { t: 'KITLIK', d: 1, x: 'Ormanda her şey yenebilirdi. Sen de.' },
  d_stay: { t: 'GEÇMİŞTE KALANLAR', d: 1, x: 'Portal kapandı. Dr. Elif bir daha açmayı denedi, tekrar tekrar. Sinyal hiç gelmedi.' },
  d_home: { t: 'EVE DÖNÜŞ', x: 'Portaldan düştüğünüzde laboratuvarın beyaz ışığı gözlerinizi yaktı. Elif ağlıyordu. Kaan sizi saydı: herkes buradaydı. 68 milyon yıl ötede, bir T-rex boş kampı kokluyor.' },
  d_alone: { t: 'TEK DÖNEN', x: 'Laboratuvarın soğuk zemininde tek başına uyandın. Kaan arkandaki portala baktı, sonra sana. Kimse bir şey sormadı.' },
  kul: { t: 'KÜL', d: 1, x: 'Sığınağa yetişemedin. Gökyüzü beyaza döndü, sonra hiçbir şey kalmadı.' },
  aclik: { t: 'AÇLIK', d: 1, x: 'Konserveler bitti, su bitti. Sığınağın kapısı bir daha hiç açılmadı.' },
  olum: { t: 'SESSİZLİK', d: 1, x: 'Karanlıkta bir nefes. Sonra çığlık. Onlar seni duydu.' },
  terk: { t: 'TERK EDİLMİŞ', d: 0, x: 'Pervane sesi kuzeye doğru uzaklaştı. Ana hâlâ bağırıyor. Bu şehir artık onun.' },
  tahliye: { t: 'TAHLİYE', d: 0, x: 'Helikopter külün üstüne yükseldi. Arkadaşlarının yüzünde haftalardır ilk kez bir gülümseme var. Pilotun telsizinden kısık bir ses geliyor: "Denekler alındı, laboratuvara dönüyoruz." Kimse duymadı. Sen hariç.' },
  yalniz: { t: 'YALNIZ KURTULAN', d: 0, x: 'Helikopterde yanındaki koltuklar boş. Hepsini o sığınaktan çıkardın ama hiçbirini geri getiremedin.' },
  gercek: { t: 'GERÇEK', d: 0, x: 'Dosyaları pilotun önüne attın. Okudukça yüzü değişti. Telsizi kapattı ve rotayı güneye çevirdi. O gece, tüm frekanslarda senin sesin yankılandı: "Bomba bir saldırı değildi." Gerçek artık herkesin.' },
  sehir: { t: 'YENİ ŞEHİR', d: 0, x: 'Helikopteri gönderdin. Kurduğun duvarların ardında ateş yanıyor, radyoda artık senin frekansın çalıyor: "Hayatta kalanlar, buraya gelin. Burası güvenli." Her gün birileri geliyor.' },
  isik: { t: 'SON IŞIK', d: 0, x: 'Kalmayı seçtin ama kalacak bir yerin yok. Fenerinin pili bitene kadar yürüdün. Sonra yalnızca karanlık ve kalp atışların kaldı.' },
  kral: { t: 'YERALTI KRALI', d: 0, x: 'Rıza anahtarları masaya bıraktı. Artık silahlar, askerler ve tüm şehrin ekmeği senin elinde. Ana öldü; yeni hükümdar sensin.' },
};
let FOUND = {}; try { FOUND = JSON.parse(localStorage.getItem('sn_end') || '{}'); } catch (e) { }

/* ================= HELPERS ================= */
const fmtClock = h => { h = ((h % 24) + 24) % 24; return String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.floor((h % 1) * 60)).padStart(2, '0'); };
const fwd = (yaw) => [-Math.sin(yaw), -Math.cos(yaw)];
const aliveAllies = () => ALLY.filter(a => a.alive);
const friendsAlive = () => ALLY.filter(a => a.alive && !a.sold).length;
function toast(t, d) {
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = t; $('toasts').appendChild(el);
  setTimeout(() => el.classList.add('out'), (d || 4) * 1000); setTimeout(() => el.remove(), (d || 4) * 1000 + 600);
  while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
}
const SUBQ = []; let subCur = null, subT = 0;
function say(who, txt, d, cls) { SUBQ.push({ who, txt, d: d || Math.max(2.4, txt.length * .065), cls }); }
function sayNow(who, txt, d, cls) { SUBQ.length = 0; subCur = null; say(who, txt, d, cls); }
function locBig(t) { const el = $('locBig'); el.textContent = t; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }
function shake(v) { P.shake = Math.max(P.shake, v); }
function spat(x, z) { // gain & pan for a world sound
  const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz);
  const cy = Math.cos(P.yaw + (P.car ? P.car.yaw + P.lookYaw - P.yaw : 0)), sy = Math.sin(P.yaw);
  const rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
  const pan = d > .1 ? (dx * rx + dz * rz) / d : 0;
  return [clamp(1 / (1 + d * d * .012), 0, 1), pan * .85, d];
}
function part(x, y, z, vx, vy, vz, life, c, s, grav, add, grow, a) { if (PARTS.length > 1400) PARTS.shift(); PARTS.push({ x, y, z, vx, vy, vz, l: life, m: life, c, s, g: grav == null ? 9 : grav, add, grow, a }); }
function blood(x, y, z, n) {
  for (let i = 0; i < n; i++) { part(x, y, z, rr(-2.2, 2.2), rr(-.5, 3), rr(-2.2, 2.2), rr(.5, 1.1), [rr(.18, .32), .005, .005], rr(1.5, 4), 9.8); PARTS[PARTS.length - 1].bl = 1; }
  for (let i = 0; i < 3; i++) part(x, y, z, rr(-.5, .5), rr(-.2, .4), rr(-.5, .5), rr(.4, .8), [.22, .01, .01], rr(12, 22), .3, false, true, .55);
}
function sparks(x, y, z, n) { for (let i = 0; i < n; i++) part(x, y, z, rr(-3.5, 3.5), rr(0, 3.5), rr(-3.5, 3.5), rr(.12, .35), [1, .7, .3], rr(1, 2.2), 7, true); }
function dust(x, y, z, n, c) { for (let i = 0; i < n; i++) part(x + rr(-.3, .3), y, z + rr(-.3, .3), rr(-.8, .8), rr(.2, 1.2), rr(-.8, .8), rr(.8, 1.8), c || [.42, .4, .36], rr(15, 35), .6, false, true, .5); }

/* ================= WORLD SETUP ================= */
let ASH = [];
function buildAll() {
  buildPropMeshes(); buildRigs();
  const gT = new Geo(); buildTown(gT); BATCH.town = chunkify(gT, 50, -270, -270); gT.a = null;
  const n0 = COL.length; const gH = new Geo(); R = mulberry(99); buildHouse(gH, false); BATCH.house = mk(gH);
  for (let i = n0; i < COL.length; i++) COL[i].pre = 1;
  const gB = new Geo(); buildBunker(gB); BATCH.bunker = mk(gB);
  const gM = new Geo(); buildMarket(gM); BATCH.market = mk(gM);
  R = mulberry(Date.now() & 0xfffff);
  setupInts();
}
function setPre(on) { for (const c of COL) if (c.pre) c.dead = !on; }

function setupInts() {
  INT = [];
  // house pickups
  PROPS = HOUSE_ITEMS.map((h, i) => ({ id: 'hp' + i, k: h[0], x: h[1], y: h[2], z: h[3], rot: R() * 3, zone: 'house' }));
  for (const p of PROPS) addInt({
    id: p.id, zone: 'house', x: p.x, y: p.y, z: p.z, r: 1.7, hold: .35, label: () => ITEMS[p.k].name + ' al',
    cond: () => !S.taken[p.id], fn: () => { vmAction('pickup', .45); takeProp(p, true); }
  });
  for (const c of HOUSE_CH) addInt({ id: c.id, zone: 'house', x: c.x, z: c.z, r: 1.8, hold: .7, label: () => c.kind === 'cab' ? 'Dolabı boşalt' : 'Sandığı boşalt', cond: () => !S.taken[c.id], fn: () => { S.taken[c.id] = 1; vmAction('pickup', .5); AU.pickup(); AU.play('thud', .4); const g = lootTable('hc'); toast(g.length ? '+ ' + g.join(', ') : 'Boş çıktı...', 2.5); } });
  addInt({ id: 'hdoor', zone: 'house', x: 0, z: -5.4, r: 2, label: () => 'SIĞINAĞA İN', fn: () => enterBunker() });
  addInt({ id: 'hfront', zone: 'house', x: 0, z: 5.5, r: 1.6, label: () => 'Kapı kilitli. Vakit yok, sığınağa in!', fn: () => { } });
  // bunker
  addInt({ id: 'bdoor', zone: 'bunker', x: 494.6, z: 0, r: 2, label: bunkerDoorLabel, fn: bunkerDoor });
  addInt({ id: 'radio', zone: 'bunker', x: 500, z: 0, r: 1.9, label: () => S.radioOn ? 'Radyo çalıyor...' : (BROAD[S.day] && !S.heard[S.day] ? 'RADYOYU DİNLE (yeni yayın)' : 'Radyoyu dinle'), cond: () => S.phase === 'day', fn: playRadio });
  for (const [x, z] of [[-3.5, -4], [-1, -4], [1.5, -4]]) addInt({ id: 'cot' + x, zone: 'bunker', x: 500 + x, z: z, r: 1.6, label: () => 'Uyu, günü bitir', cond: () => S.phase === 'day', fn: openSummary });
  addInt({ id: 'shelf', zone: 'bunker', x: 505, z: 0, r: 1.8, label: () => `Erzak: ${S.inv.food} yiyecek · ${S.inv.water} su · ${S.inv.med} ilaç`, fn: () => { } });
  // town house door (post)
  addInt({ id: 'odoor', zone: 'out', x: 0, z: -5.2, r: 2, label: () => 'Sığınağa in', cond: () => S.phase === 'day' && !P.car, fn: () => toBunker() });
  // market
  addInt({ id: 'metro', zone: 'out', x: -85, z: 51, r: 2.6, label: () => S.flags.market ? 'Laboratuvar pazarına in' : 'Demir kapı kilitli... İçeriden sesler geliyor', fn: () => { if (S.flags.market) toMarket(); else AU.bang(.5); } });
  addInt({ id: 'mexit', zone: 'market', x: -481, z: 0, r: 2.4, label: () => 'Yüzeye çık', fn: () => fromMarket() });
  addInt({ id: 'vote', zone: 'bunker', x: 500, z: 1.6, r: 1.6, cond: () => !!S.flags.traitor, label: () => 'Oylama: hain kim?', fn: votePanel });
  addInt({ id: 'board', zone: 'bunker', x: 497.4, z: -4.2, r: 1.8, label: () => 'Görev panosu' + (S.flags.q ? ' (aktif görev)' : ''), fn: questBoard });
  addInt({ id: 'upg', zone: 'bunker', x: 503.4, z: 3.6, r: 1.9, label: () => 'Sığınağı geliştir', fn: upgradePanel });
  addInt({ id: 'cctv', zone: 'bunker', x: 503.4, z: -4.2, r: 1.6, cond: () => !!S.flags.up_cam, label: () => 'Güvenlik kamerasını izle', fn: () => cctvToggle(true) });
  addInt({ id: 'riza', zone: 'market', x: -500, z: -6.9, r: 2, label: () => 'Rıza: silah, mermi, hurda alım', fn: () => openShop('riza') });
  addInt({ id: 'doc', zone: 'market', x: -490, z: -6.9, r: 2, label: () => 'Doktor Nermin: ilaç ve erzak', fn: () => openShop('doc') });
  addInt({ id: 'cmd', zone: 'market', x: -510, z: -6.9, r: 2, label: () => 'Komutan Yaşar: asker ve araç', fn: () => openShop('cmd') });
  addInt({ id: 'note3', zone: 'market', x: -517.5, z: 8.2, r: 1.8, label: () => 'Masadaki gizli dosya', cond: () => !S.inv.notes.includes(3), fn: () => readNote(3) });
  // loots
  for (const L of LOOTS) addInt({
    id: L.id, zone: 'out', x: L.x, z: L.z, r: 2, hold: L.kind === 'note' ? .2 : .9,
    label: () => L.kind === 'note' ? 'Belgeyi oku' : ({ crate: 'Sandığı ara', body: 'Cesedi ara', bag: 'Çantayı ara', cab: 'Dolabı ara', fridge: 'Buzdolabını ara', trunk: 'Bagajı ara', shelf: 'Rafları ara', locker: 'Dolabı zorla aç' })[L.kind],
    cond: () => !S.looted[L.id] && !P.car, fn: () => loot(L)
  });
  for (const t of TREES) addInt({ id: t.id, zone: 'out', x: t.x, z: t.z, r: 2.2, hold: 0, label: () => S.inv.w.axe ? 'Ağacı kes (baltayla vur)' : 'Ağaç (kesmek için balta lazım)', cond: () => !S.cut[t.id] && !P.car, fn: () => { } });
  for (const s of SCRAPS) addInt({ id: s.id, zone: 'out', x: s.x, z: s.z, r: 2.2, hold: 1.4, label: () => `Hurda metal topla (${S.scrap[s.id] == null ? s.left : S.scrap[s.id]})`, cond: () => (S.scrap[s.id] == null ? s.left : S.scrap[s.id]) > 0 && !P.car, fn: () => gatherScrap(s) });
  addInt({ id: 'heli', zone: 'out', x: 10, z: -165, r: 7, label: () => 'HELİKOPTER: Kararını ver', cond: () => (S.flags.bossDead || S.day >= 100) && !!HELI && !S.flags.heliGone, fn: openFinal });
  addInt({ id: 'car', zone: 'out', x: 0, z: 0, r: 3, dyn: 1, label: () => 'Araca bin', cond: () => false, fn: () => { } });
}
let PROMPT_P = null;
function flyToCam(m) {
  if (!m || !m.parent) return; const c = m.clone(); c.material = m.material; m.parent.add(c); const t0 = T, p0 = c.position.clone();
  const step = () => { const k = (T - t0) / .3; if (k >= 1 || !c.parent) { c.parent && c.parent.remove(c); return; } c.position.lerpVectors(p0, _flyTarget.set(P.x, P.eye - .2, P.z), k * k); c.scale.setScalar(1.45 * (1 - k * .8)); requestAnimationFrame(step); }; step();
}
const _flyTarget = new THREE.Vector3();
function takeProp(p, quiet) {
  if (S.taken[p.id]) return; S.taken[p.id] = 1; ITEMS[p.k].give(S.inv); AU.pickup(); flyToCam(p.mesh);
  if (!quiet || p.k) toast('+ ' + ITEMS[p.k].name);
}
function lootTable(t) {
  const L = [];
  const r = () => R();
  const add = (cond, fn, txt) => { if (cond) { fn(S.inv); L.push(txt); } };
  const cash = Math.floor(rr(5, 30) * (t === 'police' || t === 'hosp' ? 2 : 1)); add(r() < .7, i => i.cash += cash, `${cash}₺`);
  if (t === 'super' || t === 'gas' || t === 'home') { const f = 1 + Math.floor(r() * 3); add(r() < .85, i => i.food += f, `${f} yiyecek`); add(r() < .6, i => i.water += 2, '2 su'); }
  if (t === 'street' || t === 'car') { add(r() < .4, i => i.food += 1, '1 yiyecek'); add(r() < .35, i => i.water += 1, '1 su'); add(r() < .3, i => i.metal += 2, '2 metal'); add(r() < .25, i => i.batt += 1, '1 pil'); add(r() < .2, i => i.ammo.p += 6, '6 mermi'); add(r() < .12, i => i.ammo.s += 4, '4 fişek'); add(r() < .15, i => i.filters += 1, 'filtre'); }
  if (t === 'police') { if (!S.inv.w.pistol) add(true, i => { i.w.pistol = 1; i.mag.pistol = 12; }, 'TABANCA'); add(true, i => i.ammo.p += 12, '12 mermi'); add(r() < .4, i => i.ammo.s += 6, '6 fişek'); add(r() < .25, i => i.ammo.r += 15, '15 tüfek mermisi'); add(r() < .2 && !S.inv.w.rifle, i => { i.w.rifle = 1; i.mag.rifle = 10; }, 'PİYADE TÜFEĞİ'); }
  if (t === 'hosp') { add(r() < .8, i => i.med += 1, 'ilk yardım'); add(r() < .4, i => i.filters += 1, 'filtre'); add(r() < .3, i => i.water += 2, '2 su'); }
  if (t !== 'note') {
    add(r() < ({ home: .35, super: .3, farm: .5, camp: .3 }[t] || .12), i => i.dirty += 1 + (r() * 2 | 0), 'kirli su');
    add(r() < ({ home: .3, super: .35, farm: .65, camp: .3, hc: .4 }[t] || .06), i => i.meat += 1 + (r() * 2 | 0), 'çiğ et');
    add(r() < ({ home: .35, hosp: .55, camp: .45, street: .2, car: .2, hc: .35 }[t] || .12), i => i.cloth += 1 + (r() * 2 | 0), 'kumaş');
    add(r() < ({ hosp: .5, gas: .6, police: .35, base: .6, nest: .5, super: .2 }[t] || .08), i => i.chem += 1 + (r() * 2 | 0), 'kimyasal');
  }
  if (t === 'base') { add(true, i => i.ammo.r += 10 + (r() * 15 | 0), 'tüfek mermisi'); add(r() < .5, i => i.ammo.s += 6, '6 fişek'); add(r() < .3, i => i.filters += 2, '2 filtre'); add(r() < .25 && !S.inv.w.rifle, i => { i.w.rifle = 1; i.mag.rifle = 10; }, 'PİYADE TÜFEĞİ'); add(r() < .25 && !S.inv.w.shotgun, i => { i.w.shotgun = 1; i.mag.shotgun = 6; }, 'POMPALI TÜFEK'); add(r() < .5, i => i.metal += 4, '4 metal'); }
  if (t === 'base') { add(r() < .2 && !S.inv.nvg, i => i.nvg = 1, 'GECE GÖRÜŞ GÖZLÜĞÜ'); add(r() < .3, i => i.flares += 2, '2 işaret fişeği'); }
  if (t === 'police') add(r() < .25 && !S.inv.walkie, i => i.walkie = 1, 'TELSİZ');
  if (t === 'camp') add(r() < .4, i => i.flares += 1 + (r() * 2 | 0), 'işaret fişeği');
  if (t === 'nest') { add(true, i => i.cash += 60 + (r() * 120 | 0), 'yuva hazinesi'); add(r() < .6, i => i.ammo.r += 20, '20 tüfek mermisi'); add(r() < .5, i => i.med += 2, '2 ilk yardım'); add(r() < .3 && !S.inv.w.rifle, i => { i.w.rifle = 1; i.mag.rifle = 10; }, 'PİYADE TÜFEĞİ'); }
  if (t === 'farm') { add(true, i => i.food += 1 + (r() * 3 | 0), 'yiyecek'); add(r() < .6, i => i.water += 2, '2 su'); add(r() < .4, i => i.wood += 3, '3 odun'); }
  if (t === 'camp') { add(r() < .5, i => i.batt += 2, '2 pil'); add(r() < .4, i => i.ammo.p += 10, '10 mermi'); add(r() < .3, i => i.med += 1, 'ilk yardım'); add(r() < .3, i => i.filters += 1, 'filtre'); }
  if (t === 'hc') { add(true, i => i.food += 1 + (r() * 2 | 0), 'yiyecek'); add(r() < .7, i => i.water += 1, 'su'); add(r() < .35, i => i.med += 1, 'ilk yardım'); add(r() < .3, i => i.batt += 1, 'pil'); add(r() < .25, i => i.ammo.s += 4, '4 fişek'); add(r() < .2, i => i.wood += 3, '3 odun'); }
  if (t === 'gas') { add(r() < .5, i => i.batt += 2, '2 pil'); }
  if (t === 'home') { add(r() < .3, i => i.med += 1, 'ilk yardım'); add(r() < .25, i => i.batt += 1, 'pil'); add(r() < .2 && !S.inv.mask, i => { i.mask = 1; i.filters += 1; }, 'GAZ MASKESİ'); if (!S.inv.flash) add(r() < .3, i => i.flash = 1, 'EL FENERİ'); }
  return L;
}
function loot(L) {
  if (L.kind === 'note') { S.looted[L.id] = 1; readNote(L.note); return; }
  S.looted[L.id] = 1; vmAction('pickup', .5); const got = lootTable(L.table); noise(P.x, P.z, L.kind === 'locker' ? 14 : 4, P);
  AU.pickup(); if (L.kind === 'locker') AU.metal();
  toast(got.length ? 'Buldun: ' + got.join(', ') : 'Boş... Başkası gelmiş.', 3);
}
function gatherScrap(s) {
  const left = S.scrap[s.id] == null ? s.left : S.scrap[s.id];
  if (left <= 0) return; S.scrap[s.id] = left - 1; S.inv.metal += 2; AU.metal(); vmAction('pickup', .5); noise(P.x, P.z, 11, P); toast('+2 metal (' + S.inv.metal + ')', 2);
}

/* ================= ZONE TRANSITIONS ================= */
let fadeT = 0;
function fade(cb, txt) {
  const f = $('fade'); f.style.transition = 'opacity .45s'; f.style.opacity = 1; f.textContent = txt || '';
  setTimeout(() => { cb && cb(); setTimeout(() => { f.style.opacity = 0; }, txt ? 1600 : 120); }, 480);
}
function placeAllies(pts) { if (isClient()) { for (const a of ALLY) if (a && a.alive) a.zone = P.zone; return; } let i = 0; for (const a of ALLY) if (a.alive) { const p = pts[i++ % pts.length]; a.x = p[0]; a.z = p[1]; a.yaw = p[2] || 0; a.zone = P.zone; a.path = null; } }
function enterBunker() {
  if (S.phase !== 'scramble') return;
  openDoor('house'); AU.bang(.4); P.zone = 'bunker'; P.x = 497; P.z = 1.2; P.yaw = -Math.PI / 2; P.pitch = 0;
  toast('Sığınaktasın. Diğerlerini bekle... ya da kapıyı kapat.', 4);
}
function bunkerDoorLabel() {
  if (S.phase === 'scramble') return S.count > 3 ? 'Kapıyı ŞİMDİ kapat (dışarıdakiler ölür)' : 'Kapı kapanıyor...';
  if (S.day < 5) return 'Kapı: dışarısı hâlâ çok radyoaktif';
  return 'DIŞARI ÇIK (' + fmtClock(S.clock) + ')';
}
function bunkerDoor() {
  if (S.phase === 'scramble') { if (S.count > 3) { if (isClient()) { csend({ t: 'act', a: 'shut' }); return; } S.count = .01; btoast((MYNAME || 'Biri') + ' kapıyı kilitledi.', 3); } return; }
  if (S.day < 5) { AU.geiger(1); toast('Dozimetre deli gibi tıkırdıyor. Radyoyu dinle, bekle.', 3); return; }
  if (S.phase !== 'day') return;
  if (!S.flags.exitCine && !P.zmb) { if (isClient()) hostDo('exitcine'); else if (!CS.on) cineStart('exit'); return; }
  if (P.zmb) { toast('Kapı kilitli. İçeriden taze et kokusu geliyor...', 2); return; }
  if (P.zone === 'out' && P.exiled && S.day < P.exiled) { toast('Ekip seni içeri almıyor. ' + (P.exiled - S.day) + ' gün daha.', 2.5); return; }
  openDoor('bunker');
  fade(() => {
    openDoor('out');
    P.zone = 'out'; P.x = 0; P.z = -4.6; P.yaw = Math.PI; P.pitch = 0;
    placeAllies([[-.6, -5.2], [.6, -5.2], [0, -5.6], [-.8, -4.4], [.8, -4.4]]);
    AU.bang(.6);
    if (!S.flags.firstOut) firstOut();
    locBig('YÜZEY · ' + fmtClock(S.clock));
  });
}
function toBunker() {
  openDoor('out');
  fade(() => {
    openDoor('bunker');
    P.zone = 'bunker'; P.x = 495.6; P.z = 0; P.yaw = -Math.PI / 2; P.pitch = 0; P.flOn = P.flOn && false; P.maskOn = false;
    for (const a of ALLY) if (a.alive) a.zone = 'bunker';
    placeAllies([[496, -3.2, Math.PI], [498.5, -3.2, Math.PI], [501, 3.2, 0], [496, 3.2, 0], [498.5, 3.2, 0]]);
    if (!isClient() && !humansOut().length) MONS = MONS.filter(m => m.type === 'boss');
    stopEngine();
  });
}
function toMarket() {
  fade(() => {
    P.zone = 'market'; P.x = -482; P.z = 0; P.yaw = Math.PI / 2; P.pitch = 0;
    placeAllies([[-483, -2], [-483, 2], [-484, 0], [-484.5, -3], [-484.5, 3]]);
    if (!S.flags.marketSeen) { S.flags.marketSeen = 1; say('Rıza', 'Üç kez vurdunuz, hoş geldiniz. Burada para konuşur, kardeşim.', 4); }
    locBig('LABORATUVAR PAZARI');
  });
}
function fromMarket() {
  fade(() => { P.zone = 'out'; P.x = -85; P.z = 55; P.yaw = Math.PI; P.pitch = 0; placeAllies([[-86, 57], [-84, 57], [-85, 58.5], [-87, 58], [-83, 58]]); });
}

/* ================= GAME FLOW ================= */
function startNewGame() {
  AU.init(); AU.hush();
  S = newState(); resetPlayer(); setPre(true);
  ALLY = []; MONS = []; PARTS = []; BOSS = null; HELI = null; NET.stid = 0; NET.base = null; MID = 0;
  for (const st of STRUCTS) if (st.col) st.col.dead = true; STRUCTS = [];
  for (const l of LIGHTS) if (l.st) l.on = false;
  CARS = [mkCar('pickup', 11, 0, Math.PI)]; resetWorldObjs(); DOG = null; CAMPF.length = 0; FLARES.length = 0; STRANGERS.length = 0; applyGameOpts();
  const n = isMP() ? (isClient() ? 0 : clamp(NET.ai, 0, 5)) : clamp(SET.team - 1, 1, 5);
  const s0 = isMP() ? RP.size + 1 : 1;
  for (let i = 0; i < n; i++) { const s = SEATS[(s0 + i) % SEATS.length]; ALLY.push(mkAlly(i, false, s[0], s[1])); }
  if (isMP()) { const s0 = SEATS[NET.slot % SEATS.length]; P.x = s0[0]; P.z = s0[1]; for (const r of RP.values()) { const s = SEATS[r.slot % SEATS.length]; r.x = r.tx = s[0]; r.z = r.tz = s[1]; r.zone = 'house'; r.alive = true; } }
  closePanel();
  S.phase = 'intro'; S.cine = 0; S.cineStep = 0;
  $('menu').hidden = true; $('hud').hidden = false; setLetterbox(true);
  if (IS_TOUCH) $('touch').hidden = false;
  if (!isMP()) { P.x = SEATS[0][0]; P.z = SEATS[0][1]; } P.yaw = Math.PI / 2 + .15;
  $('fade').style.opacity = 0;
  HAKAN.on = false; if (CURTAINS) setCurtains(0);
  setModeNames(isDino());
  if (isDino()) { if (!isClient()) dinoNewGame(); return; }
  zombieWeapons();
  if (!isClient()) cineStart('intro');
}
function mkAlly(i, sold, x, z) {
  const rig = sold ? RIG.soldier : RIG.friends[i % 5];
  return { name: sold ? 'Asker ' + (['Yılmaz', 'Demir', 'Kaya', 'Çelik'][i % 4]) : rig.name, rig, sold, x, z, yaw: Math.PI / 2, hp: sold ? 160 : 100, maxhp: sold ? 160 : 100, alive: true, zone: P.zone || 'house', ph: R() * 6, cd: 0, lastNoiseT: -9, talkT: 3 + R() * 5, mode: 'follow', path: null, inside: false, task: [], spd: 0, stuck: 0, hurtT: 0 };
}
function mkCar(type, x, z, yaw) { return { type, x, z, yaw, spd: 0, hp: type === 'armored' ? 700 : 220, maxhp: type === 'armored' ? 700 : 220, dead: false, nT: 0 }; }
function setLetterbox(on) { $('lbTop').classList.toggle('on', on); $('lbBot').classList.toggle('on', on); $('hud').classList.toggle('cine', on); }

const CINE = [
  [.6, () => say('Kerem', 'Abi maç başlıyor, şunun sesini açsana.', 3)],
  [3.6, () => say('Selin', 'Bir dakika... Bu ne? Bütün kanallarda aynı şey var.', 3)],
  [6.4, () => { AU.alarm(); $('tvtxt').classList.add('on'); say('TELEFON', 'ACİL UYARI: Balistik füze tehdidi. Derhal sığınağa geçin. Bu bir tatbikat DEĞİLDİR.', 3.6, 'alert'); shake(.2); }],
  [10.2, () => { AU.siren(80); say('Burak', 'Aşağıdaki sığınağa! Ne bulursanız alın! YEMEK, SU, HER ŞEY!', 3); }],
  [12.6, () => { if (!isClient()) startScramble(); }],
];
function updateIntro(dt) {
  S.cine += dt;
  while (S.cineStep < CINE.length && S.cine >= CINE[S.cineStep][0]) CINE[S.cineStep++][1]();
  P.yaw = Math.PI / 2 + .15 - S.cine * .01; P.pitch = -.05 + Math.sin(S.cine * .4) * .02;
}
function skipIntro() { if (CS.on) { cineSkip(); return; } if (isClient()) { SUBQ.length = 0; subCur = null; return; } if (S && S.phase === 'intro') { while (S.cineStep < CINE.length) { const c = CINE[S.cineStep++]; if (S.cineStep >= 3) c[1](); } SUBQ.length = 0; subCur = null; } }
function startScramble() {
  if (S.phase !== 'intro') return;
  S.phase = 'scramble'; S.count = 60; S.ev = {}; setLetterbox(false); hev('scr'); $('tvtxt').classList.remove('on');
  $('count').hidden = false; $('br').style.visibility = 'hidden';
  // friends tasks
  const free = PROPS.slice().sort(() => R() - .5);
  ALLY.forEach((a, i) => { a.task = free.splice(0, 2 + (R() < .5 ? 1 : 0)).map(p => p.id); a.late = R() < .18; a.startDelay = rr(.5, 2.5); });
  toast('E basılı tut: eşyayı al · Hallway sonundaki SARI-SİYAH kapı: SIĞINAK', 6);
}
function updateScramble(dt) {
  S.count -= dt;
  const c = Math.max(0, S.count);
  $('count').textContent = c.toFixed(c < 10 ? 1 : 0);
  $('count').classList.toggle('red', c < 10);
  if (c < 40 && !S.ev.b1) { S.ev.b1 = 1; AU.noise(4, .7, .3, 300, 40, .5, 'lowpass', .9, .2); shake(.35); toast('Uzakta ilk patlama! Camlar titriyor.', 3); say('Deniz', 'Bu ne sesiydi?! ACELE EDİN!', 2); }
  if (c < 20 && !S.ev.b2) { S.ev.b2 = 1; S.flicker = 2; say('Selin', 'Işıklar gidiyor!', 2); }
  if (c < 10) { S.hbT = (S.hbT || 0) - dt; if (S.hbT <= 0) { S.hbT = .55; AU.heart(1); } }
  if (c <= 0 && !isClient()) blast();
}
function blast() {
  S.phase = 'blast'; S.bt = 0; $('count').hidden = true; $('br').style.visibility = ''; S.bdone = 0;
  AU.boom(); shake(2.5); hev('blast');
  const dead = [];
  if (!isClient()) for (const a of ALLY) if (!a.inside) { a.alive = false; dead.push(a.name); }
  S.blastDead = dead;
  if (P.zone === 'house' && isMP()) { $('flash').style.transition = 'none'; $('flash').style.opacity = 1; setTimeout(() => { $('flash').style.transition = 'opacity 3s'; $('flash').style.opacity = 0; }, 400); P.zone = 'bunker'; P.x = 497; P.z = 0; P.hp = 30; P.hurtT = 1; toast('Son anda biri seni kapıdan içeri çekti. Yanıklar içindesin.', 6); return; }
  if (P.zone === 'house') { $('flash').style.transition = 'none'; $('flash').style.opacity = 1; setTimeout(() => ending('kul'), 2600); return; }
  $('flash').style.transition = 'none'; $('flash').style.opacity = .35; setTimeout(() => { $('flash').style.transition = 'opacity 2s'; $('flash').style.opacity = 0; }, 60);
  for (let i = 0; i < 60; i++) dust(rr(495, 505), 2.5, rr(-4.5, 4.5), 1, [.5, .48, .44]);
  S.flicker = 5;
}
function updateBlast(dt) {
  S.bt += dt;
  if (P.zone === 'house') return;
  if (S.bt > 1.2 && S.bt < 4 && R() < .2) dust(rr(495, 505), 2.5, rr(-4.5, 4.5), 2);
  if (S.bt > 4.5 && !S.bdone && !isClient()) {
    S.bdone = 1;
    fade(() => {
      setPre(false); S.day = 3; startDay(true);
      if (S.blastDead.length) setTimeout(() => toast('Kapı kapandığında dışarıda kalanlar: ' + S.blastDead.join(', ') + '. Onları bir daha göremeyeceksin.', 7), 2400);
    }, 'İKİ GÜN SONRA');
  }
}
function startDay(first) {
  setPre(false); closePanel();
  for (const k of ['cloth', 'chem', 'meat', 'dirty', 'flares', 'walkie', 'nvg', 'fires']) if (S.inv[k] == null) S.inv[k] = 0;
  if (P.zmb && !S.flags.hc) { P.zmb = 0; P.zdead = 0; P.hp = 60; document.body.classList.remove('zmb'); setTimeout(() => toast('Ekip seni yakalayıp tedavi etti. Hâlâ titriyorsun ama insansın.', 6), 2500); }
  seasonDayStart(); dogSpawnHost();
  if (P.zmb) setTimeout(() => { if (P.zmb) becomeZombie(P.zmb === 2); }, 600);
  if (!isClient() && S.flags.up_med && S.day % 3 === 0) { S.inv.med++; setTimeout(() => toast('Revir 1 ilk yardım çantası hazırladı.', 3), 3000); }
  if (P.down) { P.down = false; P.hp = Math.max(P.hp, 35); }
  if (!P.alive) { P.alive = true; P.hp = Math.max(P.hp, 35); $('blood').style.opacity = 0; }
  if (isMP() && !isClient()) { hev('day', { first: !!first, txt: S.phase === 'blast' ? 'İKİ GÜN SONRA' : '' }); for (const r of RP.values()) { r.zone = 'bunker'; r.alive = true; } }
  S.phase = 'day'; P.zone = 'bunker'; P.x = 497.5; P.z = -2.6; P.yaw = -Math.PI / 2 - .4; P.pitch = 0; P.car = null; P.flOn = false; P.maskOn = false; P.st = 100;
  S.clock = 7; MONS = []; BOSS = null; S.radioOn = false; S.drops = [];
  for (const a of ALLY) a.zone = 'bunker';
  placeAllies([[496, -3.2, Math.PI], [501, 3.2, 0], [498.5, 3.2, 0], [496, 3.2, 0], [498.5, -3.2, Math.PI]]);
  if (isMP()) { const s0 = [[497.5, -2.6], [498.5, 2.4], [501, -2.4], [496, 2.4], [502, 2.4], [499, 0.8], [500.2, -.9], [503.5, -.6], [496.6, -.4], [501.6, 1.1]][NET.slot % 10]; P.x = s0[0]; P.z = s0[1]; }
  if (!isClient()) {
    if (S.day > 100) { ending('terk'); return; }
    if ((S.day >= 100 || S.flags.bossDead) && !HELI && !S.flags.heliGone) HELI = { t: 0 };
    checkpoint(); if (isMP() && NET.sock) NET.sock.emit('ck', CKPT); NET.dirty = true;
  }
  locBig('GÜN ' + S.day);
  if (S.flags.evlat && R() < .6) setTimeout(() => { say('??? Bilinmeyen frekans', pick(EVLAT_RADIO), 3.6, 'creepy'); AU.whisper && AU.whisper(1); }, 6000);
  if (BROAD[S.day]) setTimeout(() => toast('Radyodan cızırtı geliyor... Yeni bir yayın var.', 4), 1500);
  if (first) {
    setTimeout(() => (aliveAllies()[0] || !isMP()) && say(aliveAllies()[0] ? aliveAllies()[0].name : 'Sen', aliveAllies()[0] ? 'Hâlâ yaşıyoruz... değil mi?' : '(Sığınakta yalnızsın. Sadece jeneratörün uğultusu.)', 3.5), 1200);
    setTimeout(() => toast('Radyoyu dinle (masa). Günü bitirmek için yatağa yat.', 5), 3800);
  }
  if (S.day === 5) setTimeout(() => toast('Kapı artık açılabilir. Maske tak (G), erzak bul. Gece daha tehlikeli ama daha kârlı.', 6), 2500);
  if (S.day === 100) setTimeout(() => { btoast('100. GÜN · TAHLİYE: Helikopter stadyuma indi! Gün batımında kalkacak.', 8); AU.heliFly && AU.heliFly(); }, 2200);
  else if (S.day >= 90) setTimeout(() => toast('Tahliyeye ' + (100 - S.day) + ' gün kaldı.', 4), 2200);
  if (S.pendingEvent) { const e = S.pendingEvent; S.pendingEvent = null; if (e === 'scratch') setTimeout(() => AU.scratch(1), 900); }
}
function objective() {
  if (!S) return '';
  if (isDino()) { if (PORTAL.on) return 'PORTAL AÇIK! KAMPA KOŞ, PORTALA GİR!'; const o = []; if (!S.inv.w.axe) o.push('Taş balta yap (Üretim: odun + taş + lif)'); else if (!S.inv.w.spear && !S.inv.w.bow) o.push('Mızrak ya da yay yap'); if (S.clock >= 18) o.push('Kampa dön: ateşi yak, çadırda uyu'); if (S.inv.food < 3) o.push('Yiyecek bul: meyve, yumurta, av'); if (S.inv.water < 3) o.push('Nehirden su al, kaynat'); return (o[0] || 'Hayatta kal. Portala ' + (100 - S.day) + ' gün') + ''; }
  if (S.phase === 'scramble') return P.zone === 'house' ? 'Yemek, su ve malzeme topla. Koridor sonundaki sığınağa in!' : 'Ekibini bekle... ya da kapıyı kapat.';
  if (S.phase === 'siege') return 'Sürüye karşı dayan: ' + Math.ceil(S.siege.t) + ' sn';
  if (S.phase !== 'day') return '';
  const o = [];
  if (P.zmb) o.unshift(P.zdead ? 'Yeniden doğuyorsun...' : 'ZOMBİSİN: eski ekibini avla (sol tık: pençe)');
  if (P.traitor) o.unshift('GİZLİ: sen enfektesin (J: hain menüsü)' + (S.day >= P.traitor.turn ? ' · dönüşebilirsin' : ''));
  if (P.exiled && S.day < P.exiled) o.unshift('Sığınaktan atıldın: ' + (P.exiled - S.day) + ' gün');
  if (S.flags.q) o.push('GÖREV: ' + questName(S.flags.q) + (S.flags.q.have && (S.flags.q.k === 'fetch' || S.flags.q.k === 'child') ? ' → sığınağa götür' : ''));
  if (S.flags.bossDead || S.day >= 100) o.push(S.flags.heliGone ? 'Helikopter gitti...' : 'Stadyuma git, helikopter seni bekliyor (kuzey)' + (S.day >= 100 && !S.flags.bossDead ? ' · gün batımına kadar' : ''));
  else if (S.day >= 5) o.push('Tahliye: ' + (100 - S.day) + ' gün');
  else if (S.flags.boss) o.push('Reaktör kraterine git ve ANA\'yı öldür. Sırtındaki ve göğsündeki yeşil keselere ateş et');
  if (S.day < 5) o.push('Radyoyu dinle. Yatağa yatıp günü bitir');
  else {
    if (S.inv.food < aliveAllies().length + 1) o.push('Yiyecek bul (' + S.inv.food + '/' + (aliveAllies().length + 1) + ')');
    if (S.flags.market && !S.flags.marketSeen) o.push('Eski metroyu bul: laboratuvar pazarı (M: harita)');
    if (siegeDue()) o.push('BU GECE SÜRÜ GELİYOR: sığınağın çevresine barikat kur (B)');
    if (P.zone === 'out' && S.clock > 19.5) o.push('GECE: daha hızlılar ama iki kat ganimet. Sabaha karşı dön');
  }
  return o.join(' · ');
}

/* ================= RADIO ================= */
let staticLoop = null;
function playRadio() {
  if (isClient()) { if (!S.radioOn) csend({ t: 'act', a: 'radio' }); return; }
  if (S.radioOn) return;
  if (S.flags.radioBroken === S.day) { toast('Radyo bozuk. Kablolar koparılmış... Biri bunu bilerek yaptı.', 3); AU.play('static', .4); return; }
  let b = BROAD[S.day];
  if (!b || S.heard[S.day]) { if (R() < .35 || !b) b = { who: 'Afet ve Acil Durum Yayını', l: [pick(FILLER)] }; }
  if (!b) return;
  const lines = b.l.map(l => S.inv.radio ? l : l.replace(/[a-zçğıöşü]/g, ch => R() < .25 ? '·' : ch));
  hev('radio', { b: { who: b.who, creepy: b.creepy, stat: b.stat }, lines });
  radioRun(b, lines);
}
function radioRun(b, lines) {
  if (S.radioOn) return;
  S.radioOn = true; AU.init();
  staticLoop = AU.loop('static'); if (staticLoop) staticLoop.g.gain.value = b.stat ? .12 : .05;
  if (!S.inv.radio) say('', '(Radyon yok. Selin\'in telefonundaki cızırtılı FM\'den dinliyorsunuz.)', 3);
  let t = 0;
  lines.forEach((l, i) => {
    const d = Math.max(3, l.length * .075);
    setTimeout(() => { say(b.who, l, d - .2, b.creepy ? 'creepy' : 'radio'); AU.speak(l.replace(/\.\.\./g, ', '), b.creepy ? { pitch: .3, rate: .7 } : { pitch: .8, rate: .95 }); if (b.creepy) AU.whisper(1); }, t * 1000);
    t += d;
  });
  setTimeout(() => {
    S.radioOn = false; if (staticLoop) { staticLoop.stop(); staticLoop = null; }
    if (!isClient() && BROAD[S.day] && !S.heard[S.day]) { NET.dirty = true;
      S.heard[S.day] = 1; const u = BROAD[S.day].unlock;
      if (u === 'market') { S.flags.market = 1; btoast('Haritaya eklendi: LABORATUVAR PAZARI (eski metro)', 5); }
      if (u === 'boss') { S.flags.boss = 1; btoast('Haritaya eklendi: REAKTÖR KRATERİ, ANA', 5); }
      if (BROAD[S.day].warn) btoast('BU GECE SÜRÜ GELİYOR. Dışarıda sığınak girişine barikat kur (B tuşu).', 6);
    }
  }, t * 1000 + 300);
}

/* ================= DAY END ================= */
function aliveCount() { return 1 + aliveAllies().length + RP.size; }
function openSummary() {
  if (S.phase !== 'day') return;
  if (isClient()) { csend({ t: 'act', a: 'sleep' }); toast('Günü kurucu bitirir. Ona haber verildi.', 3); return; }
  if (siegeDue()) {
    panel(`<h2>Gece çöküyor</h2><p>Radyo uyarmıştı: sürü bu gece geliyor. Dışarıda sabaha kadar dayanmanız gerek. Kurduğun barikatlar, kiraladığın askerler, mermilerin... Hepsi bu gece için.</p>
    <p class="dim">Barikat: ${STRUCTS.length} parça · Ekip: ${aliveCount()} kişi · Mermi: ${S.inv.ammo.p}/${S.inv.ammo.s}/${S.inv.ammo.r}</p>
    <div class="row"><button data-a="siege">Nöbete çık</button><button class="ghost" data-a="close">Biraz daha hazırlan</button></div>`); return;
  }
  const n = aliveCount();
  const team = [`<li><b>Sen</b><span>${Math.round(P.hp)} can</span></li>`].concat(ALLY.map(a => `<li class="${a.alive ? '' : 'dead'}"><b>${a.name}</b><span>${a.alive ? Math.round(a.hp) + ' can' : 'öldü'}</span></li>`)).join('');
  panel(`<h2>Gün ${S.day} bitiyor</h2>
  <div class="cols"><div><h3>Erzak</h3><p class="big">${S.inv.food} <small>yiyecek</small> · ${S.inv.water} <small>su</small></p><p class="dim">${n} kişi · İlaç: ${S.inv.med} · Moral: ${Math.round(S.morale)}</p></div><div><h3>Ekip</h3><ul class="team">${team}</ul></div></div>
  <h3>Bu gece nasıl paylaştırılacak?</h3>
  <div class="row"><button data-a="sleep" data-v="full">Tam öğün <small>−${n} yiyecek, −${n} su</small></button><button data-a="sleep" data-v="half">Yarım öğün <small>−${Math.ceil(n / 2)} / −${Math.ceil(n / 2)}</small></button><button data-a="sleep" data-v="none">Aç yat <small>stok korunur</small></button></div>
  <div class="row"><button class="ghost" data-a="close">Vazgeç</button></div>`);
}
function sleep(mode) {
  const n = aliveCount();
  const mul = (S.flags.r_half ? 1.5 : 1), wmul = mul * (SEASON().k === 'summer' ? 1.5 : 1);
  const need = Math.ceil((mode === 'full' ? n : mode === 'half' ? Math.ceil(n / 2) : 0) * mul), needW = Math.ceil((mode === 'full' ? n : mode === 'half' ? Math.ceil(n / 2) : 0) * wmul);
  const f = Math.min(S.inv.food, need), w = Math.min(S.inv.water, needW);
  S.inv.food -= f; S.inv.water -= w;
  const fs = f / (n * mul), ws = w / (n * wmul);
  const dh = -38 * (1 - fs) - 48 * (1 - ws) + 18;
  const log = [];
  if (fs < 1 || ws < 1) log.push(fs + ws < .6 ? 'Midenizdeki kramplar uyutmadı. Herkes zayıfladı.' : 'Porsiyonlar küçüktü ama idare ettiniz.');
  else log.push('Karnınız doydu, biraz da olsa dinlendiniz.');
  P.hp = clamp(P.hp + dh, isMP() ? 5 : 0, 100);
  for (const a of ALLY) if (a.alive) { a.hp = clamp(a.hp + dh, 0, a.maxhp); }
  S.morale = clamp(S.morale + (fs + ws - 1.2) * 15, 0, 100);
  // events
  const ev = R();
  const al = aliveAllies().filter(a => !a.sold);
  if (ev < .22) { S.pendingEvent = 'scratch'; S.morale -= 8; log.push('Gece boyunca kapıda tırnak sesleri. Kimse gözünü kırpmadı.'); }
  else if (ev < .38 && S.inv.food > 0) { S.inv.food -= 1; log.push('Fareler erzağa girmiş. 1 yiyecek kaybettiniz.'); }
  else if (ev < .55 && al.length) { const a = pick(al); if (S.inv.med > 0) { S.inv.med--; log.push(a.name + ' ateşlendi. Bir ilk yardım çantası harcadınız.'); } else { a.hp -= 30; log.push(a.name + ' yüksek ateşle kıvrandı. İlaç yoktu.'); } }
  else if (ev < .7 && S.inv.cards) { S.morale += 10; log.push('Kart oynadınız. Birkaç saatliğine dünyanın bittiğini unuttunuz.'); }
  else if (al.length) { log.push(pick(al).name + ' eski günlerden bahsetti. Biraz güldünüz.'); S.morale += 4; }
  // auto heal
  for (const a of ALLY) if (a.alive && a.hp < 35 && S.inv.med > 0) { S.inv.med--; a.hp += 45; log.push(a.name + ' için ilk yardım çantası kullanıldı.'); }
  if (P.hp < 30 && S.inv.med > 0) { S.inv.med--; P.hp += 45; log.push('Kendi yaralarını sardın.'); }
  for (const a of ALLY) if (a.alive && a.hp <= 0) { a.alive = false; log.push('✝ ' + a.name + ' sabahı göremedi.'); S.morale -= 15; }
  P.rad = Math.max(0, P.rad - 45);
  if (S.flags.up_bed) P.hp = Math.min(100, P.hp + 20);
  P.san = Math.min(100, (P.san || 100) + 40); P.cold = 100;
  if (S.flags.doorOpen === S.day) { P.hp = Math.max(5, P.hp - 30); S.morale = Math.max(0, S.morale - 15); S.inv.food = Math.max(0, S.inv.food - 2); btoast('Gece biri kapıyı açık bırakmış! Zombiler girdi, zor kovaladınız. Herkes yaralı.', 7); }
  if (S.flags.nevD === S.day && S.flags.nev === 'knock' && !S.flags.up_door) { P.hp = Math.max(5, P.hp - 10); S.morale = Math.max(0, S.morale - 8); }
  if (P.hp <= 0) { closePanel(); ending('aclik'); return; }
  S.day++;
  hev('night', { log, dh });
  panel(`<h2>Gece</h2>${log.map(l => `<p>${l}</p>`).join('')}<div class="row"><button data-a="wake">Uyan · Gün ${S.day}</button></div>`);
}
function wake() { closePanel(); fade(() => startDay(false)); }

/* ================= SIEGE ================= */
function startSiege(fromNet) {
  closePanel();
  if (!fromNet) hev('siege');
  fade(() => {
    S.phase = 'siege'; S.siege = { t: 150, wave: 0, next: 4 }; S.clock = 22.5;
    P.zone = 'out'; P.x = isMP() ? -4 + NET.slot * 1.6 : 0; P.z = 9; P.yaw = Math.PI; P.car = null;
    placeAllies([[-2, 10], [2, 10], [0, 11.5], [-3, 8], [3, 8]]);
    if (!isClient()) MONS = [];
    locBig('KUŞATMA GECESİ');
    for (const [x, z] of [[-6, 14], [6, 14], [0, 18]]) { if (!LIGHTS.some(l => l.siege && l.x === x)) { addLight(x, 1.6, z, [1.5, .7, .25], .5, 'out', { siege: 1 }); FIRES.push({ x, y: 1.1, z, zone: 'out', mesh: 1 }); } }
    if (S.inv.flash && !P.flOn) toast('Karanlık! F: el feneri', 3);
    say(aliveAllies()[0] ? aliveAllies()[0].name : 'Sen', 'Geliyorlar... Herkes yerine!', 3);
  }, 'GECE 22:30');
}
function updateSiege(dt) {
  const s = S.siege; if (!s) return; s.t -= dt; s.next -= dt;
  S.clock = 22.5 + (150 - s.t) / 150 * 6;
  if (isClient()) return;
  if (s.next <= 0 && s.wave < 4) {
    s.wave++; s.next = 32; const a0 = R() * TAU;
    const n = 4 + s.wave * 2 + Math.min(10, Math.floor(S.day / 10) * 2) - (S.flags.up_door ? 2 : 0);
    for (let i = 0; i < n; i++) { const a = a0 + rr(-.7, .7), d = rr(48, 60); const m = spawnMon((i === 0 && s.wave >= 3) || (i % 7 === 3 && S.day >= 30) ? 'brute' : i % 4 === 0 ? 'crawler' : i % 5 === 1 ? 'screamer' : 'stalker', Math.sin(a) * d, Math.cos(a) * d); if (m) { m.state = 'invest'; m.tx = rr(-4, 4); m.tz = rr(-2, 8); } }
    AU.roar(.4); btoast('Dalga ' + s.wave + ' / 4', 2);
  }
  if (R() < dt * .3) noise(rr(-3, 3), rr(-4, 4), 60, null);
  if (s.t <= 0) {
    S.flags.siegeDone = 1; S.flags['sg' + S.day] = 1; S.phase = 'day';
    for (const m of MONS) m.flee = 1;
    toast('ŞAFAK SÖKTÜ. Dayanabildin! +150₺ (Rıza ödül koymuştu)', 6); S.inv.cash += 150; hev('siegeEnd');
    setTimeout(() => { toBunker(); setTimeout(openSummary, 700); }, 3000);
  }
}

/* ================= ENDINGS ================= */
function openFinal() {
  if (isClient()) { csend({ t: 'act', a: 'final' }); toast('Son kararı kurucu verecek. Ona haber verildi.', 4); return; }
  const nf = friendsAlive(), notes = S.inv.notes.length;
  panel(`<h2>Stadyum, son helikopter</h2><p>Pervaneler külü savuruyor. Bir asker sana el sallıyor: "Çabuk! Silahları bırakın, binin!"</p>
  <p class="dim">Hayatta kalan arkadaşlar: ${nf} · Bulunan gizli dosyalar: ${notes}/3 · İnşa edilen yapılar: ${STRUCTS.length}</p>
  <div class="col">
  <button data-a="end" data-v="board">Helikoptere bin</button>
  ${notes >= 3 ? '<button data-a="end" data-v="truth">Dosyaları pilotun önüne at</button>' : ''}
  <button data-a="end" data-v="stay">Kal ve şehri yeniden kur</button>
  <button class="ghost" data-a="close">Biraz bekle</button></div>`);
}
function finalChoice(v) {
  closePanel();
  if (v === 'board') ending(friendsAlive() ? 'tahliye' : 'yalniz');
  else if (v === 'truth') ending('gercek');
  else ending(STRUCTS.length >= 8 && aliveAllies().length ? 'sehir' : 'isik');
}
function ending(k) {
  if (isDino()) k = ({ olum: 'd_eaten', aclik: 'd_starve', terk: 'd_stay' })[k] || k;
  const e = ENDINGS[k]; if (S.phase !== 'ending') { try { recordRun(k); } catch (er) { } if (k === 'tahliye' || k === 'yalniz') unlock('tahliye'); if (e.d && S.flags.hc) hardcoreWipe(); }
  S.phase = 'ending'; if (!isClient()) hev('end', { end: k }); FOUND[k] = 1; try { localStorage.setItem('sn_end', JSON.stringify(FOUND)); } catch (er) { }
  stopEngine(); AU.hush(); if (staticLoop) { staticLoop.stop(); staticLoop = null; }
  const nf = Object.keys(FOUND).length;
  try { document.exitPointerLock && document.exitPointerLock(); } catch (er) { }
  panel(`<div class="end ${e.d ? 'death' : ''}"><p class="kick">${e.d ? 'ÖLDÜN' : 'SON'}</p><h1>${e.t}</h1><p class="lead">${e.x}</p>
  ${e.d && S.flags.hc ? '<p class="creepy">HARDCORE: kayıt silindi. Her şey en baştan.</p>' : ''}<p class="dim">Gün ${S.day} · ${isDino() ? "Avlanan dinozor" : "Öldürülen mutant"}: ${S.kills} · Hayatta kalan arkadaş: ${friendsAlive()} · Bulunan sonlar: ${nf}/${Object.keys(ENDINGS).length}</p>
  <div class="row">${isMP() ? (NET.host ? (e.d ? '<button data-a="load">Son günden devam (herkes)</button>' : '') + '<button data-a="lobby">Lobiye dön</button>' : '<button data-a="lobby">Lobiye dön</button>') : (k === 'kul' ? '<button data-a="new">Tekrar dene</button>' : e.d ? '<button data-a="load">Son günden devam</button>' : '') + `<button class="${e.d ? 'ghost' : ''}" data-a="new">Yeni oyun</button>`}<button class="ghost" data-a="menu">Ana menü</button></div></div>`, 'endp');
}

/* ================= SAVE ================= */
let CKPT = null;
function snapshot() {
  return JSON.stringify({
    S: Object.assign({}, S, { ui: null, cine: 0, siege: null, radioOn: false }),
    P: { hp: P.hp, rad: P.rad, batt: P.batt, filterT: P.filterT, w: P.w },
    A: ALLY.map(a => ({ name: a.name, sold: a.sold, hp: a.hp, alive: a.alive, i: RIG.friends.indexOf(a.rig) })),
    ST: STRUCTS.map(s => ({ type: s.type, x: s.x, z: s.z, rot: s.rot, hp: s.hp })), DT: isDino() ? arkSnap() : [],
    CA: CARS.map(c => ({ type: c.type, x: c.x, z: c.z, yaw: c.yaw, hp: c.hp, dead: c.dead }))
  });
}
function checkpoint() { CKPT = snapshot(); try { localStorage.setItem('sn_save', CKPT); } catch (e) { } }
function loadSnap(js) {
  const d = JSON.parse(js); AU.init();
  S = d.S; resetPlayer(); Object.assign(P, d.P); setPre(false);
  ALLY = d.A.map((a, i) => { const o = mkAlly(a.i >= 0 ? a.i : i, a.sold, 497, 0); o.name = a.name; o.hp = a.hp; o.alive = a.alive; return o; });
  for (const st of STRUCTS) if (st.col) st.col.dead = true; STRUCTS = [];
  for (const l of LIGHTS) if (l.st) l.on = false;
  NET.stid = 0; for (const s of d.ST) placeStruct(s.type, s.x, s.z, s.rot, s.hp);
  resetWorldObjs();
  CARS = d.CA.map(c => Object.assign(mkCar(c.type, c.x, c.z, c.yaw), { hp: c.hp, dead: c.dead }));
  MONS = []; PARTS = []; BOSS = null; NET.base = null; if (isClient()) ALLY = [];
  if (isMP() && !isClient()) for (const r of RP.values()) { r.alive = true; r.zone = 'bunker'; }
  $('menu').hidden = true; $('hud').hidden = false; $('count').hidden = true; setLetterbox(false); closePanel();
  if (IS_TOUCH) $('touch').hidden = false;
  if (S.flags && S.flags.dino) { dinoLoad(d); return; }
  startDay(false);
}

/* ================= PANEL / UI ================= */
function panel(html, cls) {
  const p = $('panel'); p.className = cls || ''; p.innerHTML = '<div class="pin">' + html + '</div>'; p.hidden = false; S && (S.ui = 'panel');
  try { document.exitPointerLock && document.exitPointerLock(); } catch (e) { }
}
function closePanel() { $('panel').hidden = true; if (S) S.ui = null; }
function readNote(n) {
  if (!S.inv.notes.includes(n)) S.inv.notes.push(n); AU.pickup();
  const N = NOTES[n];
  panel(`<div class="note"><p class="kick">GİZLİ BELGE ${S.inv.notes.length}/3</p><h2>${N.t}</h2><p>${N.b}</p></div><div class="row"><button data-a="close">Kapat</button></div>`);
}
const SHOP = {
  riza: { name: 'Rıza', sub: 'Silah, mermi, hurda', items: [
    { n: 'Tabanca (9mm)', p: 120, c: () => !S.inv.w.pistol, g: i => { i.w.pistol = 1; i.mag.pistol = 12; } },
    { n: 'Pompalı av tüfeği', p: 220, c: () => !S.inv.w.shotgun, g: i => { i.w.shotgun = 1; i.mag.shotgun = 6; } },
    { n: 'Piyade tüfeği (otomatik)', p: 420, c: () => !S.inv.w.rifle, g: i => { i.w.rifle = 1; i.mag.rifle = 30; } },
    { n: '9mm mermi ×12', p: 25, g: i => i.ammo.p += 12 }, { n: 'Fişek ×6', p: 30, g: i => i.ammo.s += 6 }, { n: 'Tüfek mermisi ×30', p: 60, g: i => i.ammo.r += 30 },
    { n: 'Hurda metal sat (−5)', p: -30, c: () => S.inv.metal >= 5, g: i => i.metal -= 5 }, { n: 'Odun sat (−5)', p: -15, c: () => S.inv.wood >= 5, g: i => i.wood -= 5 },
    { n: 'PAZARI DEVRAL', p: 1500, h: 1, c: () => S.flags.bossDead, g: () => setTimeout(() => ending('kral'), 200) }] },
  doc: { name: 'Doktor Nermin', sub: 'İlaç ve erzak', items: [
    { n: 'İlk yardım çantası', p: 50, g: i => i.med++ }, { n: 'Maske filtresi', p: 30, g: i => i.filters++ }, { n: 'Gaz maskesi', p: 80, c: () => !S.inv.mask, g: i => { i.mask = 1; i.filters++; } },
    { n: 'Konserve ×2', p: 25, g: i => i.food += 2 }, { n: 'Su ×2', p: 20, g: i => i.water += 2 }, { n: 'Pil ×2', p: 15, g: i => i.batt += 2 }, { n: 'El feneri', p: 40, c: () => !S.inv.flash, g: i => i.flash = 1 },
    { n: 'Kart destesi (moral)', p: 20, c: () => !S.inv.cards, g: i => i.cards = 1 }] },
  cmd: { name: 'Komutan Yaşar', sub: 'Asker ve araç', items: [
    { n: 'Asker kirala (tüfekli, zırhlı)', p: 350, h: 1, c: () => ALLY.filter(a => a.sold && a.alive).length < 3, g: () => { const a = mkAlly(ALLY.filter(x => x.sold).length, true, -484, rr(-2, 2)); a.zone = 'market'; ALLY.push(a); say(a.name, 'Emrindeyim. Sessiz ol, ben de sessiz olayım.', 3); } },
    { n: 'Zırhlı araç (metro çıkışında)', p: 900, h: 1, c: () => !CARS.some(c => c.type === 'armored' && !c.dead), g: () => { CARS.push(mkCar('armored', -78, 60, Math.PI / 2)); toast('Zırhlı araç metro çıkışında seni bekliyor.', 4); } },
    { n: 'Yaralı askerleri tedavi et', p: 60, h: 1, c: () => ALLY.some(a => a.sold && a.alive && a.hp < a.maxhp), g: () => ALLY.forEach(a => { if (a.sold && a.alive) a.hp = a.maxhp; }) }] }
};
let shopWho = null;
function openShop(w) {
  shopWho = w; const sh = SHOP[w];
  const rows = sh.items.filter(it => !it.c || it.c()).map((it, i) => { const idx = sh.items.indexOf(it); const can = it.p <= S.inv.cash; return `<button class="item" data-a="buy" data-v="${idx}" ${can ? '' : 'disabled'}><span>${it.n}</span><b>${it.p < 0 ? '+' + (-it.p) : it.p}₺</b></button>`; }).join('');
  panel(`<h2>${sh.name}</h2><p class="dim">${sh.sub} · Paran: <b>${S.inv.cash}₺</b> · Metal ${S.inv.metal} · Odun ${S.inv.wood}</p><div class="shop">${rows}</div><div class="row"><button class="ghost" data-a="close">Kapat</button></div>`);
}
function buy(i) {
  const it = SHOP[shopWho].items[i]; if (!it || it.p > S.inv.cash) return; if (it.c && !it.c()) return;
  S.inv.cash -= it.p; AU.ui(); AU.pickup();
  if (it.h && isClient()) { csend({ t: 'act', a: 'buy', who: shopWho, i }); toast('Satın alındı', 2); } else { it.g(S.inv); NET.dirty = true; }
  openShop(shopWho);
}
const ACT = {
  dsleep: () => dinoSleep(), ddex: () => dexPanel(),
  order: v => teamOrder(v),
  close: closePanel, sleep: v => sleep(v), wake, siege: startSiege, end: v => finalChoice(v), buy: v => buy(+v),
  new: () => { closePanel(); startNewGame(); }, menu: () => { closePanel(); if (isMP() || NET.code) mpLeave(); toMenu(); },
  mpcreate: mpCreate, mpjoin: () => mpJoin(), mpjoinc: v => mpJoin(v), mprefresh: () => mpRefresh(), mpdel: v => mpDelete(v), mpstart: mpStart, mpleave: mpLeave, lobby: () => { closePanel(); toMenu(); if (NET.host && NET.sock) NET.sock.emit('unstart'); NET.on = false; mpPanel(); },
  'ai+': () => NET.sock && NET.sock.emit('ai', NET.ai + 1), 'ai-': () => NET.sock && NET.sock.emit('ai', NET.ai - 1),
  mpcopy: () => { try { navigator.clipboard.writeText(NET.code); toast('Kod kopyalandı: ' + NET.code, 2); } catch (e) { toast('Kod: ' + NET.code, 3); } },
  load: () => { if (isClient()) return; const s = CKPT || (() => { try { return localStorage.getItem('sn_save'); } catch (e) { return null; } })(); if (s) loadSnap(s); else startNewGame(); },
  resume: () => { closePanel(); },
  settings: () => settingsPanel('pause'), rulesok: () => { closePanel(); mpPanel(); }, ngopt: v => ngOpt(v), ngstart: () => { closePanel(); startNewGame(); }, sab: v => sabotage(v), vote: v => { closePanel(); if (String(v).startsWith('ai')) aiVote(+String(v).slice(2)); else hostDo('vote', { v }); }, trmenu: () => traitorPanel(), photo: () => photoToggle(true), phf: () => photoCycle(), phshot: () => photoCapture(), phexit: () => photoToggle(false), rules: () => { $('panel').dataset.lobby = '1'; newGamePanel(true); }, craft: v => craftDo(v), sgr: v => strangerGive(v), qacc: v => { hostDo('qacc', { i: +v }); setTimeout(questBoard, 300); }, qdrop: () => { hostDo('qdrop'); closePanel(); }, upg: v => upgradeBuy(v), iuse: v => invUse(v), equip: v => { selectWeapon(v); invPanel(); }, rnote: v => readNote(+v), opt: v => setOpt(v), micT: () => { toggleMic().then(() => settingsPanel()); },
  setBack: () => { if (setFrom === 'pause') { closePanel(); pauseMenu(); } else closePanel(); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; AU.init(); AU.ui(); const f = ACT[b.dataset.a]; if (f) f(b.dataset.v); });
/* ---------- inventory ---------- */
function invPanel() {
  if (!S || S.phase === 'menu' || S.phase === 'ending' || S.phase === 'intro') return;
  const i = S.inv, W = (k, extra) => { const w = WEAP[k], own = i.w[k]; return `<div class="ic ${own ? '' : 'off'} ${P.w === k ? 'sel' : ''}"><b>${w.name}</b><span>${own ? (w.melee ? (k === 'axe' ? 'Ağaç keser' : 'Her zaman') : `${i.mag[k]} / ${i.ammo[w.ammo]} mermi`) : 'Yok'}</span>${own && P.w !== k ? `<button data-a="equip" data-v="${k}">Kuşan</button>` : own ? '<em>Elinde</em>' : ''}</div>`; };
  const C = (name, n, sub, act, lab) => `<div class="ic ${n ? '' : 'off'}"><b>${name}</b><span>${typeof n === 'number' ? '×' + n : n}${sub ? ' · ' + sub : ''}</span>${act && n ? `<button data-a="iuse" data-v="${act}">${lab}</button>` : ''}</div>`;
  panel(`<h2>Envanter <small class="dim">· ${i.cash}₺</small></h2>
  <h3>Silahlar</h3><div class="igrid">${WLIST.filter(k => !['spear', 'bow', 'club', 'tbow', 'bola'].includes(k) || isDino()).map(k => W(k)).join('')}</div>
  <h3>Hayatta kalma <small class="dim">(yiyecek ve su ekibin ortak deposu)</small></h3><div class="igrid">
  ${C('Yiyecek', i.food, '+15 can', 'eat', 'Ye')}${C('Su', i.water, '+kondisyon', 'drink', 'İç')}${C('İlk yardım', i.med, '+50 can', 'med', 'Kullan')}
  ${C('Gaz maskesi', i.mask ? (P.maskOn ? 'takılı' : 'çantada') : 0, i.filters + ' filtre', i.mask ? 'mask' : null, P.maskOn ? 'Çıkar' : 'Tak')}
  ${C('El feneri', i.flash ? '%' + Math.ceil(P.batt) : 0, i.batt + ' yedek pil', i.flash ? 'flash' : null, P.flOn ? 'Kapat' : 'Aç')}
  ${C('Radyo', i.radio ? 'var' : 0, 'sığınakta dinlenir')}${C('Telsiz', i.walkie ? 'var' : 0, 'Y basılı: konuş')}${C('Gece görüş', i.nvg ? 'var' : 0, 'N tuşu', i.nvg ? 'nv' : null, P.nv ? 'Kapat' : 'Aç')}${C('İşaret fişeği', i.flares, 'X: at', 'flare', 'At')}${C('Kamp ateşi', i.fires || 0, 'ısınma', 'fire', 'Yak')}${C('Kart destesi', i.cards ? 'var' : 0, 'moral')}</div>
  <h3>Malzeme <small class="dim">(K: üretim)</small></h3><div class="igrid">${C('Odun', i.wood, 'inşa / üretim')}${C('Hurda metal', i.metal, 'inşa / üretim')}${C('Kumaş', i.cloth, 'sargı, filtre')}${C('Kimyasal', i.chem, 'mermi, ilaç')}${C('Çiğ et', i.meat, 'pişirince yiyecek')}${C('Kirli su', i.dirty, 'kaynatınca su')}${C('9mm mermi', i.ammo.p)}${C('Fişek', i.ammo.s)}${C('Tüfek mermisi', i.ammo.r)}</div>
  <h3>Gizli belgeler ${i.notes.length}/3</h3><div class="igrid">${[1, 2, 3].map(n => i.notes.includes(n) ? `<div class="ic"><b>${NOTES[n].t}</b><button data-a="rnote" data-v="${n}">Oku</button></div>` : `<div class="ic off"><b>???</b><span>Bulunmadı</span></div>`).join('')}</div>
  <div class="row"><button data-a="close">Kapat (I)</button></div>`, 'invp');
}
function invUse(k) {
  const i = S.inv;
  if (k === 'eat' && i.food > 0) { if (P.hp >= 100) { toast('Karnın tok, canın dolu.', 2); return; } i.food--; P.hp = Math.min(100, P.hp + 15); AU.pickup(); vmAction('heal', .9); toast('Bir konserve yedin: +15 can', 2); }
  else if (k === 'drink' && i.water > 0) { i.water--; P.st = 100; P.hp = Math.min(100, P.hp + 5); AU.pickup(); toast('Su içtin: kondisyon doldu', 2); }
  else if (k === 'med') useMed();
  else if (k === 'mask') toggleMask();
  else if (k === 'flash') toggleFlash();
  else if (k === 'nv') toggleNV();
  else if (k === 'flare') { closePanel(); throwFlare(); return; }
  else if (k === 'fire') { lightFire(); return; }
  invPanel();
}
/* ---------- crafting ---------- */
const RES_N = { wood: 'odun', metal: 'metal', cloth: 'kumaş', chem: 'kimyasal', meat: 'çiğ et', dirty: 'kirli su', batt: 'pil', food: 'yiyecek', cash: '₺', hide: 'deri', bone: 'kemik', berry: 'meyve', narko: 'narkotik', seed: 'tohum', water: 'su', saddle: 'eyer' };
// the same resources go by other names in the Cretaceous: metal is stone, cloth is plant fibre
function setModeNames(dino) {
  Object.assign(RES_N, dino ? { metal: 'taş', cloth: 'lif', chem: 'reçine' } : { metal: 'metal', cloth: 'kumaş', chem: 'kimyasal' });
  BT[0].n = dino ? 'Kütük duvar' : 'Ahşap duvar'; BT[1].n = dino ? 'Taş duvar' : 'Metal duvar'; BT[2].n = dino ? 'Kazıklı barikat' : 'Dikenli barikat'; BT[3].n = dino ? 'Meşale direği (ışık)' : 'Ateş kazanı (ışık)';
}
const CRAFT = [
  { g: 'Yiyecek ve su', ic: 'campfire', l: [
    { id: 'cook', n: 'Et pişir', ic: 'meat', c: { meat: 2, wood: 1 }, d: '+2 yiyecek', f: i => i.food += 2 },
    { id: 'boil', n: 'Su kaynat', ic: 'droplet', c: { dirty: 2, wood: 1 }, d: '+2 temiz su', f: i => i.water += 2 },
    { id: 'stew', n: 'Büyük kazan çorba', ic: 'flame', c: { meat: 3, dirty: 2, wood: 2 }, d: '+4 yiyecek, +1 su', f: i => { i.food += 4; i.water += 1; } }] },
  { g: 'Tıbbi', ic: 'first-aid-kit', l: [
    { id: 'med', n: 'İlk yardım', ic: 'first-aid-kit', c: { cloth: 2, chem: 1 }, d: '+1 ilk yardım (+50 can)', f: i => i.med += 1 },
    { id: 'filter', n: 'Maske filtresi', ic: 'filter', c: { cloth: 1, chem: 1 }, d: '+1 filtre', f: i => i.filters += 1 },
    { id: 'mask', n: 'Gaz maskesi', ic: 'mask', c: { cloth: 3, metal: 2, chem: 1 }, d: 'Radyasyondan korur', f: i => { i.mask = 1; i.filters += 1; }, ok: i => !i.mask }] },
  { g: 'Mühimmat', ic: 'target', l: [
    { id: 'ap', n: '9mm mermi ×12', ic: 'target', c: { metal: 2, chem: 1 }, d: 'Tabanca', f: i => i.ammo.p += 12 },
    { id: 'as', n: 'Fişek ×6', ic: 'target', c: { metal: 2, chem: 1, cloth: 1 }, d: 'Pompalı', f: i => i.ammo.s += 6 },
    { id: 'ar', n: 'Tüfek mermisi ×10', ic: 'target', c: { metal: 3, chem: 2 }, d: 'Piyade tüfeği', f: i => i.ammo.r += 10 },
    { id: 'bat', n: 'Pil', ic: 'battery-2', c: { metal: 1, chem: 2 }, d: 'Fener için', f: i => i.batt += 1 },
    { id: 'fire', n: 'Kamp ateşi', ic: 'campfire', c: { wood: 4 }, d: 'Envanterden yak: ısıtır, akıl sağlığını düzeltir', f: i => i.fires = (i.fires || 0) + 1 },
    { id: 'flare', n: 'İşaret fişeği ×2', ic: 'flame', c: { chem: 1, cloth: 1 }, d: 'X: at. Kırmızı ışık, zombileri kendine çeker', f: i => i.flares += 2 }] },
  { g: 'Ekipman', ic: 'backpack', l: [
    { id: 'walkie', n: 'Telsiz', ic: 'microphone', c: { metal: 3, chem: 1, batt: 2 }, d: 'Y (basılı): uzaktaki takıma konuş. Cızırtısını zombiler de duyar', f: i => i.walkie = 1, ok: i => !i.walkie },
    { id: 'nvg', n: 'Gece görüş gözlüğü', ic: 'moon', c: { metal: 4, chem: 3, batt: 2, cash: 120 }, d: 'N: karanlıkta gör. Pil harcar', f: i => i.nvg = 1, ok: i => !i.nvg }] },
  { g: 'Silahlar', ic: 'sword', l: [
    { id: 'axe', n: 'Balta', ic: 'axe', c: { wood: 3, metal: 2 }, d: 'Sessiz yakın dövüş, ağaç keser', f: i => i.w.axe = 1, ok: i => !i.w.axe },
    { id: 'pistol', n: 'Tabanca', ic: 'target', c: { metal: 6, chem: 2 }, d: '12 mermilik şarjör', f: i => { i.w.pistol = 1; i.mag.pistol = 0; i.ammo.p += 12; }, ok: i => !i.w.pistol },
    { id: 'shotgun', n: 'Pompalı tüfek', ic: 'target', c: { metal: 10, wood: 4, chem: 3 }, d: 'Yakında devleri bile durdurur', f: i => { i.w.shotgun = 1; i.mag.shotgun = 0; i.ammo.s += 6; }, ok: i => !i.w.shotgun },
    { id: 'rifle', n: 'Piyade tüfeği', ic: 'target', c: { metal: 16, wood: 4, chem: 5 }, d: 'Uzak menzil', f: i => { i.w.rifle = 1; i.mag.rifle = 0; i.ammo.r += 10; }, ok: i => !i.w.rifle }] },
  { g: 'Araç', ic: 'car', l: [
    { id: 'car', n: 'Hurda kamyonet', ic: 'car', c: { metal: 20, wood: 6, chem: 4, batt: 2 }, d: 'Sığınak kapısına park edilir', car: 'pickup', ok: () => CARS.filter(c => !c.dead).length < 4 },
    { id: 'armor', n: 'Zırhlı araç', ic: 'tank', c: { metal: 45, chem: 10, batt: 4, cash: 300 }, d: 'Çok dayanıklı, zombi ezer', car: 'armored', ok: () => CARS.filter(c => !c.dead).length < 4 },
    { id: 'fix', n: 'Araç tamiri', ic: 'tool', c: { metal: 6, chem: 1 }, d: 'En yakın aracı tamir eder', fix: 1, ok: () => CARS.some(c => !c.dead && c.hp < c.maxhp) },
    { id: 'carmor', n: 'Zırh kaplama', ic: 'shield', c: { metal: 15, chem: 2 }, d: 'Yakındaki araç: hasar yarıya iner', f: () => carUpgrade(1), ok: () => { const c = nearestCar(); return c && !(c.up & 1); } },
    { id: 'cram', n: 'Ezici tampon', ic: 'barrier-block', c: { metal: 12, wood: 4 }, d: 'Yakındaki araç: zombileri biçer, yavaşlamaz', f: () => carUpgrade(2), ok: () => { const c = nearestCar(); return c && !(c.up & 2); } },
    { id: 'cgun', n: 'Tavan makinelisi', ic: 'target', c: { metal: 18, chem: 4, cash: 200 }, d: 'Sürerken ateş et (tüfek mermisi)', f: () => carUpgrade(4), ok: () => { const c = nearestCar(); return c && !(c.up & 4); } }] }];
const craftList = () => isDino() ? DCRAFT : CRAFT;
const crafty = (k, v) => k === 'cash' ? S.inv.cash >= v : (S.inv[k] || 0) >= v;
const ccost = r => S.flags && S.flags.up_shop ? Object.fromEntries(Object.entries(r.c).map(([k, v]) => [k, k === 'cash' ? v : Math.max(1, Math.ceil(v * .75))])) : r.c;
function craftPanel() {
  if (!S || S.phase === 'menu' || S.phase === 'ending' || S.phase === 'intro') return;
  const i = S.inv;
  const res = (isDino() ? ['wood', 'metal', 'cloth', 'hide', 'bone', 'meat', 'berry', 'narko', 'seed', 'dirty'] : ['wood', 'metal', 'cloth', 'chem', 'meat', 'dirty', 'batt']).map(k => `<span class="rs">${RES_N[k]} <b>${i[k] || 0}</b></span>`).join('');
  panel(`<h2>Üretim</h2>${isDino() ? `<div class="row"><button data-a="dark">Karakter · Sv ${arkS().lv} (${arkS().ep} EP)</button><button data-a="dtames">Evciller</button></div>` : ''}<p class="dim rsl">${res}<span class="rs">para <b>${i.cash}₺</b></span></p>` + craftList().map(g => `<h3>${ic(g.ic)} ${g.g}</h3><div class="igrid">` + g.l.map(r => {
    const can = Object.entries(ccost(r)).every(([k, v]) => crafty(k, v)) && (!r.ok || r.ok(i));
    const cost = Object.entries(ccost(r)).map(([k, v]) => `<em class="${crafty(k, v) ? '' : 'no'}">${v} ${RES_N[k]}</em>`).join(' ');
    if (!engKnown(r.id)) { const e = ENG[r.id], A = arkS(); return `<div class="ic cr off"><b>${ic(r.ic)}${r.n}</b><span>🔒 Engram: Sv ${e[0]} · ${e[1]} EP</span><button data-a="dlearn" data-v="${r.id}" ${A.lv >= e[0] && A.ep >= e[1] ? '' : 'disabled'}>Öğren</button></div>`; }
    return `<div class="ic cr ${can ? '' : 'off'}"><b>${ic(r.ic)}${r.n}</b><span>${r.d}</span><span class="cost">${cost}</span><button data-a="craft" data-v="${r.id}" ${can ? '' : 'disabled'}>Üret</button></div>`;
  }).join('') + '</div>').join('') + `<div class="row"><button data-a="close">Kapat (K)</button></div>`, 'invp craftp');
}
function craftDo(id) {
  let r = null; for (const g of craftList()) for (const x of g.l) if (x.id === id) r = x;
  if (!r) return; const i = S.inv;
  if (!engKnown(id)) { toast('Engram öğrenilmedi: Karakter (L)', 2); return; }
  if (!Object.entries(ccost(r)).every(([k, v]) => crafty(k, v)) || (r.ok && !r.ok(i))) { toast('Malzeme yetersiz', 1.5); return; }
  for (const [k, v] of Object.entries(ccost(r))) i[k] -= v;
  if (r.f) r.f(i);
  if (r.car || r.fix) { if (isClient()) csend({ t: 'act', a: 'craftw', k: r.car || 'fix' }); else craftWorld(r.car || 'fix'); }
  AU.chop(); setTimeout(() => AU.metal(), 250); vmAction('pickup', .5); NET.dirty = true;
  toast('Üretildi: ' + r.n, 2); arkXP(4); craftPanel();
}
function craftWorld(k) {
  if (k === 'fix') { let best = null, bd = 1e9; for (const c of CARS) if (!c.dead) { const d = Math.hypot(c.x - P.x, c.z - P.z); if (d < bd) { bd = d; best = c; } } if (best) best.hp = best.maxhp; }
  else { const n = CARS.filter(c => !c.dead).length; CARS.push(mkCar(k, -6 + n * 4.5, 22, Math.PI / 2)); btoast((k === 'armored' ? 'Zırhlı araç' : 'Kamyonet') + ' sığınak kapısının önünde hazır.', 4); }
  NET.dirty = true;
}
/* ---------- in-game settings ---------- */
const OPTS = {
  preset: { n: 'Hazır ayar', vals: PRESET_ORDER, lab: v => QUALS[v].name, get: () => SET.q, set: v => applyPreset(v) },
  cap: { n: 'FPS sınırı', vals: [0, 60, 45, 30], lab: v => v ? v + ' FPS' : 'Sınırsız', get: () => SET.cap, set: v => { SET.cap = v; }, d: '30 FPS telefonu çok daha az ısıtır ve şarjı uzatır.' },
  cool: { n: 'Isınma önleyici', vals: [true, false], lab: v => v ? 'Açık' : 'Kapalı', get: () => SET.cool, set: v => { SET.cool = v; ADAPT.k = 1; }, d: 'Oyun kasarsa çözünürlüğü kendiliğinden düşürür, menüdeyken ekranı yavaşlatır. Telefon ısınıyorsa açık tut.' },
  g_scale: { n: 'Çözünürlük', vals: [.5, .6, .7, .85, 1], lab: v => '%' + Math.round(v * 100), d: 'Düşürmek telefonda en çok hız kazandıran ayar.' },
  g_dpr: { n: 'Keskinlik', vals: [1, 1.25, 1.5, 2], lab: v => v + 'x', d: 'Yüksek ekranlarda daha net, ama daha ağır.' },
  g_shadow: { n: 'Gölgeler', vals: [0, 1, 2], lab: v => ['Kapalı', 'Güneş', 'Güneş + fener'][v] },
  g_post: { n: 'Sinematik efektler', vals: [0, 1], lab: v => v ? 'Açık' : 'Kapalı', d: 'Renk ayarı, vinyet, film greni, renk kayması.' },
  g_bloom: { n: 'Işık parlaması', vals: [0, 1], lab: v => v ? 'Açık' : 'Kapalı', d: 'Bazı telefonlarda ekranı karartabilir; olursa kapat.' },
  g_grit: { n: 'Film greni', vals: [0, 1], lab: v => v ? 'Açık' : 'Kapalı' },
  g_shafts: { n: 'Işık huzmeleri', vals: [0, 1], lab: v => v ? 'Açık' : 'Kapalı', d: 'Fenerin ve lambaların sisteki ışık hüzmesi.' },
  g_ao: { n: 'Ortam gölgesi (AO)', vals: [0, 1], lab: v => v ? 'Açık' : 'Kapalı', d: 'Köşelerde yumuşak gölge. Çok ağır: sadece güçlü cihazlar.' },
  g_rag: { n: 'Fiziksel ölüm (ragdoll)', vals: [0, 1], lab: v => v ? 'Açık' : 'Kapalı', d: 'Cesetler vurulduğu yöne fiziksel olarak düşer.' },
  g_gore: { n: 'Vahşet', vals: [0, 1], lab: v => v ? 'Açık' : 'Kapalı', d: 'Kafa ve kol kopması, et parçaları.' },
  g_ash: { n: 'Kül yağışı', vals: [0, 120, 260, 420, 650], lab: v => ['Yok', 'Az', 'Orta', 'Yoğun', 'Fırtına'][[0, 120, 260, 420, 650].indexOf(v)] || v },
  g_fogk: { n: 'Görüş mesafesi', vals: [1.25, 1.1, 1, .88, .75], lab: v => ({ 1.25: 'Çok yakın', 1.1: 'Yakın', 1: 'Normal', .88: 'Uzak', .75: 'Çok uzak' })[v] || v },
  aim: { n: 'Nişan kilidi', vals: ['off', 'manual', 'auto'], lab: v => ({ off: 'Kapalı', manual: 'Tuşla kilitle', auto: 'Otomatik (kilitle + ateş)' })[v], get: () => SET.aim || 'off', set: v => { SET.aim = v; AIM.t = null; document.body.classList.toggle('aimbtn', v === 'manual'); }, d: 'Tuşla: hedef düğmesine (PC: X) basınca en yakın zombiye kilitlenir. Otomatik: görüşe giren zombiye kendisi döner ve ateş eder.' },
  micMode: { n: 'Mikrofon modu', vals: ['auto', 'ptt', 'open'], lab: v => ({ auto: 'Konuşunca açılır', ptt: 'Bas-konuş', open: 'Hep açık' })[v], get: () => SET.micMode || 'auto', set: v => { SET.micMode = v; VC.ptt = false; }, d: 'Bas-konuş: mikrofon tuşunu (PC: T) basılı tutarken duyulursun. Gürültüde en temizi.' },
  micGate: { n: 'Mikrofon hassasiyeti', vals: [.6, 1, 1.6, 2.4], lab: v => ({ .6: 'Çok hassas', 1: 'Normal', 1.6: 'Az hassas', 2.4: 'Sadece net ses' })[v], get: () => SET.micGate || 1, set: v => { SET.micGate = v; }, d: 'Arka plan sesi seni açıyorsa azalt. Sesin kesiliyorsa artır.' },
  voice: { n: 'Radyo seslendirme', vals: [true, false], lab: v => v ? 'Açık' : 'Kapalı', get: () => SET.voice, set: v => { SET.voice = v; } },
  fps: { n: 'FPS göstergesi', vals: [false, true], lab: v => v ? 'Açık' : 'Kapalı', get: () => SET.fps, set: v => { SET.fps = v; } }
};
const SLIDERS = {
  fov: { n: 'Görüş açısı', min: 60, max: 95, step: 1, lab: v => Math.round(v) + '°' },
  sens: { n: 'Bakış hassasiyeti', min: .3, max: 2.5, step: .05, lab: v => (+v).toFixed(2) },
  vol: { n: 'Ses seviyesi', min: 0, max: 1, step: .05, lab: v => '%' + Math.round(v * 100) },
  mus: { n: 'Müzik', min: 0, max: 1, step: .05, lab: v => '%' + Math.round(v * 100) }
};
let setFrom = null;
function settingsPanel(from) {
  if (from) setFrom = from;
  const row = (k) => { const o = OPTS[k], cur = o.get ? o.get() : SET[k] != null ? SET[k] : (k.startsWith('g_') ? Q()[k.slice(2)] : SET[k]); return `<div class="setrow"><span>${o.n}${o.d ? `<small>${o.d}</small>` : ''}</span><button data-a="opt" data-v="${k}">${o.lab(cur)}</button></div>`; };
  const sl = (k) => { const o = SLIDERS[k], v = SET[k]; return `<div class="setrow"><span>${o.n}</span><label class="rng"><input type="range" data-s="${k}" min="${o.min}" max="${o.max}" step="${o.step}" value="${v}"><b>${o.lab(v)}</b></label></div>`; };
  panel(`<h2>Ayarlar</h2><p class="dim">Değişiklikler anında uygulanır${S && S.phase !== 'menu' ? ', arkada oyunda görebilirsin' : ''}. Kasma olursa önce <b>Çözünürlük</b> ve <b>Gölgeler</b>'i düşür.</p>
  <h3>Performans ve ısınma</h3>${['cool', 'cap'].map(row).join('')}
  <h3>Grafik · ${Q().name}</h3>${['preset', 'g_scale', 'g_dpr', 'g_shadow', 'g_post', 'g_bloom', 'g_shafts', 'g_ao', 'g_rag', 'g_gore', 'g_grit', 'g_ash', 'g_fogk'].map(row).join('')}
  <h3>Kontrol ve ses</h3>${['aim'].map(row).join('')}${['fov', 'sens', 'vol', 'mus'].map(sl).join('')}${['micMode', 'micGate', 'voice', 'fps'].map(row).join('')}
  <div class="setrow"><span>Mikrofon<small>Açıkken mutantlar gerçek sesini duyar.</small></span><button data-a="micT">${VC.enabled ? 'Açık' : 'Kapalı'}</button></div>
  <div class="row"><button data-a="setBack">${setFrom === 'pause' ? 'Geri' : 'Tamam'}</button></div>`, 'setp');
}
function setOpt(k) {
  const o = OPTS[k]; if (!o) return; const cur = o.get ? o.get() : SET[k] != null ? SET[k] : (k.startsWith('g_') ? Q()[k.slice(2)] : SET[k]); const i = o.vals.indexOf(cur); const v = o.vals[(i + 1) % o.vals.length];
  if (o.set) o.set(v); else { SET[k] = v; SET.custom = true; }
  saveSet(); settingsPanel();
  try { refreshMenu(); } catch (e) { }
}
document.addEventListener('input', e => {
  const k = e.target && e.target.dataset && e.target.dataset.s; if (!k || !SLIDERS[k]) return;
  SET[k] = +e.target.value; const b = e.target.parentNode.querySelector('b'); if (b) b.textContent = SLIDERS[k].lab(SET[k]);
  if (k === 'vol' && AU.master) AU.master.gain.value = SET.vol;
  saveSet();
});
function pauseMenu() {
  if (!S || S.ui || S.phase === 'ending' || S.phase === 'menu') return;
  panel(`<h2>${isMP() ? 'Menü <small class="dim">(oyun arkada devam ediyor · oda ' + NET.code + ')</small>' : 'Duraklatıldı'}</h2><div class="col"><button data-a="resume">Devam</button><button data-a="photo">Fotoğraf modu</button>${P.traitor ? '<button data-a="trmenu" class="creepy">Hain menüsü</button>' : ''}<button data-a="settings">Ayarlar · grafik, ses, kontrol</button><button class="ghost" data-a="menu">Ana menü (kayıt: gün başı)</button></div>${helpHtml()}`);
}
function helpHtml() {
  return `<div class="help"><p><b>WASD</b> yürü · <b>Fare</b> bak · <b>Sol tık</b> ateş/vur · <b>Shift</b> koş (GÜRÜLTÜ) · <b>C</b> eğil (sessiz)</p>
  <p><b>I</b> envanter · <b>E</b> (basılı) etkileşim · <b>F</b> el feneri · <b>R</b> şarjör · <b>1-4</b> silahlar · <b>H</b> ilk yardım · <b>G</b> gaz maskesi</p>
  <p><b>B</b> inşa modu (<b>Z/X</b> parça, <b>R</b> döndür, <b>tık</b> yerleştir) · <b>Q</b> ekip: takip/bekle · <b>V</b> bağır (yem) · <b>M</b> harita · <b>K</b> üretim · <b>N</b> gece görüş · <b>X</b> işaret fişeği · <b>Y</b> (basılı) telsiz · yerdeyken <b>H</b>: kendini sar · yapıya bakıp <b>E</b> basılı: sök (malzeme geri) · <b>Esc</b> duraklat</p>
  <p class="dim">Mutantlar KÖR. Işık seni ele vermez, SES verir. Mikrofonu açarsan kendi sesin de duyulur.</p></div>`;
}

/* ================= MAP ================= */
function drawMap() {
  const c = $('map'), W = c.width = Math.min(innerWidth, innerHeight * 1.2) * devicePixelRatio, H = c.height = W * .9, g = c.getContext('2d');
  c.style.width = W / devicePixelRatio + 'px'; c.style.height = H / devicePixelRatio + 'px';
  if (isDino()) { dinoMapDraw(g, W, H); return; }
  const x0 = WX0, x1 = WX1, z0 = WX0, z1 = WX1, sx = W / (x1 - x0), sz = H / (z1 - z0);
  const X = x => (x - x0) * sx, Z = z => (z - z0) * sz;
  g.fillStyle = '#2b2925'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#4c4943'; g.lineWidth = 9 * sx;
  for (const z of ROADS_Z) { g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(W, Z(z)); g.stroke(); }
  for (const x of ROADS_X) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), H); g.stroke(); }
  g.fillStyle = 'rgba(90,255,60,.15)'; for (const r of RAD) { g.beginPath(); g.arc(X(r.x), Z(r.z), r.r * sx, 0, TAU); g.fill(); }
  g.font = `${Math.round(12 * devicePixelRatio)}px Oswald, sans-serif`; g.textAlign = 'center';
  for (const l of LANDMARKS) {
    if (l.id === 'metro' && !S.flags.market) continue;
    if (l.id === 'reactor' && !S.flags.boss) continue;
    const col = l.id === 'home' ? '#e8c34a' : l.id === 'reactor' || l.id === 'nest' ? '#7aff4a' : l.id === 'stad' ? '#7ab8ff' : '#ffffff', k = devicePixelRatio;
    const icn = l.ic || { home: 'home', super: 'shopping-cart', police: 'shield', hosp: 'building-hospital', gas: 'gas-station', metro: 'train', stad: 'helicopter', reactor: 'radioactive' }[l.id] || 'map-2';
    g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.arc(X(l.x), Z(l.z), 11 * k, 0, TAU); g.fill();
    drawIcon(g, icn, X(l.x), Z(l.z), 15 * k, col, 2); g.fillStyle = col; g.fillText(l.name, X(l.x), Z(l.z) - 15 * k);
  }
  g.fillStyle = '#c89a5a'; for (const s of STRUCTS) g.fillRect(X(s.x) - 2, Z(s.z) - 2, 4, 4);
  if (S.flags.q && S.flags.q.x != null && !S.flags.q.have) { g.fillStyle = 'rgba(0,0,0,.6)'; g.beginPath(); g.arc(X(S.flags.q.x), Z(S.flags.q.z), 12 * devicePixelRatio, 0, TAU); g.fill(); drawIcon(g, 'target', X(S.flags.q.x), Z(S.flags.q.z), 18 * devicePixelRatio, '#ffd23a', 2.4); }
  for (const cc of CARS) if (!cc.dead) drawIcon(g, cc.type === 'armored' ? 'tank' : 'car', X(cc.x), Z(cc.z), 13 * devicePixelRatio, cc.type === 'armored' ? '#b8c89a' : '#ff8a6a', 2);
  g.fillStyle = '#e8c34a'; for (const r of RP.values()) if (r.zone === 'out') { g.beginPath(); g.arc(X(r.x), Z(r.z), 4 * devicePixelRatio, 0, TAU); g.fill(); g.fillText(r.name, X(r.x), Z(r.z) - 7 * devicePixelRatio); }
  g.fillStyle = '#9ad'; for (const a of ALLY) if (a.alive && a.zone === 'out') { g.beginPath(); g.arc(X(a.x), Z(a.z), 3 * devicePixelRatio, 0, TAU); g.fill(); }
  if (P.zone === 'out') {
    const px = X(P.car ? P.car.x : P.x), pz = Z(P.car ? P.car.z : P.z), yw = P.car ? P.car.yaw + P.lookYaw : P.yaw;
    g.save(); g.translate(px, pz); g.rotate(-yw); g.fillStyle = '#fff'; g.beginPath(); const k = devicePixelRatio; g.moveTo(0, -10 * k); g.lineTo(6 * k, 7 * k); g.lineTo(-6 * k, 7 * k); g.fill(); g.restore();
  }
  g.fillStyle = '#d8d2c4'; g.textAlign = 'left'; g.fillText(P.zone === 'out' ? 'Kuzey yukarıda · M ile kapat' : 'Yeraltındasın · M ile kapat', 12, H - 12);
}
function toggleMap() { if (!S || S.phase === 'menu' || S.phase === 'ending' || (S.ui && S.ui !== 'map')) return; const m = $('map'); if (m.hidden) { m.hidden = false; S.ui = 'map'; drawMap(); } else { m.hidden = true; S.ui = null; } }
