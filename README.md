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
  - `results/daily-YYYY-MM-DD-<konum>.json`: o günkü tam sonuç (konum başına bir dosya)
  - `results/history.csv`: tüm günlerin özet tablosu (konum × model × ufuk). Aynı gün iki kez çalışırsa o günün satırları yenilenir, çoğalmaz. Başlık değişirse eski dosya `history-eski-*.csv` olarak saklanır.
- `olasilik_durum`: `ok` (değerler 0–100), `hepsi_sifir` (kural hesaplanmadı), `belirsiz_olcek` (kural hesaplanmadı). `hibrit_ile_ayni`: model, Hibrit ile birebir aynı sonuç veriyorsa `evet`.
- Konumlar: Kahramanmaraş ve İstanbul (Hibrit ile ICON'un konuma göre ayrışıp ayrışmadığını görmek için).
- `yeterli` sütunu: örnek sayısı 48 saatin altındaysa `hayir`. Bu sonuçlara güvenmeyin.

## Türkiye geneli (haftalık, kendiliğinden)
- `.github/workflows/turkiye.yml` her pazartesi sabahı çalışır; elle iş gerektirmez.
- Yaklaşık 50 havalimanının son 45 günlük ölçümünü (Iowa State METAR arşivi) ECMWF, ICON ve GFS'nin bir gün önceki tahminleriyle karşılaştırır.
- En doğru karma payını `results/turkiye.json` dosyasına yazar; Gökyüzü uygulaması payları buradan okur. Yeni pay, istasyonların iki yarısında da (seçilirken görülmeyenlerde) eskisinden iyi değilse benimsenmez.
- Geçmiş: `results/turkiye-gecmis.csv`. Testler: `node turkiye.test.js`

## Dosyalar
- `scripts/daily.js` — veri çekme, hesaplama, kayıt
- `dogruluk-core.js` — saf hesaplama; betik ve sayfa aynı `horizonStats` fonksiyonunu kullanır
- `dogruluk-core.test.js` — birim testleri (`node dogruluk-core.test.js`)
- `index.html`, `dogruluk-app.js` — tarayıcıda elle hesaplama sayfası

## Durum
- Birim testleri: 18/18
- Günlük betik: sahte API ile test edildi (başarılı çalıştırma, tekrar çalıştırma, bozuk yanıt)
- **Gerçek API yanıtı henüz doğrulanmadı.** İlk çalıştırmanın Actions sekmesindeki kaydına bakın. Hata varsa mesajı paylaşın.

## Yerelde çalıştırma
`node scripts/daily.js` (isteğe bağlı: `LAT`, `LON`, `TODAY=YYYY-MM-DD`)
