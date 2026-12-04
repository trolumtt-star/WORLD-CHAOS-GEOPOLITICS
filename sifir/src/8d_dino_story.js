/* ================= DİNOZOR ÇAĞI: story =================
   Kronos-1: a six-hour observation trip to the Late Cretaceous. The portal overloads behind the team and dies.
   Back in 2026, Dr. Elif Arslan's team needs 100 days to recharge the core. Little things can slip through:
   radio bursts every morning and supply capsules. An earlier probe crew (Ekip 0) left notes behind. */
const LAB = { x: JX, z: JZ + JH + 190 };
async function ensureDino() { await loadDinos(); buildJungle(); buildLab(); }
function buildLab() {
  if (DINO.lab) return; DINO.lab = true;
  const g = G.jungle, wall = new THREE.MeshStandardMaterial({ color: 0xd8dadc, roughness: .6 }), floor = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: .4, metalness: .2 }), dark = new THREE.MeshStandardMaterial({ color: 0x2a2e34, roughness: .4, metalness: .5 });
  const box = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(LAB.x + x, y, LAB.z + z); b.receiveShadow = true; g.add(b); return b; };
  box(24, .2, 18, 0, -.05, 0, floor); box(24, 6, .3, 0, 3, -9, wall); box(24, 6, .3, 0, 3, 9, wall); box(.3, 6, 18, -12, 3, 0, wall); box(.3, 6, 18, 12, 3, 0, wall); box(24, .3, 18, 0, 6, 0, wall);
  for (const [x, z] of [[-7, 3], [-4, 5], [4, 5], [7, 3]]) { box(1.8, 1, .8, x, .5, z, dark); const s = box(1.4, .7, .05, x, 1.4, z - .2, new THREE.MeshStandardMaterial({ color: 0x0a1a2a, emissive: 0x2a9aff, emissiveIntensity: .8 })); s.rotation.x = -.3; }
  for (let i = -2; i <= 2; i++) { const l = box(3, .1, .6, i * 4.5, 5.9, 0, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.2 })); }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.2, .38, 12, 40), new THREE.MeshStandardMaterial({ color: 0x5a5e64, roughness: .35, metalness: .8 })); ring.position.set(LAB.x, 3.6, LAB.z - 6); g.add(ring);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(3, 48), portalMat()); disc.position.set(LAB.x, 3.6, LAB.z - 6); g.add(disc); DINO.labDisc = disc; disc.visible = false;
  DINO.labLight = { x: LAB.x, y: 3, z: LAB.z, on: false, fl: 0, c: [1.4, 1.4, 1.5], zone: 'out' }; LIGHTS.push(DINO.labLight);
}
// radio bursts from the lab, one for most mornings
const DMSG = {
  1: 'Ekip, beni duyuyor musunuz? Ben Dr. Elif Arslan. Portal çekirdeği aşırı yüklendi ve çöktü. Hepiniz geçtiniz, sonra kapı kapandı. Sizi geri alacağız. Hesaplara göre çekirdeği yeniden şarj etmek 100 gün sürecek. Lütfen hayatta kalın.',
  2: 'Portal her sabah birkaç saniyeliğine titreşiyor. Küçük nesneler geçebiliyor. Size kapsül gönderiyoruz, kampın yakınına düşecek.',
  3: 'Uyarı: sensörler kampın kuzeydoğusunda dev bir ısı izi gösteriyor. 8 ton civarı. Yuvası olabilir. Oraya gitmeyin.',
  4: 'Bulunduğunuz yer Geç Kretase, 68 milyon yıl önce. Etçillerin çoğu sesle ve kokuyla avlanıyor. Çömelerek yürüyün, çalılık sizi gizler.',
  6: 'Kamp ateşi büyük yırtıcıları uzak tutar. Gece ateşi söndürmeyin. Ateşsiz geçen gece, misafir demek.',
  8: 'Ekip 0\'ın sondası nehrin batısına, eski kamplarına düşmüştü. Kayıtlarını bulursanız bize çok yardımı olur.',
  10: 'Çekirdek yüzde 10. Her şey planlandığı gibi gidiyor. Annen sana selam söylüyor, Kaan da. Dayanın.',
  13: 'Triceratops ve Stegosaurus\'lara yaklaşmayın. Otçullar ama tehdit görünce saldırıyorlar. Eğilip yavaşça geri çekilin.',
  16: 'Raptorlar sürüyle avlanıyor ve sizi kuşatmaya çalışacaklar. Sırtınızı bir duvara, ağaca ya da ateşe verin.',
  20: 'Çekirdek yüzde 20. Bir aksilik: soğutma hattı patladı, iki gün kaybettik. Ama yetişeceğiz. Söz.',
  24: 'Ekip 0\'ın son kaydını çözdük: "Nehir kokumuzu siliyor." Takip ediliyorsanız suya girin.',
  28: 'Hava değişiyor. Volkanın aktivitesi artıyor, gece ışığı oradan. Endişelenmeyin, size ulaşmaz.',
  33: 'Üçte bir! Burada herkes tahta duvarınızı merak ediyor. Kampı güçlendirin: dev etçiller duvar yıkabiliyor ama yavaşlıyor.',
  40: 'Çekirdek yüzde 40. Hükümet projeyi kapatmak istedi. Kapatmadılar. Sizi bırakmayacağız.',
  47: 'Kapsüllerde ilaç var. Yaraları temiz tutun: 68 milyon yıl önce antibiyotik yok.',
  50: 'YARI YOL. Bu gece laboratuvarda pasta kesiyoruz, sizin için de bir dilim ayırdık.',
  57: 'Sensörler kampın etrafında çok fazla hareket gösteriyor. Bir şey sizi gözlüyor olabilir. Geceleri ateşi büyük tutun.',
  64: 'Kronos çekirdeği kararsızlaştı, bir süre kapsül gönderemeyebiliriz. Erzak biriktirin.',
  70: 'Çekirdek yüzde 70! Kararsızlığı çözdük. Kaan üç gündür uyumuyor.',
  77: 'Ekip 0\'ın kayıtlarındaki "büyük olan" Spinosaurus olabilir. Nehrin derin kısımlarından uzak durun.',
  84: 'Son düzlük. Lütfen fazla risk almayın. Yüzüncü gün portal yalnızca birkaç dakika açık kalabilecek.',
  90: 'On gün. Portalın açılışı büyük bir enerji dalgası yapacak. Ses ve ışık... her şeyi kampa çekecek. Hazırlanın.',
  95: 'Beş gün. Kampın etrafını temizleyin, portala giden yolu açık tutun.',
  98: 'İki gün. Elif burada. Lütfen dayanın.',
  99: 'Yarın sabah. Portal açılınca koşun. Arkanıza bakmayın.'
};
function scientistMsg(day) {
  const t = DMSG[day]; if (!t) return;
  AU.noise(1.2, .25, 0, 2500, 1800, 1, 'bandpass', .02, .2);
  say('Dr. Elif Arslan (portal paraziti)', t, Math.max(6, t.length * .055), 'radio');
  if (SET.voice !== false) AU.speak(t, { pitch: 1.1, rate: 1 });
  (S.dlog = S.dlog || []).push([day, t]);
}
// notes from Ekip 0 (the probe crew that never came back)
const DNOTES = [
  'EKİP 0 · GÜN 3\nSonda düştü, telsiz ölü. Burası Kretase. Gece kampın etrafında bir şey dolaştı, ayak izleri insan boyu kadar.',
  'EKİP 0 · GÜN 9\nKüçükler (tavuk boyunda olanlar) tek tek zararsız. Ama asla tek gelmiyorlar. Murat\'ın bacağını sürü hâlinde açtılar.',
  'EKİP 0 · GÜN 14\nGölde bir şey var. Su içmeye giden boynu uzunlar bile kenarda durmuyor. Suyu nehirden alın ve KAYNATIN.',
  'EKİP 0 · GÜN 21\nBüyük olanın yuvasını bulduk. Yumurtalardan birini aldık. Hata. İki gece boyunca peşimizi bırakmadı. Murat\'ı...',
  'EKİP 0 · GÜN 30\nNehir kokumuzu siliyor. Peşimizdeyken suya girip karşıya geçtik, bıraktı. Ateş de işe yarıyor, ama sadece büyüklerde.',
  'EKİP 0 · GÜN 41\nBen kaldım. Sonda pili bitiyor. Bunu bulan olursa: Kronos geri gelecek. Elif söz verdi. Yüzüncü günü bekleyin. Ben bekleyemedim.'
];
function readDinoNote(n) {
  S.taken[n.id] = 1; n.mesh.visible = false; NET.dirty = true; const i = JNOTES.indexOf(n), t = DNOTES[i % DNOTES.length];
  (S.dlog = S.dlog || []).push(['not', t]);
  panel(`<h2>Bulunan not</h2><p style="white-space:pre-line;font-family:Georgia,serif">${escH(t)}</p><div class="row"><button data-a="close">Kapat</button></div>`);
  if (i === 5) setTimeout(() => toast('Ekip 0\'ın bütün notlarını buldun.', 3), 500);
}
// supply capsules through the flickering portal
function dropCapsule() {
  if (isClient()) return; const a = R() * TAU, r = rr(8, 22);
  const c = { x: CAMP.x + Math.cos(a) * r, z: CAMP.z + Math.sin(a) * r, open: 0, id: 'cap' + S.day }; (S.dcaps = S.dcaps || []).push(c);
  if (!c.mesh) { c.mesh = new THREE.Mesh(new THREE.CylinderGeometry(.35, .35, .9, 12), new THREE.MeshStandardMaterial({ color: 0xc0c4c8, metalness: .8, roughness: .3, emissive: 0x113355, emissiveIntensity: .4 })); c.mesh.position.set(c.x, .45, c.z); c.mesh.rotation.z = 1.2; G.jungle.add(c.mesh); }
  PORTAL.flash = 1; setTimeout(() => btoast('Portal titredi ve bir ZAMAN KAPSÜLÜ düştü. Kampın yakınında.', 4), 600); NET.dirty = true;
}
function openCapsule(c) {
  c.open = 1; if (c.mesh) c.mesh.visible = false; NET.dirty = true; const i = S.inv, pick_ = R();
  const loot = pick_ < .25 ? (i.med += 2, '2 ilk yardım') : pick_ < .45 ? (i.ammo.a += 8, '8 ok') : pick_ < .6 ? (i.flares += 3, '3 işaret fişeği') : pick_ < .75 ? (i.food += 4, i.water += 4, '4 yiyecek, 4 su') : pick_ < .85 ? (i.ammo.p += 6, '6 tabanca mermisi') : (i.batt += 2, i.med += 1, '2 pil, 1 ilk yardım');
  const notes = ['"Kaan çizdi: kampın çevresine 4 duvar, ortada ateş. Gece öyle uyuyun."', '"Elif: Sizi düşünmeden geçen bir saatim yok."', '"Laboratuvardan: Pilleri idareli kullanın, ışık sizi görünür yapar."', '"Not: Yumurtalara dokunmayın! Ekip 0 bunu çok pahalı öğrendi."', '"Çocuklar sizin için resim çizdi. Bir dinozor ve gülen bir güneş."'];
  toast('Kapsül: ' + loot, 4); setTimeout(() => toast(pick(notes), 6), 1600);
}
function portalPanel() {
  const pct = Math.min(100, S.day), log = (S.dlog || []).slice(-6).reverse().map(([d, t]) => `<p class="dim"><b>${d === 'not' ? 'Not' : 'Gün ' + d}:</b> ${escH(t).slice(0, 220)}${t.length > 220 ? '…' : ''}</p>`).join('');
  panel(`<h2>Kronos-1 portalı</h2><p>Çekirdek şarjı: <b>%${pct}</b> · Kurtarmaya <b>${Math.max(0, 100 - S.day)} gün</b>.</p><div style="height:8px;background:#0006;border-radius:4px"><div style="height:8px;width:${pct}%;background:#3aa0ff;border-radius:4px"></div></div>
  <h3>Son mesajlar</h3>${log || '<p class="dim">Henüz mesaj yok.</p>'}<div class="row"><button data-a="ddex">Saha defteri</button><button data-a="close">Kapat</button></div>`, 'invp');
}
function portalOpen() {
  if (PORTAL.on) return; PORTAL.on = 1; S.flags.portalOpen = 1; NET.dirty = true;
  setTimeout(() => { say('Dr. Elif Arslan', 'ÇEKİRDEK YÜZDE YÜZ! PORTAL AÇIK! KAMPA KOŞUN, DAKİKALARINIZ VAR!', 6, 'radio'); AU.speak('Çekirdek yüzde yüz. Portal açık. Kampa koşun.', { pitch: 1.1, rate: 1.1 }); }, 1500);
  locBig('PORTAL AÇIK');
  if (!isClient()) setTimeout(() => { const d = DKEY.trex; let m = null; for (let k = 0; k < 40 && !m; k++) { const a = R() * TAU, r = 55 + k; m = spawnDino(d.i, CAMP.x + Math.cos(a) * r, CAMP.z + Math.sin(a) * r); } if (m) { m.boss = 1; makeAlpha(m); } if (m) { m.target = P; m.state = 'roar'; m.t = 2; } noise(CAMP.x, CAMP.z, 120, null, 1); btoast('Portalın uğultusu her şeyi uyandırdı. Bir şey geliyor!', 4); }, 9000);
}
function enterPortal() {
  if (!PORTAL.on) return;
  if (isClient()) { hostDo('dhome'); P.zone = 'house'; toast('Portaldan geçtin! Diğerlerini bekle…', 4); return; }
  S.flags.home = (S.flags.home || 0) + 1; P.zone = 'house';
  const left = humansOut().length; if (left === 0) dinoEnd(); else btoast('Biri portaldan geçti! Kalanlar: ' + left, 3);
}
function dinoEnd() { ending(aliveAllies().length + RP.size > 0 ? 'd_home' : 'd_alone'); }

