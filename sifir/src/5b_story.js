/* ================= STORY BEATS ================= */
function firstOut() {
  S.flags.firstOut = 1;
  const m = isClient() ? null : spawnMon('stalker', -4.2, 3.2);
  if (m) { m.state = 'idle'; m.t = 6; m.tx = -5.5; m.tz = 4.5; }
  const al = aliveAllies().filter(a => !a.sold);
  const a1 = al[0] ? al[0].name : 'İç ses', a2 = al[1] ? al[1].name : a1;
  if (m) setTimeout(() => say(a1, 'Şşşt! Dur... salonda bir şey var.', 3), 1200);
  if (m) setTimeout(() => say(a2, 'Gözleri... yok. Bizi GÖREMİYOR. Sakın ses çıkarma.', 3.5), 4600);
  setTimeout(() => toast('Onlar KÖR. Işık seni ele vermez, SES verir.', 6), 2600);
  setTimeout(() => toast('Koşmak (Shift) ve ateş etmek gürültü yapar. Eğilerek (C) yürümek neredeyse sessiz.', 7), 8500);
  setTimeout(() => toast('Sol alttaki ses göstergesini izle. Mikrofon açıksa gerçek sesin de duyulur!', 7), 15000);
  setTimeout(() => toast('B: inşa · M: harita · Q: ekip bekle/takip · V: bağır (yem) · Garajdaki kamyoneti kullanabilirsin.', 8), 22000);
}
function resetWorldObjs() {
  for (const t of TREES) { t.hp = 3; if (t.col) t.col.dead = !!(S && S.cut[t.id]); }
}
