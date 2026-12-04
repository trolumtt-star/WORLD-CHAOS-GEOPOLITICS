/* ================= DİNOZOR ÇAĞI: species, models, skins, rendering =================
   Six animated CC0 dinosaurs by Quaternius are the base bodies; every species is a base body
   with its own size, proportions, skin pattern, colours and extra parts (sails, horns, crests, clubs). */
const isDino = () => !!(S && S.flags && S.flags.dino);
const JX = 2600, JZ = 0, JH = 330; // jungle centre and half size (far away from the city)
const DMOD = {}; // base models
const DINO = { ready: false, loading: null, world: false };

// archetypes: how a species behaves
const ARCH = {
  apex: { sight: 55, hear: 1.6, diet: 'c', roar: 1, pack: [1, 1] },
  hunter: { sight: 40, hear: 1.3, diet: 'c', pack: [1, 2] },
  raptor: { sight: 38, hear: 1.5, diet: 'c', pack: [3, 5] },
  swarm: { sight: 20, hear: 1.2, diet: 'c', pack: [5, 9] },
  flyer: { sight: 60, hear: .8, diet: 'c', pack: [1, 3], fly: 1 },
  tank: { sight: 22, hear: 1, diet: 'h', pack: [2, 4] },
  herd: { sight: 34, hear: 1.3, diet: 'h', pack: [4, 8] },
  giant: { sight: 18, hear: .7, diet: 'h', pack: [2, 4] },
  skittish: { sight: 30, hear: 1.4, diet: 'h', pack: [2, 4] }
};
/* [key, name, base, length m, archetype, hp, run m/s, bite dmg, main colour, pattern colour, belly, pattern, extras]
   pattern: 0 plain, 1 stripes, 2 spots, 3 dorsal band, 4 mottled */
