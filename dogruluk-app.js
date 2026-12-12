// Doğruluk testi — veri akışı ve tablo. Ana uygulamadan bağımsız.
const MODELLER = [
  { ad: "ECMWF", kod: "ecmwf_ifs025" },
  { ad: "GFS", kod: "gfs_seamless" },
  { ad: "ICON", kod: "icon_seamless" },
];
const DEGISKENLER = ["temperature_2m", "precipitation", "wind_speed_10m"];
const UFUKLAR = [1, 2, 3];

function tarihKutusu() {
  const bugun = new Date();
  const gun = d => d.toISOString().slice(0, 10);
  const bas = new Date(bugun.getTime() - 14 * 86400000);
  const bit = new Date(bugun.getTime() - 7 * 86400000);
  document.getElementById("start").value = gun(bas);
  document.getElementById("end").value = gun(bit);
}

function durum(metin, hata = false) {
  const el = document.getElementById("status");
  el.textContent = metin;
  el.classList.toggle("err", hata);
}

async function getir(url, etiket) {
  let res;
  try { res = await fetch(url); }
  catch (e) { throw new Error(`${etiket}: bağlantı hatası (${e.message})`); }
  if (!res.ok) throw new Error(`${etiket}: sunucu hatası ${res.status}`);
  const data = await res.json();
  if (!data.hourly || !Array.isArray(data.hourly.time)) throw new Error(`${etiket}: yanıt biçimi beklenenden farklı (hourly.time yok)`);
  return data.hourly;
}

function adresler(p) {
  const ortak = `latitude=${p.lat}&longitude=${p.lon}&start_date=${p.start}&end_date=${p.end}&timezone=GMT&timeformat=unixtime`;
  const gozlem = `https://archive-api.open-meteo.com/v1/archive?${ortak}&hourly=${DEGISKENLER.join(",")}`;
  const tahminler = MODELLER.map(m => {
    const alanlar = [];
    for (const u of UFUKLAR) for (const d of DEGISKENLER) alanlar.push(`${d}_previous_day${u}`);
    return { ...m, url: `https://previous-runs-api.open-meteo.com/v1/forecast?${ortak}&hourly=${alanlar.join(",")}&models=${m.kod}` };
  });
  return { gozlem, tahminler };
}

function tabloyu_ciz(sonuc) {
  const satirlar = [];
  for (const m of sonuc) {
    for (const u of UFUKLAR) {
      const s = m.ufuklar[u];
      if (!s) continue;
      const sicak = s.sicaklik, ruzgar = s.ruzgar, yag = s.yagis;
      satirlar.push(`<tr>
        <td>${m.ad} · ${u}. gün</td>
        <td>${sicak.bias ?? "—"}</td><td>${sicak.mae ?? "—"}</td><td>${sicak.rmse ?? "—"}</td>
        <td>${ruzgar.mae ?? "—"}</td>
        <td>${yag.pod ?? "—"}</td><td>${yag.far ?? "—"}</td><td>${yag.csi ?? "—"}</td><td>${yag.n}</td>
      </tr>`);
    }
  }
  document.getElementById("out").innerHTML = `
    <h2>Sıcaklık (°C) ve rüzgâr (km/s)</h2>
    <table><thead><tr><th>Model · ufuk</th><th>Yanlılık</th><th>MAE</th><th>RMSE</th><th>Rüzgâr MAE</th><th>POD</th><th>FAR</th><th>CSI</th><th>n</th></tr></thead>
    <tbody>${satirlar.join("")}</tbody></table>
    <p style="font-size:.72rem;color:#94a3b8">Yanlılık: pozitif = tahmin fazla sıcak. MAE/RMSE düşük iyidir. POD: yağışı yakalama (1 iyi). FAR: yanlış alarm (0 iyi). CSI: genel başarı (1 iyi). Yağış eşiği 0,1 mm. Tek konum ve birkaç gün ile sonuçlar kesin değildir.</p>`;
}

async function calistir(e) {
  e.preventDefault();
  const btn = document.getElementById("go");
  const p = {
    lat: document.getElementById("lat").value.trim(),
    lon: document.getElementById("lon").value.trim(),
    start: document.getElementById("start").value,
    end: document.getElementById("end").value,
  };
  if (!p.start || !p.end || p.start > p.end) { durum("Tarih aralığını kontrol edin.", true); return; }
  btn.disabled = true;
  durum("Veriler alınıyor...");
  try {
    const { gozlem, tahminler } = adresler(p);
    const obs = await getir(gozlem, "Gerçekleşen (ERA5)");
    const sonuc = [];
    for (const m of tahminler) {
      durum(`${m.ad} tahminleri alınıyor...`);
      const h = await getir(m.url, `${m.ad} tahmini`);
      const ufuklar = {};
      for (const u of UFUKLAR) {
        const tKey = C_findKey(h, `temperature_2m_previous_day${u}`);
        const pKey = C_findKey(h, `precipitation_previous_day${u}`);
        const wKey = C_findKey(h, `wind_speed_10m_previous_day${u}`);
        if (!tKey || !pKey || !wKey) throw new Error(`${m.ad}: ${u}. gün alanları bulunamadı`);
        const sic = alignByTime(h.time, h[tKey], obs.time, obs.temperature_2m);
        const yag = alignByTime(h.time, h[pKey], obs.time, obs.precipitation);
        const rzg = alignByTime(h.time, h[wKey], obs.time, obs.wind_speed_10m);
        ufuklar[u] = {
          sicaklik: continuousMetrics(sic),
          ruzgar: continuousMetrics(rzg),
          yagis: precipContingency(yag, 0.1),
        };
      }
      sonuc.push({ ad: m.ad, ufuklar });
    }
    tabloyu_ciz(sonuc);
    durum("Tamamlandı.");
  } catch (err) {
    durum(err.message, true);
  } finally {
    btn.disabled = false;
  }
}

const C_findKey = (h, base) => findKey(h, base);

document.getElementById("f").addEventListener("submit", calistir);
tarihKutusu();
