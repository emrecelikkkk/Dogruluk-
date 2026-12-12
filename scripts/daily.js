// Günlük doğruluk ölçümü: son 7 gün (7 gün öncesine kadar) için tahmin ve gerçekleşen değerleri karşılaştırır.
// Çıktı: results/daily-YYYY-MM-DD.json ve results/history.csv (her çalıştırmada bir satır ekler).
// Ortam değişkenleri (isteğe bağlı): LAT, LON, ARCHIVE_BASE, PREV_BASE, RESULTS_DIR, TODAY (YYYY-MM-DD, test için)
const fs = require('fs');
const path = require('path');
const C = require('../dogruluk-core.js');

const LAT = process.env.LAT || '37.59';
const LON = process.env.LON || '36.94';
const ARCHIVE_BASE = process.env.ARCHIVE_BASE || 'https://archive-api.open-meteo.com';
const PREV_BASE = process.env.PREV_BASE || 'https://previous-runs-api.open-meteo.com';
const RESULTS_DIR = process.env.RESULTS_DIR || path.join(__dirname, '..', 'results');
// "Hibrit (uygulama)" uygulamanın gösterdiği değerdir (Open-Meteo best_match). Diğerleri tekil modeller.
const MODELLER = [
  { ad: 'Hibrit (uygulama)', kod: 'best_match' },
  { ad: 'ECMWF', kod: 'ecmwf_ifs025' },
  { ad: 'GFS', kod: 'gfs_seamless' },
  { ad: 'ICON', kod: 'icon_seamless' },
];
const DEGISKENLER = ['temperature_2m', 'precipitation', 'wind_speed_10m', 'precipitation_probability'];
const UFUKLAR = [1, 2, 3];
const MIN_N = 48; // bu sayının altında kalan sonuçlar "yetersiz" işaretlenir

const gun = d => d.toISOString().slice(0, 10);

// Pencere: bugünden 7 gün önce biten 7 günlük aralık (arşiv gecikmesi için)
function pencere(bugunStr) {
  const bugun = new Date(bugunStr + 'T00:00:00Z');
  const bit = new Date(bugun.getTime() - 7 * 86400000);
  const bas = new Date(bit.getTime() - 6 * 86400000);
  return { start: gun(bas), end: gun(bit) };
}

async function getir(url, etiket) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${etiket}: HTTP ${res.status}`);
  const data = await res.json();
  if (!data.hourly || !Array.isArray(data.hourly.time)) {
    throw new Error(`${etiket}: yanıt biçimi beklenenden farklı (hourly.time yok)`);
  }
  return data.hourly;
}

function sorgu(p) {
  return `latitude=${LAT}&longitude=${LON}&start_date=${p.start}&end_date=${p.end}&timezone=GMT&timeformat=unixtime`;
}

async function olc(p) {
  const obs = await getir(`${ARCHIVE_BASE}/v1/archive?${sorgu(p)}&hourly=temperature_2m,precipitation,wind_speed_10m`, 'Gerçekleşen (ERA5)');
  const sonuclar = [];
  for (const m of MODELLER) {
    const alanlar = [];
    for (const u of UFUKLAR) for (const d of DEGISKENLER) alanlar.push(`${d}_previous_day${u}`);
    const h = await getir(`${PREV_BASE}/v1/forecast?${sorgu(p)}&hourly=${alanlar.join(',')}&models=${m.kod}`, `${m.ad} tahmini`);
    for (const u of UFUKLAR) {
      const st = C.horizonStats(h, obs, u);
      sonuclar.push({
        model: m.ad, ufuk: u,
        sicaklik: st.sicaklik, ruzgar: st.ruzgar, yagis: st.yagis, kural: st.kural,
        yeterli: st.sicaklik.n >= MIN_N,
        olasilik: olasilikTanisi(h, u),
      });
    }
  }
  return sonuclar;
}

// Tanı: uygulama kuralının girdisi olan olasılık alanı gerçekten var mı, değerleri hangi ölçekte?
// Kuralın neden tetiklenmediğini görmek için JSON'a yazılır (karar için değil).
function olasilikTanisi(h, u) {
  const k = C.findKey(h, `precipitation_probability_previous_day${u}`);
  if (!k) return { alanVar: false };
  const degerler = (h[k] || []).map(Number).filter(Number.isFinite);
  if (!degerler.length) return { alanVar: true, sayi: 0 };
  const maks = Math.max(...degerler);
  return {
    alanVar: true,
    anahtar: k,
    sayi: degerler.length,
    maks: +maks.toFixed(2),
    esikUstuSaat: degerler.filter(v => v >= C.UYGULAMA_ESIK).length,
    olcek: maks <= 1 ? '0-1 (olasılık oranı?)' : '0-100 (yüzde)',
  };
}

const CSV_BASLIK = 'olcum_tarihi,pencere_bas,pencere_bit,model,ufuk_gun,sicaklik_yanlilik,sicaklik_mae,sicaklik_rmse,ruzgar_mae,yagis_pod,yagis_far,yagis_csi,kural_pod,kural_far,kural_csi,n,yeterli';
const bos = v => (v === null || v === undefined ? '' : v);

async function main() {
  const bugun = process.env.TODAY || gun(new Date());
  const p = pencere(bugun);
  const sonuclar = await olc(p);
  fs.mkdirSync(RESULTS_DIR, { recursive: true });

  const jsonYol = path.join(RESULTS_DIR, `daily-${bugun}.json`);
  fs.writeFileSync(jsonYol, JSON.stringify({ olcumTarihi: bugun, konum: { lat: LAT, lon: LON }, pencere: p, sonuclar }, null, 2) + '\n');

  const csvYol = path.join(RESULTS_DIR, 'history.csv');
  if (!fs.existsSync(csvYol)) fs.writeFileSync(csvYol, CSV_BASLIK + '\n');
  const satirlar = sonuclar.map(s => [
    bugun, p.start, p.end, s.model, s.ufuk,
    bos(s.sicaklik.bias), bos(s.sicaklik.mae), bos(s.sicaklik.rmse),
    bos(s.ruzgar.mae), bos(s.yagis.pod), bos(s.yagis.far), bos(s.yagis.csi),
    bos(s.kural && s.kural.pod), bos(s.kural && s.kural.far), bos(s.kural && s.kural.csi),
    s.sicaklik.n, s.yeterli ? 'evet' : 'hayir',
  ].join(','));
  // Aynı gün iki kez çalışırsa satırı çoğaltma
  const mevcut = fs.readFileSync(csvYol, 'utf8').split('\n');
  const yeni = mevcut.filter(l => !l.startsWith(bugun + ',')).concat(satirlar).filter(Boolean);
  fs.writeFileSync(csvYol, [CSV_BASLIK, ...yeni.filter(l => l !== CSV_BASLIK)].join('\n') + '\n');

  console.log(`Tamam: ${sonuclar.length} satır, pencere ${p.start}..${p.end}, dosya ${path.basename(jsonYol)}`);
}

main().catch(e => {
  console.error('HATA:', e.message);
  process.exit(1);
});
