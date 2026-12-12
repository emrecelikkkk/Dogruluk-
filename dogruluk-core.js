// Doğruluk ölçümü — saf hesaplama (DOM yok). Test aşaması; ana uygulamadan bağımsız.

// Tahmin ve gözlem serilerini zaman damgasına göre eşler. Her iki değer de sonlu olmalı.
function alignByTime(fTimes, fVals, oTimes, oVals) {
  const obsAt = new Map();
  (oTimes || []).forEach((t, i) => { const v = Number(oVals?.[i]); if (Number.isFinite(v)) obsAt.set(t, v); });
  const pairs = [];
  (fTimes || []).forEach((t, i) => {
    const f = Number(fVals?.[i]);
    if (!Number.isFinite(f) || !obsAt.has(t)) return;
    pairs.push({ t, f, o: obsAt.get(t) });
  });
  return pairs;
}

// Sürekli değişkenler (sıcaklık, rüzgâr): yanlılık, MAE, RMSE
function continuousMetrics(pairs) {
  const n = pairs.length;
  if (!n) return { n: 0, bias: null, mae: null, rmse: null };
  let sum = 0, abs = 0, sq = 0;
  for (const p of pairs) { const d = p.f - p.o; sum += d; abs += Math.abs(d); sq += d * d; }
  const r = x => +x.toFixed(2);
  return { n, bias: r(sum / n), mae: r(abs / n), rmse: r(Math.sqrt(sq / n)) };
}

// Yağış olasılık ölçütleri (eşik: mm). POD: yakalama oranı, FAR: yanlış alarm oranı, CSI: kritik başarı indeksi.
function precipContingency(pairs, thr = 0.1) {
  let hits = 0, misses = 0, fa = 0, cn = 0;
  for (const p of pairs) {
    const fy = p.f >= thr, oy = p.o >= thr;
    if (fy && oy) hits++; else if (!fy && oy) misses++; else if (fy && !oy) fa++; else cn++;
  }
  const n = hits + misses + fa + cn;
  const div = (a, b) => (b > 0 ? +(a / b).toFixed(2) : null);
  return {
    n, hits, misses, falseAlarms: fa, correctNegatives: cn,
    pod: div(hits, hits + misses),
    far: div(fa, hits + fa),
    csi: div(hits, hits + misses + fa),
  };
}

// Tahmin ufku (kaç gün önce yapılmış tahmin): previous_day1 → 1, previous_day2 → 2 ...
function horizonOfKey(key) {
  const m = /_previous_day(\d+)/.exec(key);
  return m ? Number(m[1]) : null;
}

// API yanıtında bir değişken anahtarını bul: tam ad ya da "ad_model" biçimi
function findKey(hourly, base) {
  if (!hourly) return null;
  if (base in hourly) return base;
  return Object.keys(hourly).find(k => k.startsWith(base + "_")) || null;
}

// Uygulamadaki yağış uyarısı eşiği (olasılık %). Uygulama kodundaki yağış kuralıyla aynı olmalı.
const UYGULAMA_ESIK = 40;

// Bir model ve bir tahmin ufku için tüm ölçümleri tek seferde hesaplar (betik ve sayfa aynı fonksiyonu kullanır).
function horizonStats(h, obs, u) {
  const kT = findKey(h, `temperature_2m_previous_day${u}`);
  const kP = findKey(h, `precipitation_previous_day${u}`);
  const kW = findKey(h, `wind_speed_10m_previous_day${u}`);
  const kO = findKey(h, `precipitation_probability_previous_day${u}`);
  if (!kT || !kP || !kW) throw new Error(`${u}. gün alanları bulunamadı`);
  const sic = alignByTime(h.time, h[kT], obs.time, obs.temperature_2m);
  const yag = alignByTime(h.time, h[kP], obs.time, obs.precipitation);
  const rzg = alignByTime(h.time, h[kW], obs.time, obs.wind_speed_10m);
  const rzgM = continuousMetrics(rzg);
  let kural = null;
  if (kO) {
    // Uygulama kuralı: olasılık >= eşik → "yağış var" dersin. Gerçek: yağış >= 0,1 mm.
    const olas = alignByTime(h.time, h[kO], obs.time, obs.precipitation);
    const ikili = olas.map(p => ({ f: p.f >= UYGULAMA_ESIK ? 1 : 0, o: p.o >= 0.1 ? 1 : 0 }));
    kural = precipContingency(ikili, 0.5);
  }
  return {
    ufuk: u,
    sicaklik: continuousMetrics(sic),
    ruzgar: { mae: rzgM.mae, n: rzgM.n },
    yagis: precipContingency(yag, 0.1),
    kural,
  };
}

if (typeof module !== "undefined") {
  module.exports = { alignByTime, continuousMetrics, precipContingency, horizonOfKey, findKey, horizonStats, UYGULAMA_ESIK };
}
