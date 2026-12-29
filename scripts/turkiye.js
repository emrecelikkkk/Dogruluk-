// Türkiye geneli sıcaklık doğruluğu: havalimanı ölçümleri (METAR) ile bir gün önceki model tahminlerini karşılaştırır,
// ECMWF / ICON / GFS için en doğru karma payını bulur. Haftada bir kendiliğinden çalışır (.github/workflows/turkiye.yml).
// Çıktı: results/turkiye.json (Gökyüzü uygulaması payları buradan okur) ve results/turkiye-gecmis.csv
// Yeni pay ancak istasyonların İKİ yarısında da, seçilirken görülmeyen istasyonlarda eskisinden iyiyse benimsenir.
const fs = require('fs'), path = require('path');
const RESULTS_DIR = process.env.RESULTS_DIR || path.join(__dirname, '..', 'results');
const SAAT = 3600, GUN = 86400, GERI = 45;
const MODELLER = ['ecmwf_ifs025', 'icon_seamless', 'gfs_seamless'], AD = ['ecmwf', 'icon', 'gfs'];
const VARSAYILAN = [0.3, 0.7, 0]; // 29 Aralık 2026 ölçümü, 50 havalimanı
const EN_AZ_SAAT = 400, EN_AZ_ISTASYON = 30, EN_AZ_KAZANC = 0.005;
// [kod, ad, enlem, boylam, yükseklik m]
const TR_ISTASYON = [
  ["LTAB","Ankara Güvercinlik",39.935,32.741,819],
  ["LTAC","Ankara Esenboğa",40.128,32.995,952],
  ["LTAD","Ankara Etimesgut",39.95,32.689,809],
  ["LTAE","Ankara Mürted",40.079,32.566,843],
  ["LTAF","Adana Şakirpaşa",36.982,35.28,20],
  ["LTAG","Adana İncirlik",37.002,35.426,73],
  ["LTAH","Afyon",38.726,30.601,1009],
  ["LTAI","Antalya Havalimanı",36.899,30.801,54],
  ["LTAJ","Gaziantep",36.947,37.479,706],
  ["LTAL","Kastamonu",41.314,33.796,1073],
  ["LTAN","Konya",37.979,32.562,1034],
  ["LTAP","Merzifon",40.829,35.522,536],
  ["LTAR","Sivas",39.814,36.904,1597],
  ["LTAS","Zonguldak",41.506,32.089,13],
  ["LTAT","Malatya",38.435,38.091,862],
  ["LTAU","Kayseri",38.77,35.495,1056],
  ["LTAV","Sivrihisar",39.452,31.365,971],
  ["LTAW","Tokat",40.325,36.391,567],
  ["LTAY","Denizli Çardak",37.786,29.701,852],
  ["LTAZ","Nevşehir",38.772,34.535,945],
  ["LTBA","Atatürk Havalimanı",40.972,28.824,50],
  ["LTBD","Aydın",37.815,27.888,31],
  ["LTBF","Balıkesir",39.619,27.926,104],
  ["LTBG","Bandırma",40.318,27.978,52],
  ["LTBH","Çanakkale",40.138,26.427,7],
  ["LTBI","Eskişehir",39.784,30.582,787],
  ["LTBJ","İzmir Adnan Menderes",38.292,27.157,126],
  ["LTBL","İzmir Çiğli",38.513,27.01,5],
  ["LTBO","Uşak",38.681,29.472,883],
  ["LTBQ","Kocaeli Cengiz Topel",40.735,30.083,55],
  ["LTBR","Bursa Yenişehir",40.255,29.563,233],
  ["LTBS","Dalaman",36.713,28.793,6],
  ["LTBT","Akhisar",38.809,27.834,80],
  ["LTBU","Çorlu",41.138,27.919,175],
  ["LTBY","Eskişehir",39.812,30.519,789],
  ["LTCA","Elazığ",38.598,39.283,892],
  ["LTCB","Ordu-Giresun",40.967,38.086,3],
  ["LTCC","Diyarbakır",37.894,40.201,686],
  ["LTCD","Erzincan",39.71,39.527,1153],
  ["LTCE","Erzurum",39.957,41.17,1757],
  ["LTCF","Kars",40.562,43.115,1795],
  ["LTCG","Trabzon",40.995,39.79,32],
  ["LTCI","Van",38.468,43.332,1670],
  ["LTCJ","Batman",37.929,41.117,555],
  ["LTCK","Muş",38.748,41.661,1267],
  ["LTCL","Siirt",37.979,41.84,610],
  ["LTCM","Sinop",42.018,35.072,6],
  ["LTCN","Kahramanmaraş",37.539,36.954,525],
  ["LTCO","Ağrı",39.656,43.026,1665],
  ["LTCP","Adıyaman",37.731,38.469,675],
  ["LTCR","Mardin",37.223,40.632,527],
  ["LTCS","Şanlıurfa GAP",37.446,38.896,825],
  ["LTCT","Iğdır",39.977,43.877,945],
  ["LTCU","Bingöl",38.86,40.594,1069],
  ["LTCV","Şırnak",37.365,42.058,621],
  ["LTCW","Hakkâri",37.55,44.238,1951],
  ["LTDA","Hatay",36.361,36.286,82],
  ["LTDB","Çukurova",36.891,35.071,11],
  ["LTFA","İzmir Kaklıç",38.518,26.977,4],
  ["LTFB","İzmir Selçuk Efes",37.951,27.329,3],
  ["LTFC","Isparta",37.855,30.368,864],
  ["LTFD","Balıkesir Koca Seyit",39.553,27.01,15],
  ["LTFE","Milas-Bodrum",37.249,27.664,6],
  ["LTFG","Gazipaşa",36.299,32.297,28],
  ["LTFH","Samsun Çarşamba",41.254,36.568,5],
  ["LTFJ","Sabiha Gökçen",40.899,29.309,95],
  ["LTFK","Gökçeada",40.204,25.883,26],
  ["LTFM","İstanbul Havalimanı",41.275,28.732,99],
  ["LTFO","Rize–Artvin",41.18,40.849,5]
];