/* ---------- cutscenes ---------- */
CINES.dino_intro = {
  dur: 25, noLight: 1,
  init() {
    S.flags.dino = 1; CS.me = false; DINO.labLight.on = true; DINO.labDisc.visible = false; PORTAL.on = 0;
    CS.fogD = .004; CS.fogC = [.75, .78, .8];
    CS.eli = cAct(RIG.doctor || RIG.woman, LAB.x - 4, LAB.z + 4.4, Math.PI * .85); CS.kaan = cAct(Object.assign({}, RIG.man, { cloth: 0xe8e8e8 }), LAB.x + 4, LAB.z + 4.6, -Math.PI * .85);
    P.zone = 'out'; P.x = LAB.x; P.z = LAB.z + 1.5; P.yaw = 0;
    placeAllies([[LAB.x - 1.6, LAB.z], [LAB.x + 1.6, LAB.z], [LAB.x - .8, LAB.z + 1.2], [LAB.x + .8, LAB.z + 1.2], [LAB.x, LAB.z + .5]]);
    for (const a of ALLY) { a.zone = 'out'; a.yaw = 0; }
    $('fade').style.opacity = 0; locBig('DİNOZOR ÇAĞI');
  },
  cues: [
    [.8, () => cline('Dr. Elif Arslan', 'Kronos-1 kalibrasyon tamam. Hedef: 68 milyon yıl önce. Sadece gözlem, altı saat.', 4)],
    [4.8, () => cline('Dr. Kaan Yıldız', 'Çekirdek yüzde yüz. Portal açılıyor!', 2.4)],
    [5.4, () => { DINO.labDisc.visible = true; AU.noise(4, .5, 0, 180, 60, 1, 'lowpass', 1, 1); }],
    [7.6, () => cline('Dr. Elif Arslan', 'Hiçbir şeye dokunmayın. Altı saat sonra kapıyı yeniden açıyoruz. İyi yolculuklar.', 3.6)],
    [11.6, () => { $('flash').style.transition = 'none'; $('flash').style.opacity = 1; setTimeout(() => { $('flash').style.transition = 'opacity 1.2s'; $('flash').style.opacity = 0; }, 120); AU.boom(); }, 1],
    [11.8, () => { P.x = PORTAL.x; P.z = PORTAL.z + 4; P.yaw = 0; placeAllies([[PORTAL.x - 2, PORTAL.z + 3], [PORTAL.x + 2, PORTAL.z + 3], [PORTAL.x - 1, PORTAL.z + 5], [PORTAL.x + 1, PORTAL.z + 5], [PORTAL.x, PORTAL.z + 6]]); for (const a of ALLY) a.yaw = Math.PI; PORTAL.on = 1; DINO.labLight.on = false; CS.fogD = null; CS.eli.hide = CS.kaan.hide = true; }, 1],
    [13.5, () => cline(nm(0, 'Kerem'), 'İnanılmaz... Gerçekten başardık. Şu ağaçlara bakın!', 3)],
    [15.2, () => { AU.roar(.5); }],
    [16.4, () => cline(nm(1, 'Selin'), 'Bu ses... ne kadar uzaktaydı?', 2.4)],
    [18.2, () => { AU.noise(.5, .7, 0, 6000, 2000, 1, 'highpass', .01, .3); shake(.4); for (let i = 0; i < 30; i++) part(PORTAL.x + rr(-3, 3), 3.6 + rr(-3, 3), PORTAL.z, rr(-4, 4), rr(0, 5), rr(-1, 4), .8, [.6, .85, 1], 4, 9.8, true); }],
    [19.4, () => { AU.boom(); shake(1); PORTAL.on = 0; for (let i = 0; i < 40; i++) part(PORTAL.x + rr(-2, 2), 3.6 + rr(-2, 2), PORTAL.z, rr(-6, 6), rr(0, 6), rr(-2, 6), 1, [1, .7, .3], 6, 9.8, true); dust(PORTAL.x, .5, PORTAL.z, 30); }, 1],
    [20.2, () => { say('Dr. Elif Arslan (parazit)', '...ekip... çekirdek... aşırı yük... kapan... sizi geri... yüz gün... dayanın...', 4, 'radio'); AU.noise(3, .3, 0, 2500, 1800, 1, 'bandpass', .02, .4); }],
    [24.4, () => locBig('GÜN 1 / 100'), 1],
  ],
  tick(d, t, dt) { if (DINO.labDisc) { DINO.labDisc.material.uniforms.uT.value = T; DINO.labDisc.material.uniforms.uOn.value = t > 5.4 && t < 11.8 ? Math.min(1, (t - 5.4) * .8) : 0; } },
  cam(o, t) {
    const L = LAB, Pp = PORTAL;
    shotCam(o, [
      [0, 5, [L.x + 7, 2.6, L.z + 7.5], [L.x + 5.5, 2.4, L.z + 7], [L.x, 2, L.z - 3], [L.x, 2.2, L.z - 4], 55, 50],
      [5, 9.5, [L.x + 1.5, 2.2, L.z + 3], [L.x + 1, 2.4, L.z + 1.5], [L.x, 3.4, L.z - 6], [L.x, 3.6, L.z - 6], 50, 42, .3],
      [9.5, 11.8, [L.x, 1.7, L.z + 1.5], [L.x, 3.4, L.z - 5.6], [L.x, 3.5, L.z - 8], [L.x, 3.6, L.z - 9], 60, 80],
      [11.8, 15, [Pp.x, 3.4, Pp.z + .6], [Pp.x, 1.8, Pp.z + 7], [Pp.x, 3, Pp.z + 30], [Pp.x + 8, 4, Pp.z + 40], 75, 62],
      [15, 18.2, [Pp.x - 4, 1.8, Pp.z + 9], [Pp.x - 4.5, 2, Pp.z + 10], [Pp.x + 30, 8, Pp.z - 60], [Pp.x + 60, 10, Pp.z - 80], 50, 44, .3],
      [18.2, 25, [Pp.x + 3, 2.2, Pp.z + 9], [Pp.x + 4, 2.6, Pp.z + 12], [Pp.x, 3.4, Pp.z], [Pp.x, 3.2, Pp.z], 48, 55, .8],
    ], t);
  },
  end() {
    PORTAL.on = 0; if (DINO.labDisc) DINO.labDisc.visible = false; DINO.labLight.on = false;
    P.zone = 'out'; P.x = PORTAL.x; P.z = PORTAL.z + 5; P.yaw = Math.PI; for (const a of ALLY) { a.zone = 'out'; a.mode = 'follow'; }
    if (S.phase === 'intro') { S.phase = 'day'; S.clock = 9; setLetterbox(false); }
    setTimeout(() => toast('Kamp: çadırda UYU, ateşi odunla YAK. Tab: envanter, Üretim: taş balta, mızrak, yay.', 8), 1200);
    setTimeout(() => toast('Etçiller sesi ve kokuyu takip eder. Çömel (C), çalılıkta saklan, suya gir.', 8), 9500);
    setTimeout(() => scientistMsg(1), 17000);
  }
};
CINES.d_apex = {
  dur: 8.5, freeze: 1,
  init(d) { CS.m = MONS.find(m => m.id === d.id) || { x: d.x, z: d.z, yaw: 0, sp: d.sp }; CS.view = { x: P.x, z: P.z }; },
  cues: [
    [.6, d => { const m = CS.m; m.state = 'roar'; m.atkT = 2; dinoVoice(m, 'roar'); shake(1.2); }],
    [3.4, d => cline(nm(0, 'İç ses'), 'Kıpırdama... Bu bir ' + DINOS[d.sp].n + '.', 2.6, { pitch: .7, rate: .85, cls: 'whisper' })],
    [6, d => cline(nm(1, 'İç ses'), 'Seni duyarsa koşmanın faydası yok. Ateşe ya da suya.', 2.6, { pitch: .7, rate: .85, cls: 'whisper' })],
  ],
  cam(o, t, d) {
    const m = CS.m, D = DINOS[d.sp], hx = m.x - Math.sin(m.yaw) * D.L * .4, hz = m.z - Math.cos(m.yaw) * D.L * .4, V = CS.view;
    shotCam(o, [
      [0, 3.4, [V.x, 1.6, V.z], [V.x, 1.6, V.z], [hx, D.eye * .9, hz], [hx, D.eye, hz], 55, 30, .4],
      [3.4, 8.5, () => [m.x + Math.cos(m.yaw) * D.L * .9, 1, m.z - Math.sin(m.yaw) * D.L * .9], null, () => [hx, D.eye * .95, hz], null, 50, 46, .6],
    ], t);
  },
  end(d) { const m = CS.m; if (m && m.alive) { m.state = 'wander'; m.t = 4; m.roared = 1; } }
};

