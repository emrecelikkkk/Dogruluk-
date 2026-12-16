
const fs = require('fs');
const path = require('path');

const HEDEFLER = [
  { il: 'Kahramanmaras', ilce: 'Merkez', etiket: 'Kahramanmaras' },
  { il: 'Istanbul', ilce: 'Sariyer', etiket: 'Istanbul' }
];

const HEADERS = {
  'Origin': 'https://www.mgm.gov.tr',
  'Referer': 'https://www.mgm.gov.tr/',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  'Accept': 'application/json'
};

async function fetchJson(url) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Tarih yardımcısı (YYYY-MM-DD)
function addDays(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function run() {
  const resultsDir = path.join(__dirname, '..', 'results');
  const mgmDir = path.join(resultsDir, 'mgm');
  if (!fs.existsSync(mgmDir)) fs.mkdirSync(mgmDir, { recursive: true });

  const bugun = new Date().toISOString().slice(0, 10);
  const kayit = { tarih: bugun, guncelleme: new Date().toISOString(), konumlar: {} };

  for (const hedef of HEDEFLER) {
    try {
      const merkezler = await fetchJson(`https://servis.mgm.gov.tr/web/merkezler?il=${encodeURIComponent(hedef.il)}`);
      const normalize = (s) => s.toLocaleLowerCase('tr-TR').trim();
      const merkez = merkezler.find(m => normalize(m.ilce) === normalize(hedef.ilce)) || merkezler[0];

      const [sonDurum, saatlik, gunluk] = await Promise.all([
        fetchJson(`https://servis.mgm.gov.tr/web/sondurumlar?merkezid=${merkez.merkezId}`),
        fetchJson(`https://servis.mgm.gov.tr/web/tahminler/saatlik?istno=${merkez.saatlikTahminIstNo}`),
        fetchJson(`https://servis.mgm.gov.tr/web/tahminler/gunluk?istno=${merkez.gunlukTahminIstNo}`)
      ]);

      const anlik = sonDurum[0] || {};
      const gunlukVeri = gunluk[0] || {};
      const saatlikListe = saatlik[0]?.tahmin || [];

      // Günlük ortalama/min/maks tahminleri (1, 2 ve 3. gün)
      const tahminler = {};
      [1, 2, 3].forEach(gun => {
        const minT = gunlukVeri[`enDusukGun${gun}`];
        const maxT = gunlukVeri[`enYuksekGun${gun}`];
        const ruzgar = gunlukVeri[`ruzgarHizGun${gun}`];
        const hedefTarih = addDays(bugun, gun);
        tahminler[gun] = {
          hedef_tarih: hedefTarih,
          sicaklik_ort: (minT !== undefined && maxT !== undefined) ? Number(((minT + maxT) / 2).toFixed(2)) : null,
          sicaklik_min: minT ?? null,
          sicaklik_max: maxT ?? null,
          ruzgar_hiz: ruzgar ?? null
        };
      });

      kayit.konumlar[hedef.etiket] = {
        istasyon: `${merkez.il} - ${merkez.ilce} (${merkez.merkezId})`,
        gerceklesen: {
          sicaklik: anlik.sicaklik > -900 ? anlik.sicaklik : null,
          ruzgar: anlik.ruzgarHiz > -900 ? anlik.ruzgarHiz : null,
          nem: anlik.nem > -900 ? anlik.nem : null,
          basinc: anlik.denizeIndirgenmisBasinc > -900 ? anlik.denizeIndirgenmisBasinc : null
        },
        tahminler,
        saatlik: saatlikListe
      };

      console.log(`MGM veri çekildi: ${hedef.etiket}`);
    } catch (err) {
      console.error(`Hata (${hedef.etiket}):`, err.message);
    }
  }

  // 1. Günlük arşive ve latest dosyasına kaydet
  fs.writeFileSync(path.join(mgmDir, `mgm-${bugun}.json`), JSON.stringify(kayit, null, 2));
  fs.writeFileSync(path.join(resultsDir, 'mgm-latest.json'), JSON.stringify(kayit, null, 2));

  // 2. Doğruluk Tablosu (mgm-history.csv) Hesapla
  hesaplaVeYazCsv(mgmDir, resultsDir, bugun);
}

function hesaplaVeYazCsv(mgmDir, resultsDir, bugun) {
  const dosyalar = fs.readdirSync(mgmDir).filter(f => f.startsWith('mgm-') && f.endsWith('.json')).sort();
  const arsiv = {};
  for (const f of dosyalar) {
    const icerik = JSON.parse(fs.readFileSync(path.join(mgmDir, f), 'utf8'));
    arsiv[icerik.tarih] = icerik;
  }

  // Son 7 günlük pencere için gerçekleşen gözlemlerle geçmiş tahminleri eşleştir
  const satirlar = [
    'olcum_tarihi,konum,pencere_bas,pencere_bit,model,ufuk_gun,sicaklik_yanlilik,sicaklik_mae,sicaklik_rmse,ruzgar_mae'
  ];

  const pencereBit = addDays(bugun, -1);
  const pencereBas = addDays(bugun, -7);

  for (const hedef of HEDEFLER) {
    const konum = hedef.etiket;

    for (const ufuk of [1, 2, 3]) {
      let hatalar = [];
      let mutlakHatalar = [];
      let kareHatalar = [];
      let ruzgarHatalar = [];

      // Son 7 gün içindeki her bir günü kontrol et
      for (let i = 1; i <= 7; i++) {
        const hedefGun = addDays(bugun, -i);
        const tahminYapilanGun = addDays(hedefGun, -ufuk);

        const gercekKayit = arsiv[hedefGun]?.konumlar?.[konum]?.gerceklesen;
        const tahminKayit = arsiv[tahminYapilanGun]?.konumlar?.[konum]?.tahminler?.[ufuk];

        if (gercekKayit && tahminKayit && gercekKayit.sicaklik !== null && tahminKayit.sicaklik_ort !== null) {
          const fark = tahminKayit.sicaklik_ort - gercekKayit.sicaklik;
          hatalar.push(fark);
          mutlakHatalar.push(Math.abs(fark));
          kareHatalar.push(fark * fark);

          if (gercekKayit.ruzgar !== null && tahminKayit.ruzgar_hiz !== null) {
            ruzgarHatalar.push(Math.abs(tahminKayit.ruzgar_hiz - gercekKayit.ruzgar));
          }
        }
      }

      if (hatalar.length > 0) {
        const n = hatalar.length;
        const yanlilik = (hatalar.reduce((a, b) => a + b, 0) / n).toFixed(2);
        const mae = (mutlakHatalar.reduce((a, b) => a + b, 0) / n).toFixed(2);
        const rmse = Math.sqrt(kareHatalar.reduce((a, b) => a + b, 0) / n).toFixed(2);
        const rMae = ruzgarHatalar.length > 0
          ? (ruzgarHatalar.reduce((a, b) => a + b, 0) / ruzgarHatalar.length).toFixed(2)
          : '';

        satirlar.push(`${bugun},${konum},${pencereBas},${pencereBit},MGM,${ufuk},${yanlilik},${mae},${rmse},${rMae}`);
      } else {
        // Henüz geçmiş gün arşivi birikmediyse bilgi satırı olarak boş metrik basar
        satirlar.push(`${bugun},${konum},${pencereBas},${pencereBit},MGM,${ufuk},,,,`);
      }
    }
  }

  fs.writeFileSync(path.join(resultsDir, 'mgm-history.csv'), satirlar.join('\n') + '\n');
  console.log('results/mgm-history.csv güncellendi.');
}

run();