const bekle = ms => new Promise(r => setTimeout(r, ms));
async function al(url, ms = 60000, deneme = 4) {
  let son;
  for (let i = 0; i < deneme; i++) {
    if (i) await bekle(5000 * 2 ** (i - 1));
    try { const r = await fetch(url, { signal: AbortSignal.timeout(ms) }); if (r.ok) return await r.text(); son = new Error('HTTP ' + r.status); } catch (e) { son = e; }
  }
  throw son;
}

// METAR CSV → istasyon kodu → [{ts, t}]
function olcumOku(csv) {
  const satir = csv.trim().split('\n'), b = satir[0].split(','), is = b.indexOf('station'), iv = b.indexOf('valid'), it = b.indexOf('tmpc'), out = {};
  if (is < 0 || iv < 0 || it < 0) throw new Error('Beklenmeyen ölçüm yanıtı');
  for (const l of satir.slice(1)) {
    const c = l.split(','), ts = Date.parse(String(c[iv]).replace(' ', 'T') + 'Z') / 1000, t = c[it] === '' || c[it] === 'M' ? NaN : Number(c[it]);
    if (Number.isFinite(ts) && Number.isFinite(t) && t > -60 && t < 60) (out[c[is]] ??= []).push({ ts, t });
  }
  for (const k in out) out[k].sort((x, y) => x.ts - y.ts);
  return out;
}
// Saat başı değeri iki yandaki rapordan ara değerle bulunur
function saatBasi(o) {
  const m = new Map();
  for (let i = 1; i < o.length; i++) {
    const p = o[i - 1], n = o[i];
    if (n.ts === p.ts || n.ts - p.ts > 1.6 * SAAT) continue;
    for (let t = Math.ceil(p.ts / SAAT) * SAAT; t <= n.ts; t += SAAT) m.set(t, p.t + (n.t - p.t) * (t - p.ts) / (n.ts - p.ts));
  }
  return m;
}
// → [[ecmwf, icon, gfs, ölçüm], ...]
function eslestir(hourly, olcum) {
  const out = [];
  hourly.time.forEach((ts, i) => {
    const o = olcum.get(ts), f = MODELLER.map(m => (hourly['temperature_2m_previous_day1_' + m] || [])[i]);
    if (o != null && f.every(v => v != null && Number.isFinite(v))) out.push([...f, o]);
  });
  return out;
}
const ort = a => a.reduce((x, y) => x + y, 0) / a.length;
const hata = (w, c) => ort(c.map(x => Math.abs(w[0] * x[0] + w[1] * x[1] + w[2] * x[2] - x[3])));
const genel = (w, L) => ort(L.map(s => hata(w, s.c))); // her istasyon eşit sayılır
const IZGARA = []; for (let e = 0; e <= 20; e++) for (let g = 0; e + g <= 20; g++) IZGARA.push([e / 20, (20 - e - g) / 20, g / 20]);
const enIyi = L => IZGARA.map(w => [genel(w, L), w]).sort((a, b) => a[0] - b[0])[0][1];
function paySec(L, eski) {
  const A = L.filter((_, i) => i % 2), B = L.filter((_, i) => !(i % 2));
  const kA = genel(eski, B) - genel(enIyi(A), B), kB = genel(eski, A) - genel(enIyi(B), A);
  const yeni = enIyi(L), degisti = kA > EN_AZ_KAZANC && kB > EN_AZ_KAZANC;
  return { pay: degisti ? yeni : eski, degisti, aday: yeni, kazanc: [kA, kB] };
}
const paylar = w => Object.fromEntries(AD.map((a, i) => [a, w[i]]));
const y3 = x => Math.round(x * 1000) / 1000;