/* ---------- starting a Cretaceous game ---------- */
function dinoNewGame() {
  S.flags.dino = 1; P.ride = 0; arkS(); setModeNames(true); dinoWeapons();
  const i = S.inv; Object.assign(i, { food: 6, water: 6, med: 2, flares: 2, batt: 2, cloth: 2, wood: 0, metal: 0, hide: 0, bone: 0, meat: 0, dirty: 0 });
  i.w.pistol = 1; i.mag.pistol = 12; i.ammo.p = 6; i.w.axe = 0; Object.assign(i, { berry: 0, narko: 0, seed: 2, saddle: 0 }); Object.assign(i.w, { club: 0, tbow: 0, bola: 0 }); Object.assign(i.mag, { tbow: 0, bola: 0 }); Object.assign(i.ammo, { a: 0, t: 0, b: 0 });
  S.phase = 'intro'; CARS = []; MONS = []; CAMPF.length = 0;
  toast('Kretase yükleniyor…', 3);
  ensureDino().then(() => { if (S.phase !== 'intro') return; cineStart('dino_intro'); });
}
function dinoMapDraw(g, W, H) {
  const x0 = JX - JH - 20, z0 = JZ - JH - 20, sz = 2 * JH + 40, sx = W / sz, szz = H / sz, X = x => (x - x0) * sx, Z = z => (z - z0) * szz;
  g.fillStyle = '#16200f'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#2b5a6a'; g.lineCap = 'round'; g.beginPath(); for (let x = x0; x <= x0 + sz; x += 5) { const z = riverZ(x); x === x0 ? g.moveTo(X(x), Z(z)) : g.lineTo(X(x), Z(z)); } g.lineWidth = 10 * sx; g.stroke();
  g.fillStyle = '#2b5a6a'; g.beginPath(); g.arc(X(LAKE.x), Z(LAKE.z), LAKE.r * sx, 0, TAU); g.fill();
  const pin = (x, z, c, t) => { g.fillStyle = c; g.beginPath(); g.arc(X(x), Z(z), 6 * devicePixelRatio, 0, TAU); g.fill(); g.fillStyle = '#e6e1d7'; g.font = `${12 * devicePixelRatio}px system-ui`; g.fillText(t, X(x) + 9 * devicePixelRatio, Z(z) + 4 * devicePixelRatio); };
  for (const b of (S.flags.bags || [])) pin(b.x, b.z, '#ff5040', '☠ çanta');
  for (const m of MONS) if (m.tamed && m.alive) { g.fillStyle = '#40ff80'; g.fillRect(X(m.x) - 3, Z(m.z) - 3, 6, 6); }
  if (S.day >= 50) for (const m of MONS) if (m.bossN && m.alive) pin(m.x, m.z, '#ff2020', m.bossN);
  pin(CAMP.x, CAMP.z, '#3aa0ff', 'Kamp · Portal'); pin(OLDCAMP.x, OLDCAMP.z, '#c9a23a', 'Ekip 0 kampı');
  if (S.flags.dex_trex || S.day >= 3) pin(REXNEST.x, REXNEST.z, '#c0392b', 'Büyük yuva (UZAK DUR)');
  for (const c of (S.dcaps || [])) if (!c.open) pin(c.x, c.z, '#9ad0ff', 'Kapsül');
  const me = (x, z, yaw, c) => { g.save(); g.translate(X(x), Z(z)); g.rotate(-yaw); g.fillStyle = c; g.beginPath(); g.moveTo(0, -9 * devicePixelRatio); g.lineTo(6 * devicePixelRatio, 7 * devicePixelRatio); g.lineTo(-6 * devicePixelRatio, 7 * devicePixelRatio); g.fill(); g.restore(); };
  for (const r of RP.values()) if (r.zone === 'out') me(r.x, r.z, r.yaw, '#7ad07a'); me(P.x, P.z, P.yaw, '#ebbe28');
}
