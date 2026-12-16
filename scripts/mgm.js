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

function addDays(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function run() {
  const resultsDir = path.join(__dirname, '..', 'results');
  const mgmDir = path.join(resultsDir, 'mgm');
  if (!fs.existsSync(mgmDir)) fs.mkdirSync(mgmDir, { recursive: true });

  // Türkiye saati (UTC+3) bazlı gün anahtarı
  const simdiTr = new Date(Date.now() + 3 * 60 * 60 * 1000);
  const bugun = simdiTr.toISOString().slice(0, 10);
  const dosyaYolu = path.join(mgmDir, `mgm-${bugun}.json`);

  // Bugüne ait dosya zaten varsa üzerine yazma, mevcut ölçümleri koru
  let kayit = fs.existsSync(dosyaYolu)
    ? JSON.parse(fs.readFileSync(dosyaYolu, 'utf8'))
    : { tarih: bugun, konumlar: {} };

  kayit.sonGuncelleme = new Date().toISOString();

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

      if (!kayit.konumlar[hedef.etiket]) {
        kayit.konumlar[hedef.etiket] = {
          istasyon: `${merkez.il} - ${merkez.ilce} (${merkez.merkezId})`,
          olcumler: [],
          tahminler: {},
          saatlikTahminArsivi: []
        };
      }

      const konumObj = kayit.konumlar[hedef.etiket];

      // 1. Yeni anlık gözlemi (aynı veriZamani değilse) listeye ekle
      if (anlik.veriZamani && !konumObj.olcumler.some(o => o.zaman === anlik.veriZamani)) {
        konumObj.olcumler.push({
          zaman: anlik.veriZamani,
          sicaklik: anlik.sicaklik > -900 ? anlik.sicaklik : null,
          ruzgar: anlik.ruzgarHiz > -900 ? anlik.ruzgarHiz : null,
          nem: anlik.nem > -900 ? anlik.nem : null,
          basinc: anlik.denizeIndirgenmisBasinc > -900 ? anlik.denizeIndirgenmisBasinc : null
        });
      }

      // 2. Gün içindeki tüm ölçümlerden gerçek özet istatistik çıkar
      const gecerliSicakliklar = konumObj.olcumler.map(o => o.sicaklik).filter(v => v !== null);
      const gecerliRuzgarlar = konumObj.olcumler.map(o => o.ruzgar).filter(v => v !== null);

      konumObj.gerceklesenOzet = {
        ornekSayisi: gecerliSicakliklar.length,
        sicaklik_ort: gecerliSicakliklar.length > 0
          ? Number((gecerliSicakliklar.reduce((a, b) => a + b, 0) / gecerliSicakliklar.length).toFixed(2))
          : null,
        sicaklik_min: gecerliSicakliklar.length > 0 ? Math.min(...gecerliSicakliklar) : null,
        sicaklik_max: gecerliSicakliklar.length > 0 ? Math.max(...gecerliSicakliklar) : null,
        ruzgar_ort: gecerliRuzgarlar.length > 0
          ? Number((gecerliRuzgarlar.reduce((a, b) => a + b, 0) / gecerliRuzgarlar.length).toFixed(2))
          : null
      };

      // 3. 1, 2 ve 3 günlük tahminleri kaydet
      [1, 2, 3].forEach(gun => {
        const minT = gunlukVeri[`enDusukGun${gun}`];
        const maxT = gunlukVeri[`enYuksekGun${gun}`];
        const ruzgar = gunlukVeri[`ruzgarHizGun${gun}`];
        konumObj.tahminler[gun] = {
          hedef_tarih: addDays(bugun, gun),
          sicaklik_ort: (minT !== undefined && maxT !== undefined) ? Number(((minT + maxT) / 2).toFixed(2)) : null,
          sicaklik_min: minT ?? null,
          sicaklik_max: maxT ?? null,
          ruzgar_hiz: ruzgar ?? null
        };
      });

      // 4. Saatlik tahmin snapshot'ını ekle
      konumObj.saatlikTahminArsivi.push({
        kayitZamani: new Date().toISOString(),
        tahminler: saatlikListe
      });

      console.log(`Başarılı: ${hedef.etiket} (Bugünkü toplam gözlem: ${konumObj.olcumler.length})`);
    } catch (err) {
      console.error(`Hata (${hedef.etiket}):`, err.message);
    }
  }

  fs.writeFileSync(dosyaYolu, JSON.stringify(kayit, null, 2));
  fs.writeFileSync(path.join(resultsDir, 'mgm-latest.json'), JSON.stringify(kayit, null, 2));

  hesaplaVeYazCsv(mgmDir, resultsDir, bugun);
}

function hesaplaVeYazCsv(mgmDir, resultsDir, bugun) {
  const dosyalar = fs.readdirSync(mgmDir).filter(f => f.startsWith('mgm-') && f.endsWith('.json')).sort();
  const arsiv = {};
  for (const f of dosyalar) {
    const icerik = JSON.parse(fs.readFileSync(path.join(mgmDir, f), 'utf8'));
    arsiv[icerik.tarih] = icerik;
  }

  const satirlar = [
    'olcum_tarihi,konum,pencere_bas,pencere_bit,model,ufuk_gun,ornek_saat,sicaklik_yanlilik,sicaklik_mae,sicaklik_rmse,ruzgar_mae'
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
      let toplamOrnek = 0;

      for (let i = 1; i <= 7; i++) {
        const hedefGun = addDays(bugun, -i);
        const tahminYapilanGun = addDays(hedefGun, -ufuk);

        const gercekOzet = arsiv[hedefGun]?.konumlar?.[konum]?.gerceklesenOzet;
        const tahminKayit = arsiv[tahminYapilanGun]?.konumlar?.[konum]?.tahminler?.[ufuk];

        // En az 3 farklı saatte gözlem alınmış günleri güvenilir kabul et
        if (gercekOzet && gercekOzet.ornekSayisi >= 3 && tahminKayit && gercekOzet.sicaklik_ort !== null && tahminKayit.sicaklik_ort !== null) {
          const fark = tahminKayit.sicaklik_ort - gercekOzet.sicaklik_ort;
          hatalar.push(fark);
          mutlakHatalar.push(Math.abs(fark));
          kareHatalar.push(fark * fark);
          toplamOrnek += gercekOzet.ornekSayisi;

          if (gercekOzet.ruzgar_ort !== null && tahminKayit.ruzgar_hiz !== null) {
            ruzgarHatalar.push(Math.abs(tahminKayit.ruzgar_hiz - gercekOzet.ruzgar_ort));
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

        satirlar.push(`${bugun},${konum},${pencereBas},${pencereBit},MGM,${ufuk},${toplamOrnek},${yanlilik},${mae},${rmse},${rMae}`);
      } else {
        satirlar.push(`${bugun},${konum},${pencereBas},${pencereBit},MGM,${ufuk},0,,,,`);
      }
    }
  }

  fs.writeFileSync(path.join(resultsDir, 'mgm-history.csv'), satirlar.join('\n') + '\n');
}

run();