const DLIST = [
  ['trex', 'Tyrannosaurus rex', 'trex', 12.3, 'apex', 2600, 8.2, 85, 0x5d5444, 0x3a3226, 0xa89a80, 1, { head: 1.15, armF: .7, period: 'Geç Kretase, 68–66 milyon yıl önce', fact: 'Bilinen en güçlü ısırık: 3,5 ton. Koku alma beyninin yarısı kadar büyük. Kurbanını kilometrelerce öteden koklar.' }],
  ['giga', 'Giganotosaurus', 'trex', 12.8, 'apex', 2700, 8.6, 88, 0x6b5a48, 0x4a3a2c, 0xb4a48a, 3, { head: 1.05, neck: 1.1, period: 'Geç Kretase, 98 milyon yıl önce', fact: 'T-rex kadar uzun ama daha ince yapılı. Dev otçulları yaralayıp kan kaybından ölmelerini bekler.' }],
  ['tarbo', 'Tarbosaurus', 'trex', 10, 'apex', 2000, 8.6, 75, 0x6a604c, 0x46402f, 0xb0a48a, 1, { period: 'Geç Kretase, 70 milyon yıl önce', fact: 'T-rex\'in Asyalı kuzeni. Daha dar bir kafası ve çok güçlü boyun kasları var.' }],
  ['alberto', 'Albertosaurus', 'trex', 9, 'hunter', 1500, 9.5, 60, 0x7a6a52, 0x524634, 0xc0b296, 2, { leg: 1.1, period: 'Geç Kretase, 71 milyon yıl önce', fact: 'Sürü hâlinde avlandığına dair fosil kanıtları var. Gençleri inanılmaz hızlı.' }],
  ['allo', 'Allosaurus', 'trex', 9, 'hunter', 1400, 8.8, 60, 0x8a6a4a, 0x5a3e2a, 0xc4ae8c, 1, { head: .95, armF: 1.2, period: 'Geç Jura, 150 milyon yıl önce', fact: 'Çenesini balta gibi kullanırdı: ağzını açıp kafasıyla aşağı vurur, et koparırdı.' }],
  ['carno', 'Carnotaurus', 'trex', 8, 'hunter', 1100, 10.5, 55, 0x8a4a34, 0x4e2a1e, 0xc29a80, 2, { armF: .4, head: .85, leg: 1.12, acc: ['brow'], period: 'Geç Kretase, 71 milyon yıl önce', fact: 'Kaşlarının üstünde boğa gibi iki boynuz. Kolları neredeyse yok ama bacakları sprint için yapılmış.' }],
  ['cerato', 'Ceratosaurus', 'trex', 6, 'hunter', 800, 8, 45, 0x6a5e46, 0x2e2a22, 0xb8aa8e, 1, { acc: ['nose', 'dorsal'], tail: 1.15, period: 'Geç Jura, 153 milyon yıl önce', fact: 'Burnunda bıçak gibi bir boynuz ve sırtında kemik pulları vardı. Su kenarında balık da avlardı.' }],
  ['dilo', 'Dilophosaurus', 'raptor', 6, 'hunter', 520, 8.6, 35, 0x6e7a4a, 0x2f3a22, 0xc8c49a, 1, { acc: ['crest2'], neck: 1.2, period: 'Erken Jura, 193 milyon yıl önce', fact: 'Kafasında iki ince tepe. Gerçekte zehir tükürmezdi; çevik ve uzun bacaklı bir avcıydı.' }],
  ['spino', 'Spinosaurus', 'trex', 15, 'apex', 3000, 6.8, 85, 0x5a5048, 0x7a3a2a, 0xa8988a, 3, { head: 1.1, armF: 1.4, leg: .85, acc: ['sail'], period: 'Kretase, 99 milyon yıl önce', fact: 'Sırtında 1,6 metrelik yelken. Yarı suda yaşardı; nehir kenarında pusuya yatar.' }],
  ['bary', 'Baryonyx', 'trex', 9, 'hunter', 1200, 7.6, 55, 0x6a6650, 0x3e3c2c, 0xb4b096, 4, { head: .9, armF: 1.6, acc: ['ridge'], period: 'Erken Kretase, 125 milyon yıl önce', fact: 'Başparmağında 30 cm\'lik kanca pençe. Timsah gibi uzun burnu balık avına göreydi.' }],
  ['megalo', 'Megalosaurus', 'trex', 8, 'hunter', 1100, 8, 55, 0x7a5e44, 0x4a3828, 0xbca486, 2, { period: 'Orta Jura, 166 milyon yıl önce', fact: 'Bilime adı verilen ilk dinozor (1824). Güçlü kolları vardı.' }],
  ['torvo', 'Torvosaurus', 'trex', 10, 'apex', 1800, 8, 70, 0x705040, 0x3e2a20, 0xb89a84, 1, { head: 1.1, period: 'Geç Jura, 150 milyon yıl önce', fact: 'Jura döneminin en büyük yırtıcılarından. Adı "vahşi kertenkele" demek.' }],
  ['sucho', 'Suchomimus', 'trex', 10, 'hunter', 1300, 7.4, 55, 0x6e6a58, 0x8a5a3a, 0xb8b4a0, 3, { head: .9, armF: 1.5, acc: ['ridge'], period: 'Erken Kretase, 112 milyon yıl önce', fact: 'Timsah yüzlü yırtıcı. Sırtında alçak bir yelken vardı.' }],
  ['velo', 'Velociraptor', 'raptor', 2, 'raptor', 95, 11, 14, 0x8a6a48, 0x4a3420, 0xd0bc98, 1, { acc: ['feathers'], period: 'Geç Kretase, 75 milyon yıl önce', fact: 'Gerçekte hindi boyunda ve tüylüydü. Ayağındaki orak pençeyle kurbanını yere sabitlerdi.' }],
  ['deino', 'Deinonychus', 'raptor', 3.4, 'raptor', 170, 11, 20, 0x5e5446, 0x2a2420, 0xb4a690, 1, { acc: ['feathers'], period: 'Erken Kretase, 115 milyon yıl önce', fact: 'Filmlerdeki "raptor"ların asıl modeli. Sürü hâlinde kendinden büyükleri avlardı.' }],
  ['utah', 'Utahraptor', 'raptor', 6, 'raptor', 430, 10.4, 32, 0x7a5638, 0x3a2618, 0xc8ac88, 2, { acc: ['feathers'], head: 1.05, period: 'Erken Kretase, 126 milyon yıl önce', fact: 'En büyük raptor: 500 kilo. Ayak pençesi 24 santim.' }],
  ['troodon', 'Troodon', 'raptor', 2.4, 'raptor', 80, 10.5, 12, 0x4a4a44, 0x22221e, 0x9a9a8c, 2, { night: 1, head: 1.1, acc: ['feathers'], period: 'Geç Kretase, 76 milyon yıl önce', fact: 'Büyük gözleri gece görüşüne göre. Vücuduna oranla en büyük beyinli dinozorlardan. GECE avlanır.' }],
  ['compy', 'Compsognathus', 'raptor', 1, 'swarm', 18, 8.5, 5, 0x7a7a52, 0x3a3a22, 0xd0cca4, 1, { neck: 1.15, period: 'Geç Jura, 150 milyon yıl önce', fact: 'Tavuk boyunda. Tek başına zararsız, sürüsü yaralı birini parçalar.' }],
  ['coelo', 'Coelophysis', 'raptor', 3, 'raptor', 110, 10, 14, 0x8a7a56, 0x4e3e2a, 0xd8c8a4, 1, { neck: 1.3, tail: 1.2, head: .85, period: 'Geç Triyas, 203 milyon yıl önce', fact: 'İnce, hafif ve hızlı. Binlercesi aynı yerde fosilleşmiş bulundu.' }],
  ['ovi', 'Oviraptor', 'raptor', 1.8, 'skittish', 60, 9, 8, 0x6a5a6a, 0x2e2630, 0xc4b4c0, 3, { acc: ['casque', 'feathers'], head: 1.15, period: 'Geç Kretase, 75 milyon yıl önce', fact: 'Adı "yumurta hırsızı" ama aslında kendi yumurtalarının başında kuluçkaya yatarken bulundu.' }],
  ['galli', 'Gallimimus', 'raptor', 6, 'herd', 260, 13, 0, 0x8a7e66, 0x5a4e3e, 0xd8ccb4, 0, { neck: 1.5, head: .7, leg: 1.25, period: 'Geç Kretase, 70 milyon yıl önce', fact: 'Devekuşu gibi koşar: saatte 50 km. Tehlikede sürü hâlinde kaçar.' }],
  ['struthio', 'Struthiomimus', 'raptor', 4.3, 'herd', 160, 12, 0, 0x7a7058, 0x4a4234, 0xd0c4aa, 3, { neck: 1.4, head: .7, leg: 1.2, period: 'Geç Kretase, 76 milyon yıl önce', fact: '"Devekuşu taklitçisi". Dişsiz gagasıyla bitki ve böcek yerdi.' }],
  ['trike', 'Triceratops', 'trike', 9, 'tank', 2200, 6.4, 60, 0x6a6048, 0x8a4a2a, 0xb4a88c, 3, { period: 'Geç Kretase, 68 milyon yıl önce', fact: 'Bir metrelik boynuzlar ve kemik yaka. T-rex\'e bile karşı koyardı. Yaklaşma, eğil, geri çekil.' }],
  ['styraco', 'Styracosaurus', 'trike', 5.5, 'tank', 1100, 6.6, 40, 0x7a6a4a, 0x9a5a2a, 0xc0b090, 1, { acc: ['frillspikes'], period: 'Geç Kretase, 75 milyon yıl önce', fact: 'Yakasında altı uzun diken. Burnundaki tek boynuz 60 santim.' }],
  ['centro', 'Centrosaurus', 'trike', 6, 'tank', 1100, 6.2, 40, 0x6a5a40, 0x3a2e20, 0xb4a488, 2, { period: 'Geç Kretase, 76 milyon yıl önce', fact: 'Binlerce kişilik sürülerin fosilleri bulundu. Sel baskınlarında topluca ölmüşler.' }],
  ['pachyrhino', 'Pachyrhinosaurus', 'trike', 6, 'tank', 1000, 6, 38, 0x6e6450, 0x4a3e2e, 0xbab09a, 4, { head: 1.05, period: 'Geç Kretase, 73 milyon yıl önce', fact: 'Boynuz yerine burnunda kalın bir kemik yumru. Kutup bölgelerinde bile yaşadı.' }],
  ['proto', 'Protoceratops', 'trike', 2, 'skittish', 90, 6, 6, 0x9a8a62, 0x6a5a3e, 0xd8ccac, 2, { head: 1.1, period: 'Geç Kretase, 75 milyon yıl önce', fact: 'Koyun boyunda. Bir Velociraptor\'la boğuşurken birlikte fosilleşmiş hâlde bulundu.' }],
  ['chasmo', 'Chasmosaurus', 'trike', 5, 'tank', 900, 6.2, 35, 0x6a6a50, 0xa04a3a, 0xbcb89c, 3, { period: 'Geç Kretase, 76 milyon yıl önce', fact: 'Devasa ama ince yakası muhtemelen rakiplerine ve eşlerine gösteriş içindi.' }],
  ['toro', 'Torosaurus', 'trike', 8.5, 'tank', 1900, 6, 55, 0x5e5848, 0x6a3a2a, 0xaca490, 1, { head: 1.2, period: 'Geç Kretase, 67 milyon yıl önce', fact: 'Bilinen en büyük kafatası: 2,7 metre.' }],
  ['stego', 'Stegosaurus', 'stego', 9, 'tank', 2000, 5, 55, 0x6a6a4a, 0x8a4a2a, 0xb8b498, 2, { period: 'Geç Jura, 155 milyon yıl önce', fact: 'Kuyruğundaki dört diken bir Allosaurus omurunu delebilirdi. Beyni ceviz kadardı.' }],
  ['kentro', 'Kentrosaurus', 'stego', 4.5, 'tank', 600, 5.6, 30, 0x7a6a44, 0x4a3e28, 0xc4b494, 1, { acc: ['tailspikes'], period: 'Geç Jura, 152 milyon yıl önce', fact: 'Sırtındaki plakalar kuyruğa doğru uzun dikenlere dönüşür. Kuyruğunu kamçı gibi savururdu.' }],
  ['ankylo', 'Ankylosaurus', 'stego', 7, 'tank', 2400, 4, 60, 0x6a6048, 0x3e3628, 0xa89c84, 4, { leg: .75, neck: .7, acc: ['club', 'armor'], period: 'Geç Kretase, 68 milyon yıl önce', fact: 'Canlı bir tank: göz kapakları bile zırhlı. Kuyruk topuzu kemik kırabilir.' }],
  ['euoplo', 'Euoplocephalus', 'stego', 6, 'tank', 2000, 4.2, 50, 0x7a6e52, 0x4a4030, 0xb8ac90, 4, { leg: .8, neck: .7, acc: ['club', 'armor'], period: 'Geç Kretase, 76 milyon yıl önce', fact: 'Zırhlı dinozorların en iyi bilineni. Koku alma duyusu çok gelişmişti.' }],
  ['huayang', 'Huayangosaurus', 'stego', 4, 'tank', 450, 5.6, 22, 0x6e7050, 0x3e4030, 0xc0c09c, 1, { period: 'Orta Jura, 165 milyon yıl önce', fact: 'İlk stegozorlardan. Küçük ama dikenli.' }],
  ['apato', 'Apatosaurus', 'apato', 22, 'giant', 6000, 4, 45, 0x7a7060, 0x5a5040, 0xb0a898, 0, { period: 'Geç Jura, 152 milyon yıl önce', fact: '20 tonluk dev. Kuyruğunu kırbaç gibi şaklatıp ses duvarını aşabildiği düşünülüyor.' }],
  ['brachio', 'Brachiosaurus', 'apato', 25, 'giant', 7000, 4, 45, 0x6a6e5e, 0x4a4e40, 0xaab0a0, 3, { neck: 1.55, armF: 1.3, tail: .8, period: 'Geç Jura, 154 milyon yıl önce', fact: 'Başı 13 metre yükseğe ulaşır. Günde 200 kilo bitki yerdi.' }],
  ['diplo', 'Diplodocus', 'apato', 26, 'giant', 5500, 4.6, 40, 0x8a7e66, 0x5e543e, 0xc0b8a0, 1, { neck: 1.15, tail: 1.45, period: 'Geç Jura, 154 milyon yıl önce', fact: 'Bilinen en uzun dinozorlardan. Kuyruğu boyunun neredeyse iki katı.' }],
  ['bronto', 'Brontosaurus', 'apato', 21, 'giant', 5800, 4, 45, 0x6e665a, 0x4e4636, 0xaca492, 2, { period: 'Geç Jura, 155 milyon yıl önce', fact: '"Gök gürültüsü kertenkelesi". Adımları yeri titretir.' }],
  ['mamenchi', 'Mamenchisaurus', 'apato', 24, 'giant', 6000, 4, 45, 0x7a6e56, 0x4e4434, 0xb8ae96, 3, { neck: 1.8, tail: .85, period: 'Geç Jura, 160 milyon yıl önce', fact: 'Boynu 15 metre: vücudunun yarısı. Bilinen en uzun boyun.' }],
  ['cama', 'Camarasaurus', 'apato', 18, 'giant', 4500, 4, 40, 0x7e705a, 0x5a4c3a, 0xb8ac96, 2, { neck: .9, head: 1.2, period: 'Geç Jura, 150 milyon yıl önce', fact: 'Jura döneminin en yaygın dev otçulu. Kısa, kutu gibi bir kafası vardı.' }],
  ['argentino', 'Argentinosaurus', 'apato', 32, 'giant', 9000, 3.4, 60, 0x6a645a, 0x4a463e, 0xa49e94, 4, { period: 'Geç Kretase, 94 milyon yıl önce', fact: 'Belki de yeryüzünde yürümüş en ağır hayvan: 70 ton.' }],
  ['para', 'Parasaurolophus', 'para', 9.5, 'herd', 900, 8, 0, 0x6a7a4a, 0xa06a3a, 0xc8c8a0, 1, { period: 'Geç Kretase, 76 milyon yıl önce', fact: 'Başındaki boru gibi tepe ses çıkarmaya yarardı: sürü, tehlikeyi trompet sesiyle haber verirdi.' }],
  ['edmonto', 'Edmontosaurus', 'para', 11, 'herd', 1200, 7.6, 0, 0x6e6a52, 0x4a4634, 0xbab49a, 2, { acc: ['nocrest'], head: 1.1, period: 'Geç Kretase, 67 milyon yıl önce', fact: 'T-rex\'in en sevdiği av. Kuyruğunda iyileşmiş T-rex ısırığı olan fosil bulundu: kaçmayı başarmış.' }],
  ['corytho', 'Corythosaurus', 'para', 9, 'herd', 850, 8, 0, 0x5e6a4e, 0x8a5a3a, 0xc0c4a4, 3, { acc: ['nocrest', 'roundcrest'], period: 'Geç Kretase, 77 milyon yıl önce', fact: 'Miğfer gibi yuvarlak tepesi içi boş bir ses odasıydı.' }],
  ['lambeo', 'Lambeosaurus', 'para', 9, 'herd', 850, 8, 0, 0x6e5e4a, 0x3e3428, 0xc4b8a0, 1, { acc: ['nocrest', 'hatchet'], period: 'Geç Kretase, 75 milyon yıl önce', fact: 'Kafasında balta biçimli bir tepe vardı.' }],
  ['iguano', 'Iguanodon', 'para', 9, 'tank', 1000, 6.8, 30, 0x5e6a50, 0x3e4434, 0xb4bc9c, 2, { acc: ['nocrest'], armF: 1.2, period: 'Erken Kretase, 125 milyon yıl önce', fact: 'Başparmağında hançer gibi bir diken. İkinci bulunan dinozor.' }],
  ['maia', 'Maiasaura', 'para', 8, 'herd', 800, 7.4, 0, 0x7a6e52, 0x5a4a34, 0xc8bca0, 2, { acc: ['nocrest'], period: 'Geç Kretase, 77 milyon yıl önce', fact: '"İyi anne kertenkele": yavrularını yuvada besler. YUVASINA yaklaşanı ezer.' }],
  ['pachy', 'Pachycephalosaurus', 'para', 4.5, 'tank', 400, 8.4, 28, 0x7a6a56, 0x9a5e3e, 0xccbca4, 2, { acc: ['nocrest', 'dome'], neck: .8, period: 'Geç Kretase, 67 milyon yıl önce', fact: '25 cm kalınlığında kemik bir kubbe. Rakiplerine kafa atardı.' }],
  ['thescelo', 'Thescelosaurus', 'para', 3.5, 'herd', 120, 9.5, 0, 0x6a6650, 0x3e3c2e, 0xc0bca0, 4, { acc: ['nocrest'], leg: 1.1, period: 'Geç Kretase, 66 milyon yıl önce', fact: 'Küçük, çevik bir otçul. Çalılıkta saklanır.' }],
  ['hypsi', 'Hypsilophodon', 'para', 2, 'herd', 50, 11, 0, 0x7a7a5a, 0x4a4a34, 0xd0d0b0, 1, { acc: ['nocrest'], leg: 1.2, period: 'Erken Kretase, 125 milyon yıl önce', fact: 'Ceylan gibi hızlı küçük otçul. Hızı tek savunması.' }],
  ['ptera', 'Pteranodon', 'ptero', 6.5, 'flyer', 140, 12, 15, 0x7a6a5e, 0x9a3a2a, 0xd8d0c0, 0, { period: 'Geç Kretase, 86 milyon yıl önce', fact: 'Dinozor değil, uçan sürüngen. 6 metre kanat açıklığı, dişsiz gaga. Balıkla beslenir ama yaralıya dalar.' }],
  ['quetzal', 'Quetzalcoatlus', 'ptero', 10, 'flyer', 600, 10, 40, 0x8a7e6a, 0xb04a2a, 0xe0d8c8, 3, { period: 'Geç Kretase, 68 milyon yıl önce', fact: 'Zürafa boyunda uçan dev. Yerde yürüyerek küçük hayvanları avlardı.' }],
  ['dimorpho', 'Dimorphodon', 'ptero', 1.4, 'flyer', 30, 12, 6, 0x4a4a3a, 0xc0a030, 0xb8b4a0, 1, { period: 'Erken Jura, 195 milyon yıl önce', fact: 'İri kafalı küçük uçan sürüngen. Sürüler hâlinde gelir.' }]
];
const DINOS = DLIST.map(([k, n, b, L, a, hp, run, dmg, c1, c2, c3, pat, x], i) => Object.assign({ k, n, b, L, a, hp, run, dmg, c1, c2, c3, pat, i, A: ARCH[a] }, x || {}));
const DKEY = Object.fromEntries(DINOS.map(d => [d.k, d]));
// body radius (for hits and collisions) and eye height, from length and body plan
for (const d of DINOS) {
  const tall = { apato: .5, trex: .42, raptor: .38, trike: .33, stego: .38, para: .4, ptero: .25 }[d.b];
  d.rad = Math.max(.25, d.L * ({ apato: .08, trex: .11, raptor: .1, trike: .16, stego: .14, para: .11, ptero: .06 }[d.b]));
  d.eye = d.L * tall * (d.neck ? Math.min(1.6, d.neck) : 1) * (d.b === 'apato' ? (d.k === 'brachio' || d.k === 'mamenchi' ? 1.3 : .9) : 1);
  d.sc = d.rad / .45; // melee reach uses .45 * sc
  d.walk = d.run * .32;
}

