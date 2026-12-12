// Günlük doğruluk ölçümü: her konum için son 7 günün (7 gün öncesine kadar biten pencere) tahminlerini gerçekleşenlerle karşılaştırır.
// Çıktı: results/daily-YYYY-MM-DD-<konum>.json ve results/history.csv (her çalıştırmada konum × model × ufuk satırları).
// Ortam değişkenleri (isteğe bağlı): ARCHIVE_BASE, PREV_BASE, RESULTS_DIR, TODAY (YYYY-MM-DD, test için)
const fs = require('fs');
const path = require('path');
const C = require('../dogruluk-core.js');

const ARCHIVE_BASE = process.env.ARCHIVE_BASE || 'https://archive-api.open-meteo.com';
const PREV_BASE = process.env.PREV_BASE || 'https://previous-runs-api.open-meteo.com';
const RESULTS_DIR = process.env.RESULTS_DIR || path.join(__dirname, '..', 'results');

// İki konum: Hibrit ile ICON'un aynı çıkmasının konuma bağlı olup olmadığını görmek için.
const KONUMLAR = [
  { id: 'kahramanmaras', ad: 'Kahramanmaraş', lat: '37.59', lon: '36.94' },
  { id: 'istanbul', ad: 'İstanbul', lat: '41.01', lon: '28.98' },
];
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

function sorgu(k, p) {
  return `latitude=${k.lat}&longitude=${k.lon}&start_date=${p.start}&end_date=${p.end}&timezone=GMT&timeformat=unixtime`;
}

// Hibrit ile bir modelin sonuçları birebir aynı mı? (aynı veri = bağımsız değil)
function ayniSonuc(a, b) {
  const ozet = s => JSON.stringify({ sicaklik: s.sicaklik, ruzgar: s.ruzgar, yagis: s.yagis });
  return ozet(a) === ozet(b);
}

async function olcKonum(k, p) {
  const obs = await getir(`${ARCHIVE_BASE}/v1/archive?${sorgu(k, p)}&hourly=temperature_2m,precipitation,wind_speed_10m`, `${k.ad} gerçekleşen (ERA5)`);
  const sonuclar = [];
  for (const m of MODELLER) {
    const alanlar = [];
    for (const u of UFUKLAR) for (const d of DEGISKENLER) alanlar.push(`${d}_previous_day${u}`);
    const h = await getir(`${PREV_BASE}/v1/forecast?${sorgu(k, p)}&hourly=${alanlar.join(',')}&models=${m.kod}`, `${k.ad} · ${m.ad} tahmini`);
    for (const u of UFUKLAR) {
      const st = C.horizonStats(h, obs, u);
      sonuclar.push({
        model: m.ad, ufuk: u,
        sicaklik: st.sicaklik, ruzgar: st.ruzgar, yagis: st.yagis,
        kural: st.kural, olasilik: st.olasilik,
        yeterli: st.sicaklik.n >= MIN_N,
        hibritIleAyni: null,
      });
    }
  }
  // Hibrit ile aynı ufukta her model için eşitlik kontrolü
  for (const s of sonuclar) {
    if (s.model === 'Hibrit (uygulama)') continue;
    const hibrit = sonuclar.find(x => x.model === 'Hibrit (uygulama)' && x.ufuk === s.ufuk);
    s.hibritIleAyni = hibrit ? ayniSonuc(hibrit, s) : null;
  }
  return sonuclar;
}

const CSV_BASLIK = 'olcum_tarihi,konum,pencere_bas,pencere_bit,model,ufuk_gun,sicaklik_yanlilik,sicaklik_mae,sicaklik_rmse,ruzgar_mae,yagis_pod,yagis_far,yagis_csi,kural_pod,kural_far,kural_csi,olasilik_durum,hibrit_ile_ayni,n,yeterli';
const bos = v => (v === null || v === undefined ? '' : v);

// Eski CSV başlığı farklıysa eski dosyayı saklayıp yenisiyle başla (karışmasın)
function csvHazirla(csvYol) {
  if (fs.existsSync(csvYol)) {
    const ilk = fs.readFileSync(csvYol, 'utf8').split('\n')[0];
    if (ilk !== CSV_BASLIK) {
      fs.renameSync(csvYol, csvYol.replace(/\.csv$/, `-eski-${Date.now()}.csv`));
    }
  }
  if (!fs.existsSync(csvYol)) fs.writeFileSync(csvYol, CSV_BASLIK + '\n');
}

async function main() {
  const bugun = process.env.TODAY || gun(new Date());
  const p = pencere(bugun);
  fs.mkdirSync(RESULTS_DIR, { recursive: true });

  const csvYol = path.join(RESULTS_DIR, 'history.csv');
  csvHazirla(csvYol);
  const satirlar = [];

  for (const k of KONUMLAR) {
    const sonuclar = await olcKonum(k, p);
    fs.writeFileSync(
      path.join(RESULTS_DIR, `daily-${bugun}-${k.id}.json`),
      JSON.stringify({ olcumTarihi: bugun, konum: { id: k.id, ad: k.ad, lat: k.lat, lon: k.lon }, pencere: p, sonuclar }, null, 2) + '\n'
    );
    for (const s of sonuclar) {
      satirlar.push([
        bugun, k.ad, p.start, p.end, s.model, s.ufuk,
        bos(s.sicaklik.bias), bos(s.sicaklik.mae), bos(s.sicaklik.rmse),
        bos(s.ruzgar.mae), bos(s.yagis.pod), bos(s.yagis.far), bos(s.yagis.csi),
        bos(s.kural && s.kural.pod), bos(s.kural && s.kural.far), bos(s.kural && s.kural.csi),
        s.olasilik.durum, bos(s.hibritIleAyni === null ? '' : (s.hibritIleAyni ? 'evet' : 'hayir')),
        s.sicaklik.n, s.yeterli ? 'evet' : 'hayir',
      ].join(','));
    }
    console.log(`${k.ad}: ${sonuclar.length} satır`);
  }

  // Aynı gün tekrar çalışırsa o günün satırlarını yenile (çoğaltma yok)
  const mevcut = fs.readFileSync(csvYol, 'utf8').split('\n');
  const yeni = [CSV_BASLIK, ...mevcut.slice(1).filter(l => l && !l.startsWith(bugun + ',')), ...satirlar];
  fs.writeFileSync(csvYol, yeni.join('\n') + '\n');
  console.log(`Tamam: pencere ${p.start}..${p.end}, ${satirlar.length} satır eklendi`);
}

main().catch(e => {
  console.error('HATA:', e.message);
  process.exit(1);
});
