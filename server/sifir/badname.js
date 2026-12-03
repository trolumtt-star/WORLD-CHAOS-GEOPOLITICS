// İsim filtresi: küfür, +18, hakaret ve terör/nefret çağrışımlı isimleri yakalar.
// Aynı fonksiyonun bir kopyası oyunda (sifir/src/7_net.js) anında uyarı için var; asıl karar sunucuda.
const LEET = { '0': 'o', '1': 'i', '!': 'i', '|': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't', '8': 'b', '9': 'g', '6': 'g' };
const TR = { 'ş': 's', 'ç': 'c', 'ğ': 'g', 'ö': 'o', 'ü': 'u', 'â': 'a', 'î': 'i', 'û': 'u', 'İ': 'i' };
// kelimenin herhangi bir yerinde geçerse
const ROOTS = ['orospu', 'orspu', 'oruspu', 'orosbu', 'yarrak', 'yarak', 'yarra', 'yarrag', 'amcik', 'amcig', 'amina', 'aminak', 'aminako', 'aminiz', 'amini', 'amk', 'amq', 'pezevenk', 'pezeveng', 'kahpe', 'kaltak', 'fahise', 'gavat', 'ibne', 'yavsak', 'serefsiz', 'dalyarak', 'dalyarrak', 'tasak', 'dassak', 'tassak', 'sakso', 'porno', 'porn', 'seks', 'sex', 'penis', 'vajina', 'vagina', 'klitoris', 'tecavuz', 'pedofil', 'sikis', 'siktir', 'sikti', 'sikik', 'sikiy', 'sikey', 'sikec', 'sikerim', 'sikeri', 'siken', 'sikim', 'sikin', 'sikmek', 'sokuk', 'gotveren', 'gotunu', 'gotun', 'gotlek', 'gotos', 'kancik', 'puşt', 'pust', 'oc', 'ananı', 'anani', 'anasini', 'bacini', 'bacin', 'fuck', 'fuk', 'shit', 'bitch', 'dick', 'cock', 'cunt', 'pussy', 'whore', 'slut', 'nigg', 'nigga', 'faggot', 'rape', 'hitler', 'nazi', 'ocalan', 'pkk', 'isid', 'isis', 'daes', 'feto', 'teror'];
// tek başına bir kelimeyse (başka kelimelerin içinde masum olabilir)
const WORDS = ['aq', 'amq', 'mk', 'sg', 'oc', 'pic', 'got', 'am', 'apo', 'sik', 'sok', 'yarrak', 'meme', 'gay', 'lez', 'ass', 'yarak'];
function norm(s, keepDotless) {
  let t = String(s || '').toLocaleLowerCase('tr');
  t = [...t].map(c => LEET[c] || (keepDotless && c === 'ı' ? 'ı' : c === 'ı' ? 'i' : TR[c] || c)).join('');
  return t;
}
export function badName(s) {
  if (!s) return false;
  for (const keep of [false, true]) {
    const t = norm(s, keep);
    const flat = t.replace(/[^a-zı]/g, '').replace(/(.)\1+/g, '$1');
    const words = t.split(/[^a-zı]+/).filter(Boolean).map(w => w.replace(/(.)\1+/g, '$1'));
    // "sik" ailesi yalnızca ı korunmuş halde: "sıkıntı" masum kalsın
    for (const r of ROOTS) { if (r.length <= 2) continue; if (/^sik/.test(r) && !keep) continue; if (flat.includes(r)) return true; }
    for (const w of WORDS) if (words.includes(w) || flat === w) return true;
  }
  return false;
}

// Sohbet: küfürlü kelimeleri yıldızla kapatır (tek tek ve harf harf aralıklı yazılanlar dahil)
export function censor(text) {
  const toks = String(text || '').split(/(\s+)/);
  const star = w => w.replace(/[^\s]/g, '*');
  for (let i = 0; i < toks.length; i++) if (toks[i].trim() && badName(toks[i])) toks[i] = star(toks[i]);
  // "o r o s p u" gibi aralıklı yazım
  const idx = []; for (let i = 0; i < toks.length; i++) if (toks[i].trim()) idx.push(i);
  for (let a = 0; a < idx.length; a++) {
    if (toks[idx[a]].replace(/[^\p{L}\d]/gu, '').length > 2) continue;
    let b = a, joined = ''; while (b < idx.length && toks[idx[b]].replace(/[^\p{L}\d]/gu, '').length <= 2) { joined += toks[idx[b]]; b++; }
    if (b - a >= 2 && badName(joined)) for (let k = a; k < b; k++) toks[idx[k]] = star(toks[idx[k]]);
    a = b - 1;
  }
  return toks.join('');
}