/* ---------- loading the base bodies ---------- */
async function loadDinos() {
  if (DINO.ready) return; if (DINO.loading) return DINO.loading;
  DINO.loading = (async () => {
    const L = new GLTFLoader();
    const files = { trex: 'TRex', raptor: 'Velociraptor', trike: 'Triceratops', stego: 'Stegosaurus', apato: 'Apatosaurus', para: 'Parasaurolophus' };
    await Promise.all(Object.entries(files).map(([k, f]) => new Promise(res => { const ok = g => {
      const sc = g.scene; sc.updateMatrixWorld(true);
      const B = {}; sc.traverse(o => { if (o.isBone) B[o.name] = o; if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
      const h = B.Head.getWorldPosition(new THREE.Vector3()), t = B.Tail5.getWorldPosition(new THREE.Vector3());
      const box = new THREE.Box3().setFromObject(sc), fwdv = new THREE.Vector3(h.x - t.x, 0, h.z - t.z).normalize();
      const len = Math.abs(fwdv.x) > Math.abs(fwdv.z) ? box.max.x - box.min.x : box.max.z - box.min.z;
      const clips = {}; for (const a of g.animations) clips[a.name.split('_').pop()] = a;
      DMOD[k] = { scene: sc, clips, len, minY: box.min.y, yawFix: Math.atan2(fwdv.x, fwdv.z) + Math.PI };
      res();
    }; L.load('assets/dino/' + f + '.glb', ok, undefined, () => L.load('assets/dino/' + f + '.gltf.json', ok, undefined, () => res())); })));
    DINO.ready = true;
  })();
  return DINO.loading;
}

/* ---------- skin: scales, stripes, spots, countershading ---------- */
const DSKIN_GLSL = `
varying vec3 vOP; varying vec3 vON;
uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3; uniform float uPat; uniform float uK; uniform float uSeed;
float dh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float dn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(dh(i), dh(i + vec3(1,0,0)), f.x), mix(dh(i + vec3(0,1,0)), dh(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(dh(i + vec3(0,0,1)), dh(i + vec3(1,0,1)), f.x), mix(dh(i + vec3(0,1,1)), dh(i + vec3(1,1,1)), f.x), f.y), f.z); }
// cheap cellular scales: distance to the nearest jittered point
float dcell(vec3 p){ vec3 i = floor(p); float m = 9.; for (int x=-1;x<=1;x++) for (int y=-1;y<=1;y++) for (int z=-1;z<=1;z++){ vec3 c = i + vec3(x,y,z); vec3 o = c + vec3(dh(c), dh(c+7.1), dh(c+3.3)); m = min(m, length(p - o)); } return m; }
`;
function dinoSkinMat(d, part) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: part === 'mouth' ? .35 : part === 'eye' ? .15 : .82, metalness: 0 });
  if (part === 'mouth') { m.color.setHex(0x5a1c1c); return m; }
  if (part === 'eye') { m.color.setHex(0x0a0806); if (d.night || d.A.diet === 'c') { m.emissive = new THREE.Color(d.night ? 0x7a5a10 : 0x2a1a04); } return m; }
  const U = { uC1: { value: new THREE.Color(part === 'belly' ? d.c3 : part === 'accent' ? d.c2 : d.c1) }, uC2: { value: new THREE.Color(d.c2) }, uC3: { value: new THREE.Color(d.c3) }, uPat: { value: part === 'belly' ? -1 : d.pat }, uK: { value: 1 }, uSeed: { value: d.i * 3.7 } };
  m.userData.dskin = U;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP; varying vec3 vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position; vON = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + DSKIN_GLSL).replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 p = vOP * uK + uSeed; float n = dn(p * 3.), n2 = dn(p * 9.);
        float sc = smoothstep(.05, .5, dcell(p * 22.)); // scale edges darker
        vec3 c = uC1 * (.82 + .3 * n) * (.86 + .14 * sc);
        float pat = 0.;
        if (uPat > .5 && uPat < 1.5) pat = smoothstep(.55, .7, sin(p.z * 9. + n * 4.) * .5 + .5) * smoothstep(-.2, .5, vON.y);
        else if (uPat > 1.5 && uPat < 2.5) pat = smoothstep(.62, .72, dn(p * 7.));
        else if (uPat > 2.5 && uPat < 3.5) pat = smoothstep(.35, .8, vON.y) * (.7 + .3 * n);
        else if (uPat > 3.5) pat = smoothstep(.45, .75, n2) * .7;
        if (uPat > 0.) c = mix(c, uC2 * (.85 + .3 * n2), pat * .85);
        if (uPat > -.5) c = mix(c, uC3 * (.9 + .15 * n), smoothstep(-.15, -.6, vON.y)); // lighter belly
        diffuseColor.rgb = c; }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= .85 + .25 * dn(vOP * uK * 30. + 2.);');
  };
  m.customProgramCacheKey = () => 'dskin';
  return m;
}

