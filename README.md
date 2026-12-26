# 🎓 Dilci — Çok Dilli Offline Kelime & Sınav Çalışma Platformu

**Dilci**, sıfır bağımlılıklı (saf HTML/CSS/JS), **%100 ücretsiz GitHub Pages** ve **çevrimdışı PWA** olarak çalışan, çok dilli bir kelime öğrenme ve **İstanbul Üniversitesi AUZEF Yabancı Dil I** sınav hazırlık platformudur.

🌐 **Canlı Demo:** `https://fygen.github.io/dilci/`

---

## Özellikler

- **Hazır AUZEF Yabancı Dil I Paketi (Ünite 1–14):**
  - **468** benzersiz kelime, kalıp, zıt anlamlı ve deyim (örnek cümle + Türkçe çeviri)
  - **70** resmi çoktan seçmeli ünite sınav sorusu (14 × 5 soru) — **Pratik Modu** ve **Süreli Gerçek Sınav Modu** (soru paleti, zamanlayıcı, soru inceleme, sınav geçmişi)
  - **14** ünite **Hızlı Dilbilgisi** özeti ve en zayıf ünite önerisi
  - Ek seçilebilir deste: **100 Temel Kelime**
- **22+ Dil & Evrensel Dinamik Sütunlu Tablo:**
  - `EN, DE, FR, ES, IT, RU, AR (RTL), JA, KO, ZH, PT, NL, SV, EL, PL, TR, UK, HE (RTL), HI, FA (RTL), ID` + özel BCP-47 kodu desteği.
  - Her sütun `👁️ Açık`, `✍️ Doğrula + Gizli` (satır içi çoklu yazma kutusu + canlı `%` skor + altında bulanık cevap), `🙈 Gizli (Blur)` veya `🚫 Yoksay` olarak ayarlanabilir (`⚙️ Sütunlar` paneli).
- **Akıllı İçe Aktarma & Sunucusuz Paylaşım:**
  - Web HTML `<table>`, Excel/Google Sheets/Anki (TSV), CSV, Markdown tablo, `;`, `|`, `:`, `–/—/-`, JSON dizisi, sürükle-bırak dosya.
  - **N-sütunlu etkileşimli sütun eşleştirici** (sütun adını değiştirme, başlık satırı atlama, yinelenenleri atlama, aynı etiketli sütunları birleştirme, satır silme).
  - **URL'den çekme** (`github.com/.../blob/...` → `raw`, Google Sheets `/edit` → CSV).
  - **Tarayıcı Bookmarklet:** Herhangi bir sitedeki seçili tablo/listeyi tek tıkla `#import=...` üzerinden Dilci'ye aktarır.
  - **Tek Linkle Deste Paylaşımı (`#share=...`):** `deflate-raw` sıkıştırmalı sunucusuz paylaşım linkleri.
- **Çalışma Modları & Spaced Repetition:**
  - **Akıllı Tablo**, **3D Flashcard** (mobil swipe: sağa ✅, sola ❌, yukarı 🤔), **Kelime Quizi** (Çoktan Seçmeli, Yazarak Test, 🧩 Boşluk Doldurma / Cloze, 🎧 Dinle & Yaz / Dictation).
  - **Leitner 5 Kutu Aralıklı Tekrar**, günlük hedef, seri (streak), **⭐ Favoriler**, **kelime düzenleme/silme** ve **💡 kişisel not (mnemonik)**.
- **Hibrit Çok Dilli Seslendirme (Offline Önbellekli):**
  - İngilizce: Free Dictionary API → Wikimedia Commons → yerel Web Speech API.
  - Diğer diller: Wikimedia Commons CORS telaffuz sesleri → yerel Web Speech API.
  - **Toplu Offline İndirme:** `🔊 Ses Ayarı → Kapsam Seslerini Offline İndir`.
- **Çift Dilli Arayüz (`TR / EN`), Karanlık Mod, Mobil Alt Navigasyon Barı & IndexedDB Tam JSON Yedekleme.**

---

## Klavye Kısayolları

| Kısayol | İşlev |
| --- | --- |
| `?` | Klavye kısayolları rehberini aç |
| `Esc` | Açık modal veya pencereyi kapat |
| `Space` / `↑` `↓` | Flashcard çevir |
| `←` / `→` | Önceki / Sonraki kart |
| `1`/`Z`, `2`, `3`/`K` | Flashcard: Bilmedim / Zor / Biliyorum |
| `1–4` / `A–D` | Quiz şıkkını seç |
| `R` | Dictation sesini tekrar dinle |
| `Enter` | Tabloda sonraki satıra / Quiz'de sonraki soruya geç |

---

## GitHub Pages'ta Ücretsiz Yayınlama

1. Bu depoyu GitHub'a gönderin (`git push origin master`).
2. GitHub reposunda **Settings → Pages** bölümüne gidin.
3. **Source:** `Deploy from a branch` → **Branch:** `master` / `/ (root)` seçip **Save** deyin.
4. `.nojekyll` ve göreceli `./` yollar sayesinde uygulama doğrudan `https://<kullanici-adi>.github.io/<repo-adi>/` adresinde **kurulabilir offline PWA** olarak yayınlanır.

---

## Yerel Çalıştırma

```bash
python3 -m http.server 8765 --directory .
# Tarayıcıda açın: http://localhost:8765/
```
