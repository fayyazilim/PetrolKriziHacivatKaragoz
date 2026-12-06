# Hacivat ve Karagöz – ElevenLabs Otomatik Seslendirme Sistemi

`PetrolKriziAnimasyon` projesi için ElevenLabs Text-to-Speech REST API tabanlı, hata toleranslı, kaldığı yerden devam edebilen ve kredi farkındalıklı otomatik seslendirme altyapısı.

## Gereksinimler

- Node.js 20+ (önerilen: 20 LTS veya 24+)
- Geçerli `.env` dosyası (proje kök dizininde):
  - `ELEVENLABS_API_KEY`
  - `HACIVAT_VOICE_ID`
  - `KARAGOZ_VOICE_ID`
  - `ELEVENLABS_MODEL_ID` (varsayılan: `eleven_multilingual_v2`)

> **Güvenlik Notu:** `.env` dosyası `.gitignore` içindedir. API anahtarı hiçbir şekilde frontend dosyalarına, loglara, terminal çıktılarına veya raporlara yazılmaz.

## Kurulum

```bash
npm install
```

## Kullanılabilir Komutlar

1. **Ön Kontrol (API isteği yapmaz):**
   ```bash
   npm run voices:check
   ```
   `data/scenes.json` yapısını, ortam değişkenlerini, dosya yollarını, karakter sayısını ve tahmini kredi ihtiyacını kontrol eder.

2. **Durum Raporu (API isteği yapmaz):**
   ```bash
   npm run voices:status
   ```
   Mevcut, eksik, geçersiz ve güncelliğini yitirmiş MP3 dosyalarını listeler.

3. **Test Modu (İlk Hacivat + İlk Karagöz repliği):**
   ```bash
   npm run voices:test
   ```
   Yalnızca ilk Hacivat ve ilk Karagöz repliğini gerçek konumlarına üretir. Sesleri dinleyip onayladıktan sonra toplu üretime geçin.

4. **Toplu Ses Üretimi:**
   ```bash
   npm run voices:generate
   ```
   Eksik veya geçersiz tüm replikleri sırayla üretir. Mevcut geçerli dosyaları (test modunda üretilenler dahil) tekrar üretmez. Bütçe belirlemek için `--budget <kredi>` parametresi kullanılabilir.

5. **Başarısızları Tekrar Dene:**
   ```bash
   npm run voices:retry
   ```
   Yalnızca eksik, bozuk veya önceki denemede başarısız olmuş replikleri tekrar dener.

6. **Ses Süreleri Manifestini Oluştur (API isteği yapmaz):**
   ```bash
   npm run voices:manifest
   ```
   `assets/voices/` içindeki MP3 dosyalarının gerçek sürelerini (`music-metadata` ile) okuyarak `data/audio-manifest.json` dosyasını günceller.

7. **Mock API ve Birim Testleri:**
   ```bash
   npm test
   ```

## Animasyon Gösterisi Kullanımı

1. **Yerel Geliştirme Sunucusunu Başlatma:**
   ```bash
   npm run dev
   ```
   Tarayıcıdan `http://localhost:5173` adresini açın. (Güvenlik gereği `.env`, `scripts/` ve `tests/` yolları HTTP üzerinden 403 ile engellenmiştir.)

2. **Oynatma Kontrol Paneli ve Klavye Kısayolları:**
   - `Space`: Gösteriyi Başlat / Duraklat / Devam Et
   - `←` / `→`: Önceki / Sonraki Sahneye geç
   - `F`: Tam Ekran aç/kapat
   - `M`: Sesi aç/kapat
   - `R`: Gösteriyi baştan başlat
   - `ESC`: OBS Kayıt Modundan çık

3. **OBS Studio ile Full HD (1920×1080) Kayıt Alma:**
   - Tarayıcı penceresini `1920×1080` çözünürlüğe getirin (veya `F` ile tam ekrana alın).
   - Kontrol panelindeki **⏺ Kayıt Modu** butonuna tıklayın; kontrol paneli ve fare imleci gizlenir, kaydırma çubukları kapanır ve 10 sahnelik gösteri açılıştan kapanışa kesintisiz oynatılır.
   - Kaydı bitirdiğinizde `ESC` tuşu ile kayıt modundan çıkabilirsiniz.

4. **Kapanış Künyesini Düzenleme:**
   - Hazırlayan, ders adı ve öğretim elemanı bilgilerini [credits-config.js](src/config/credits-config.js) dosyasından düzenleyebilirsiniz.

## Yapılandırma

Karakter ses ayarları (`stability`, `similarity_boost`, `style`, `speed`, `use_speaker_boost`) `scripts/voice-config.mjs` dosyasında tanımlıdır. `eleven_multilingual_v2` için tahmini kredi tüketimi **1 karakter ≈ 1 kredi** olarak hesaplanır.

## Herhangi Bir Bilgisayarda Kurulumsuz Çalıştırma (Taşınabilir Paket)

Projeyi Node.js, npm veya `.env` dosyası **olmayan** başka bir bilgisayarda çalıştırmak için:

1. Bu bilgisayarda derleme alın (veya mevcut `dist/` klasörünü kullanın):
   ```bash
   npm run build
   ```
2. Oluşan **`dist`** klasörünü (yaklaşık 47 MB; tüm sesler, görseller ve veriler dahildir) USB, Google Drive veya ZIP ile hedef bilgisayara kopyalayın.
3. Hedef bilgisayarda klasörü açıp:
   - **Windows** için: `Baslat.bat` dosyasına çift tıklayın (Windows'un yerleşik PowerShell sunucusunu başlatır ve tarayıcıyı otomatik açar; ek kurulum gerektirmez).
   - **macOS / Linux** için: Terminalde `bash Baslat.sh` çalıştırın.
