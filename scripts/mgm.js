const fs = require('fs');
const path = require('path');

// Çekmek istediğin il ve ilçeler
const HEDEFLER = [
  { il: 'Kahramanmaras', ilce: 'Onikisubat', etiket: 'kahramanmaras' },
  { il: 'Istanbul', ilce: 'Sariyer', etiket: 'istanbul' }
];

const HEADERS = {
  'Origin': 'https://www.mgm.gov.tr',
  'Referer': 'https://www.mgm.gov.tr/',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  'Accept': 'application/json'
};

async function fetchJson(url) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`HTTP ${res.status} - ${url}`);
  return res.json();
}

async function run() {
  const resultsDir = path.join(__dirname, '..', 'results');
  if (!fs.existsSync(resultsDir)) fs.mkdirSync(resultsDir, { recursive: true });

  const cikti = {
    guncellemeZamani: new Date().toISOString(),
    konumlar: {}
  };

  for (const hedef of HEDEFLER) {
    try {
      // 1. Merkez ve İstasyon ID'lerini bul
      const merkezler = await fetchJson(`https://servis.mgm.gov.tr/web/merkezler?il=${encodeURIComponent(hedef.il)}`);
      const normalize = (s) => s.toLocaleLowerCase('tr-TR').trim();
      const merkez = merkezler.find(m => normalize(m.ilce) === normalize(hedef.ilce)) || merkezler[0];

      if (!merkez) throw new Error(`Merkez bulunamadı: ${hedef.il}`);

      // 2. Son durum, saatlik ve günlük tahminleri paralel çek
      const [sonDurum, saatlik, gunluk] = await Promise.all([
        fetchJson(`https://servis.mgm.gov.tr/web/sondurumlar?merkezid=${merkez.merkezId}`),
        fetchJson(`https://servis.mgm.gov.tr/web/tahminler/saatlik?istno=${merkez.saatlikTahminIstNo}`),
        fetchJson(`https://servis.mgm.gov.tr/web/tahminler/gunluk?istno=${merkez.gunlukTahminIstNo}`)
      ]);

      cikti.konumlar[hedef.etiket] = {
        istasyon: {
          il: merkez.il,
          ilce: merkez.ilce,
          rakim: merkez.yukseklik,
          merkezId: merkez.merkezId
        },
        anlik: sonDurum[0] || null,
        saatlik: saatlik[0]?.tahmin || [],
        gunluk: gunluk[0] || null
      };

      console.log(`Başarılı: ${hedef.il} - ${hedef.ilce}`);
    } catch (err) {
      console.error(`Hata (${hedef.etiket}):`, err.message);
    }
  }

  // Sonucu kaydet
  const bugun = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(path.join(resultsDir, 'mgm-latest.json'), JSON.stringify(cikti, null, 2));
  fs.writeFileSync(path.join(resultsDir, `mgm-${bugun}.json`), JSON.stringify(cikti, null, 2));
}

run();
