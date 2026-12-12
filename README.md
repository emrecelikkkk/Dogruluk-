# Doğruluk Testi (deneme aşaması)

Open-Meteo'nun geçmiş tahminlerini (previous-runs API) gerçekleşen değerlerle (ERA5 arşivi) karşılaştırır.

## Uygulama ile karşılaştırma
- **Hibrit (uygulama)**: uygulamanın gösterdiği değer (Open-Meteo `best_match`). Ayrıca ECMWF, GFS ve ICON tekil olarak ölçülür.
- **Kural**: uygulamadaki yağış uyarısı mantığı yaklaşık olarak test edilir: saatlik yağış olasılığı ≥ %40 → "yağış var" denir; gerçek yağış ≥ 0,1 mm ise isabet sayılır. Kural POD/FAR/CSI sütunlarında (`kural_*`).
- **Sınır**: Uygulama bugünkü en güncel tahmini gösterir. Bu test ise 1, 2 ve 3 gün önce yapılmış tahminleri ölçer. Yani "1. gün" satırı, uygulamanın gösterdiğine en yakın ölçüdür ama birebir aynı değildir. Ayrıca uygulamanın yağış kuralı 2 saatlik pencere ve topluluk oranını da kullanır; testte bu kısım yoktur.

## Otomatik günlük ölçüm
- `.github/workflows/daily-accuracy.yml` her gün 07:30 Türkiye saatinde çalışır (elle de başlatılabilir: Actions → Günlük doğruluk ölçümü → Run workflow).
- Her çalıştırma son 7 günü ölçer. Pencere, bugünden 7 gün önce biten 7 günlük aralıktır; çünkü arşiv verisi birkaç gün gecikmeli gelir.
- Sonuçlar:
  - `results/daily-YYYY-MM-DD.json`: o günkü tam sonuç
  - `results/history.csv`: tüm günlerin özet tablosu (her gün bir satır/model/ufuk). Aynı gün iki kez çalışırsa satır çoğalmaz.
- `yeterli` sütunu: örnek sayısı 48 saatin altındaysa `hayir`. Bu sonuçlara güvenmeyin.

## Dosyalar
- `scripts/daily.js` — veri çekme, hesaplama, kayıt
- `dogruluk-core.js` — saf hesaplama; betik ve sayfa aynı `horizonStats` fonksiyonunu kullanır
- `dogruluk-core.test.js` — birim testleri (`node dogruluk-core.test.js`)
- `index.html`, `dogruluk-app.js` — tarayıcıda elle hesaplama sayfası

## Durum
- Birim testleri: 14/14
- Günlük betik: sahte API ile test edildi (başarılı çalıştırma, tekrar çalıştırma, bozuk yanıt)
- **Gerçek API yanıtı henüz doğrulanmadı.** İlk çalıştırmanın Actions sekmesindeki kaydına bakın. Hata varsa mesajı paylaşın.

## Yerelde çalıştırma
`node scripts/daily.js` (isteğe bağlı: `LAT`, `LON`, `TODAY=YYYY-MM-DD`)