async function calis() {
  const S = TR_ISTASYON.map(([id, ad, lat, lon, yuk]) => ({ id, ad, lat, lon, yuk })), L = [], simdi = Date.now();
  const a = new Date(simdi - GERI * GUN * 1000), z = new Date(simdi + GUN * 1000), g = (d, n) => `year${n}=${d.getUTCFullYear()}&month${n}=${d.getUTCMonth() + 1}&day${n}=${d.getUTCDate()}`;
  for (let i = 0; i < S.length; i += 6) {
    const P = S.slice(i, i + 6);
    try {
      const O = olcumOku(await al(`https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?${P.map(s => 'station=' + s.id).join('&')}&data=tmpc&${g(a, 1)}&${g(z, 2)}&tz=Etc/UTC&format=onlycomma&latlon=no&missing=M&trace=T&direct=no&report_type=3&report_type=4`, 180000));
      const V = P.filter(s => (O[s.id] || []).length > 300);
      if (V.length) {
        const j = JSON.parse(await al(`https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${V.map(s => s.lat)}&longitude=${V.map(s => s.lon)}&elevation=${V.map(s => s.yuk)}&hourly=temperature_2m_previous_day1&models=${MODELLER}&past_days=${GERI}&forecast_days=1&timeformat=unixtime&timezone=GMT`)), R = Array.isArray(j) ? j : [j];
        V.forEach((s, k) => { const c = eslestir(R[k].hourly, saatBasi(O[s.id])); if (c.length >= EN_AZ_SAAT && Math.min(...[0, 1].map(m => hata([m ? 0 : 1, m, 0], c))) < 5) L.push({ ...s, c }); });
      }
      console.log(`${Math.min(i + 6, S.length)}/${S.length} • kullanılan ${L.length}`);
    } catch (e) { console.error(`Atlandı (${P.map(s => s.id)}): ${e.message}`); }
    await bekle(1500);
  }
  if (L.length < EN_AZ_ISTASYON) throw new Error(`Yalnızca ${L.length} istasyon; önceki sonuç korunuyor`);
  const dosya = path.join(RESULTS_DIR, 'turkiye.json');
  let eski = VARSAYILAN; try { const p = JSON.parse(fs.readFileSync(dosya, 'utf8')).pay; if (AD.every(k => Number.isFinite(p[k]))) eski = AD.map(k => p[k]); } catch (_) {}
  const k = paySec(L, eski), H = { karma: genel(k.pay, L), ecmwf: genel([1, 0, 0], L), icon: genel([0, 1, 0], L), gfs: genel([0, 0, 1], L) };
  const sonuc = {
    olusturma: new Date(simdi).toISOString(), gun: GERI, istasyonSayisi: L.length, saatSayisi: L.reduce((x, s) => x + s.c.length, 0),
    pay: paylar(k.pay), degisti: k.degisti, aday: paylar(k.aday), gorulmeyenKazanc: k.kazanc.map(y3),
    hata: Object.fromEntries(Object.entries(H).map(([a2, v]) => [a2, y3(v)])),
    istasyonlar: L.map(s => ({ id: s.id, ad: s.ad, n: s.c.length, karma: y3(hata(k.pay, s.c)), ecmwf: y3(hata([1, 0, 0], s.c)), icon: y3(hata([0, 1, 0], s.c)), gfs: y3(hata([0, 0, 1], s.c)) })),
  };
  fs.writeFileSync(dosya, JSON.stringify(sonuc, null, 1));
  const csv = path.join(RESULTS_DIR, 'turkiye-gecmis.csv');
  if (!fs.existsSync(csv)) fs.writeFileSync(csv, 'tarih,istasyon,pay_ecmwf,pay_icon,pay_gfs,degisti,hata_karma,hata_ecmwf,hata_icon,hata_gfs\n');
  fs.appendFileSync(csv, [sonuc.olusturma.slice(0, 10), L.length, ...k.pay, k.degisti ? 'evet' : 'hayir', ...['karma', 'ecmwf', 'icon', 'gfs'].map(x => sonuc.hata[x])].join(',') + '\n');
  console.log(JSON.stringify({ pay: sonuc.pay, degisti: k.degisti, aday: sonuc.aday, kazanc: sonuc.gorulmeyenKazanc, hata: sonuc.hata }));
}
module.exports = { olcumOku, saatBasi, eslestir, hata, genel, enIyi, paySec, TR_ISTASYON };
if (require.main === module) calis().catch(e => { console.error('HATA:', e.message); process.exit(1); });
