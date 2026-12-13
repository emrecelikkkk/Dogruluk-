// Ogimet SYNOP ham veri arşivi: tek bir istasyonun bir günlük gözlemlerini ham metin olarak kaydeder.
// Ayrıştırma yapmaz (biçim doğrulanmadan değer çıkarılmaz).
// Ortam değişkenleri:
//   OGIMET_BLOCK  (zorunlu) WMO istasyon numarası, ör. 17XXX (Ogimet istasyon listesinden)
//   OGIMET_BASE   (isteğe bağlı) varsayılan https://www.ogimet.com
//   TARGET_DATE   (isteğe bağlı) YYYY-MM-DD; varsayılan: dün (UTC)
//   RESULTS_DIR   (isteğe bağlı) varsayılan results/ogimet
const fs = require('fs');
const path = require('path');

const BLOCK = process.env.OGIMET_BLOCK;
const BASE = process.env.OGIMET_BASE || 'https://www.ogimet.com';
const RESULTS_DIR = process.env.RESULTS_DIR || path.join(__dirname, '..', 'results', 'ogimet');

function dunUTC() {
  const d = new Date(Date.now() - 86400000);
  return d.toISOString().slice(0, 10);
}

function url(block, tarih) {
  const ymd = tarih.replace(/-/g, '');
  return `${BASE}/cgi-bin/getsynop?block=${block}&begin=${ymd}0000&end=${ymd}2359`;
}

async function getirMetin(u) {
  const res = await fetch(u, { headers: { 'User-Agent': 'dogruluk-test/1.0 (personal research, one request per day)' } });
  if (!res.ok) throw new Error(`Ogimet HTTP ${res.status}`);
  return res.text();
}

// Yanıt bir hata sayfası ya da HTML ise kaydetme (sessiz bozuk veri olmasın)
function gecerliMi(metin) {
  const t = metin.trim();
  if (!t) return { ok: false, neden: 'boş yanıt' };
  if (/<html|<!doctype/i.test(t)) return { ok: false, neden: 'HTML döndü (biçim/adres yanlış olabilir)' };
  if (/error|hata/i.test(t) && t.length < 300) return { ok: false, neden: 'kısa hata metni' };
  return { ok: true };
}

async function main() {
  if (!BLOCK) throw new Error('OGIMET_BLOCK tanımlı değil (WMO istasyon numarası gerekli)');
  const tarih = process.env.TARGET_DATE || dunUTC();
  const u = url(BLOCK, tarih);
  const metin = await getirMetin(u);
  const kontrol = gecerliMi(metin);
  if (!kontrol.ok) throw new Error(`Yanıt kaydedilmedi: ${kontrol.neden}`);

  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const dosya = path.join(RESULTS_DIR, `synop-${BLOCK}-${tarih}.txt`);
  fs.writeFileSync(dosya, metin.endsWith('\n') ? metin : metin + '\n');
  console.log(`Tamam: ${tarih} ${BLOCK} -> ${path.basename(dosya)} (${metin.length} karakter)`);
}

if (require.main === module) {
  main().catch(e => { console.error('HATA:', e.message); process.exit(1); });
}
module.exports = { url, gecerliMi, dunUTC };