/* ---------- one dinosaur on screen ---------- */
const _dv = new THREE.Vector3(), _dv2 = new THREE.Vector3();
class DinoChar {
  constructor(sp) {
    const d = this.D = DINOS[sp]; this.sp = sp; this.root = new THREE.Group(); this.t = R() * 9; this.state = null; this.deadT = -1;
    if (d.b === 'ptero') { this.buildPtero(d); scene.add(this.root); return; }
    const M = DMOD[d.b]; this.M = M;
    this.model = SkeletonUtils.clone(M.scene); this.root.add(this.model);
    const k = d.L / M.len; this.k = k; this.model.scale.setScalar(k); this.model.position.y = -M.minY * k; this.model.rotation.y = M.yawFix;
    this.B = {}; this.model.traverse(o => { if (o.isBone) this.B[o.name] = o; });
    const mats = {};
    this.model.traverse(o => {
      if (!o.isMesh) return;
      const set = mm => { const n = mm.name || ''; const part = /Red/.test(n) ? 'mouth' : /Black/.test(n) ? 'eye' : /Light|Yellow/.test(n) ? 'belly' : /Dark|Purple/.test(n) ? 'accent' : 'skin'; return mats[part] || (mats[part] = dinoSkinMat(d, part)); };
      o.material = Array.isArray(o.material) ? o.material.map(set) : set(o.material);
    });
    for (const m of Object.values(mats)) if (m.userData.dskin) m.userData.dskin.uK.value = 2.2 / M.len;
    // proportions: scale the first bone of each chain along its length
    const B = this.B, ys = (n, v) => { if (B[n] && v && v !== 1) B[n].scale.y *= v; };
    ys('Neck', d.neck); ys('Tail1', d.tail); if (d.head && B.Head) B.Head.scale.multiplyScalar(d.head);
    for (const s of ['L', 'R']) { ys('FrontUpLeg.' + s, d.armF); ys('BackUpLeg.' + s, d.leg); }
    this.addParts(d);
    this.mixer = new THREE.AnimationMixer(this.model); this.A = {};
    for (const [n, c] of Object.entries(M.clips)) this.A[n] = this.mixer.clipAction(c);
    for (const n of ['Death', 'Attack', 'Jump']) if (this.A[n]) { this.A[n].setLoop(THREE.LoopOnce); this.A[n].clampWhenFinished = true; }
    this.play('Idle', 0);
    scene.add(this.root);
  }
  // extra body parts, placed in the rest pose and attached to the bone that moves them
  addParts(d) {
    if (!d.acc) return;
    const B = this.B, mat = dinoSkinMat(d, 'accent'), bone = new THREE.MeshStandardMaterial({ color: 0xd8ccb0, roughness: .6 }), Lm = d.L;
    this.model.updateMatrixWorld(true);
    const wp = n => B[n] ? B[n].getWorldPosition(new THREE.Vector3()) : null;
    const head = wp('Head'), hips = wp('Hips'), sh = wp('Shoulders') || wp('Torso'), tail = wp('Tail5'), t3 = wp('Tail3');
    const f = new THREE.Vector3().subVectors(head, tail).setY(0).normalize(), up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3().crossVectors(up, f);
    const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
    // place in model space (rest pose), then hand it to the bone so it moves with the body
    const put = (mesh, pos, boneName, look, quat) => { this.root.add(mesh); mesh.position.copy(pos); if (quat) mesh.quaternion.copy(quat); else if (look) mesh.lookAt(look); mesh.castShadow = true; this.root.updateMatrixWorld(true); (B[boneName] || this.model).attach(mesh); };
    const cone = (r, h, m) => new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), m);
    for (const a of d.acc) {
      if (a === 'sail' || a === 'ridge') { // a skin sail along the back
        const len = hips.distanceTo(sh) * 1.5, H = Lm * (a === 'sail' ? .13 : .04), s = new THREE.Shape(); s.moveTo(-len / 2, 0); for (let i = 0; i <= 10; i++) { const x = -len / 2 + len * i / 10; s.lineTo(x, H * Math.sin(Math.PI * i / 10) * (1 + .15 * Math.sin(i * 2.7))); } s.lineTo(len / 2, 0);
        const g = new THREE.ShapeGeometry(s); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: d.c2, roughness: .8, side: THREE.DoubleSide }));
        const mid = hips.clone().lerp(sh, .5); mid.y += Lm * .06; put(m, mid, 'Back', null, new THREE.Quaternion().setFromUnitVectors(X, f));
      } else if (a === 'brow') { for (const s of [-1, 1]) { const c = cone(Lm * .02, Lm * .06, bone); const p = head.clone().addScaledVector(side, s * Lm * .03); p.y += Lm * .04; c.rotation.z = -s * .6; put(c, p, 'Head'); } }
      else if (a === 'nose') { const c = cone(Lm * .012, Lm * .05, bone); const p = head.clone().addScaledVector(f, Lm * .07); p.y += Lm * .035; put(c, p, 'Head'); }
      else if (a === 'crest2') { for (const s of [-1, 1]) { const g = new THREE.CircleGeometry(Lm * .05, 12, 0, Math.PI); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xb04a2a, roughness: .7, side: THREE.DoubleSide })); const p = head.clone().addScaledVector(side, s * Lm * .012); p.y += Lm * .02; put(m, p, 'Head', null, new THREE.Quaternion().setFromUnitVectors(Z, side)); } }
      else if (a === 'roundcrest' || a === 'hatchet' || a === 'casque') { const g = new THREE.CircleGeometry(Lm * (a === 'casque' ? .04 : .07), 14, 0, a === 'hatchet' ? Math.PI * .7 : Math.PI); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: d.c2, roughness: .7, side: THREE.DoubleSide })); const p = head.clone(); p.y += Lm * .03; put(m, p, 'Head', null, new THREE.Quaternion().setFromUnitVectors(Z, side)); }
      else if (a === 'dome') { const m = new THREE.Mesh(new THREE.SphereGeometry(Lm * .045, 12, 8), bone); const p = head.clone(); p.y += Lm * .04; put(m, p, 'Head'); }
      else if (a === 'frillspikes') { for (let i = 0; i < 6; i++) { const c = cone(Lm * .015, Lm * .11, bone); const ang = -1.1 + i * .44; const p = head.clone().addScaledVector(f, -Lm * .05).addScaledVector(side, Math.sin(ang) * Lm * .08); p.y += Lm * .07 + Math.cos(ang) * Lm * .05; c.rotation.set(-.6, 0, -ang * .8); put(c, p, 'Head'); } }
      else if (a === 'club') { const m = new THREE.Mesh(new THREE.SphereGeometry(Lm * .05, 10, 8), mat); m.scale.set(1.5, .7, 1); put(m, tail, 'Tail5'); }
      else if (a === 'tailspikes') { for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1, c = cone(Lm * .012, Lm * .1, bone); const p = t3.clone().lerp(tail, i / 6).addScaledVector(side, s * Lm * .03); p.y += Lm * .03; c.rotation.z = -s * 1.1; put(c, p, i < 3 ? 'Tail3' : 'Tail4'); } }
      else if (a === 'armor' || a === 'dorsal') { for (let i = 0; i < (a === 'armor' ? 14 : 8); i++) { const c = cone(Lm * (a === 'armor' ? .02 : .012), Lm * (a === 'armor' ? .03 : .02), bone); const p = hips.clone().lerp(sh, (i % 7) / 7).addScaledVector(side, a === 'armor' ? (i < 7 ? -1 : 1) * Lm * .06 : 0); p.y += Lm * (a === 'armor' ? .1 : .09); put(c, p, 'Back'); } }
      else if (a === 'feathers') { // a fluffy dark ridge down the neck and back, and arm feathers
        for (let i = 0; i < 10; i++) { const c = cone(Lm * .02, Lm * .07, new THREE.MeshStandardMaterial({ color: d.c2, roughness: .95 })); const p = sh.clone().lerp(hips, i / 10); p.y += Lm * .05; c.rotation.x = -1.2; put(c, p, i < 5 ? 'Torso' : 'Back', p.clone().addScaledVector(f, -1).add(new THREE.Vector3(0, .3, 0))); }
      }
    }
  }
  buildPtero(d) { // a simple pterosaur: body, long beak and crest, two membrane wings that flap
    const g = this.root, L = d.L, sk = dinoSkinMat(d, 'skin'), mem = new THREE.MeshStandardMaterial({ color: d.c1, roughness: .9, side: THREE.DoubleSide, transparent: true, opacity: .96 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(L * .05, 10, 8), sk); body.scale.set(1, .8, 2.2); g.add(body);
    const head = new THREE.Group(); head.position.set(0, L * .03, -L * .14); g.add(head);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(L * .02, L * .16, 6).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc8b890, roughness: .6 })); beak.position.z = -L * .08; head.add(beak);
    const crest = new THREE.Mesh(new THREE.ConeGeometry(L * .015, L * .12, 5).rotateX(Math.PI / 2 + .5), new THREE.MeshStandardMaterial({ color: d.c2, roughness: .7 })); crest.position.set(0, L * .02, L * .04); head.add(crest);
    this.wings = [];
    for (const s of [-1, 1]) { const w = new THREE.Group(); w.position.set(s * L * .03, L * .01, -L * .02); g.add(w); const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(s * L * .5, -L * .05); sh.lineTo(s * L * .42, -L * .1); sh.lineTo(s * L * .1, -L * .14); sh.lineTo(0, -L * .08); const m = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), mem); m.castShadow = true; w.add(m); this.wings.push(w); }
    this.headG = head; g.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
  }
  play(n, fade) {
    if (!this.A || !this.A[n] || this.cur === n) return;
    const a = this.A[n]; a.reset(); a.enabled = true; a.setEffectiveWeight(1); a.play();
    if (this.cur && this.A[this.cur]) this.A[this.cur].crossFadeTo(a, fade == null ? .25 : fade, false);
    this.cur = n;
  }
  update(dt, s) {
    const d = this.D; this.t += dt; const r = this.root; r.visible = true; this.lastUse = T;
    r.position.set(s.x, s.y || 0, s.z); r.rotation.set(0, s.yaw, 0); r.scale.setScalar(s.g || 1);
    if (s.lod) { this.lodA = (this.lodA || 0) + dt; if (this.lodA < s.lod) return; dt = this.lodA; this.lodA = 0; }
    if (d.b === 'ptero') { // flap or glide
      const fly = (s.y || 0) > .5, f = fly ? (s.state === 'attack' ? 14 : 5) : 0, a = fly ? Math.sin(this.t * f) * .55 : -1.2;
      this.wings[0].rotation.z = a; this.wings[1].rotation.z = -a; r.rotation.x = fly ? (s.state === 'attack' ? .5 : -.05) : 0;
      if (s.dead != null) { r.rotation.z = 1.4; r.position.y = .2; }
      return;
    }
    let want = 'Idle', ts = 1;
    if (s.dead != null) want = 'Death';
    else if ((s.state === 'attack' || s.state === 'roar') && s.atkT > 0) want = 'Attack';
    else if (s.state === 'leap') want = 'Jump';
    else if (s.spd > d.walk * 1.3) { want = 'Run'; ts = clamp(s.spd / (d.L * 1.25), .55, 2.4); }
    else if (s.spd > .15) { want = 'Walk'; ts = clamp(s.spd / (d.L * .42), .45, 2.2); }
    this.play(want, want === 'Death' ? .3 : .25);
    if (this.A[want]) this.A[want].timeScale = want === 'Idle' ? .8 : want === 'Attack' ? 1.3 : ts;
    this.mixer.update(dt);
    // look toward what it's hunting / sniff the air while idle
    if (this.B.Head && s.dead == null && want === 'Idle') this.B.Head.rotation.z += Math.sin(this.t * 1.3) * .004;
  }
  bonePos(n, out) { out = out || new THREE.Vector3(); const b = this.B && (this.B[n] || (n === 'Spine1' ? this.B.Torso : n === 'Hips' ? this.B.Hips : null)); if (b) return b.getWorldPosition(out); return out.set(this.root.position.x, this.root.position.y + this.D.eye * .7, this.root.position.z); }
  dispose() { scene.remove(this.root); }
}
function dinoCharFor(m) { let c = m._ch; if (!c || c.sp !== m.sp || !(c instanceof DinoChar)) { if (c) c.dispose(); c = new DinoChar(m.sp); m._ch = c; CHARS.set(m, c); } return c; }
// where to hit / aim on a dinosaur
function dinoParts(m) {
  const d = DINOS[m.sp], f = fwd(m.yaw), y0 = m.y || 0, L = d.L;
  const nk = d.b === 'apato' ? .3 : d.b === 'raptor' || d.b === 'trex' ? .38 : .42;
  return { head: [m.x + f[0] * L * nk, y0 + d.eye, m.z + f[1] * L * nk], chest: [m.x + f[0] * L * .1, y0 + d.eye * .62, m.z + f[1] * L * .1], hips: [m.x - f[0] * L * .08, y0 + d.eye * .55, m.z - f[1] * L * .08], sacs: null, r: d.rad };
}
