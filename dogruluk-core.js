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

if (typeof module !== "undefined") {
  module.exports = { alignByTime, continuousMetrics, precipContingency, horizonOfKey, findKey };
}
