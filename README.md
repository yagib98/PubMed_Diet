# 🩺 Dyt. Aydan Bilgin — Günlük Kanıta Dayalı Beslenme Literatür Takip Sistemi

PubMed, ScienceDirect (Elsevier) ve Europe PMC gibi resmi, hakemli bilimsel kaynakları **her gün otomatik tarayan**, yalnızca **yüksek kanıt düzeyli insan çalışmalarını** (Meta-Analiz, Sistematik Derleme, Cochrane, Randomize Kontrollü Çalışma ve Klinik Kılavuzlar) seçip **Google Gemini API** ile Türkçe klinik özetlerini çıkaran ve **WhatsApp** üzerinden gönderen otomasyon sistemi.

---

## 🎯 Takip Edilen Uzmanlık Alanları

- **Genel Klinik Beslenme & Diyet** (Tıbbi Beslenme Tedavisi, Akdeniz/DASH diyetleri, ultra işlenmiş gıdalar, kılavuzlar)
- **Kilo Yönetimi & Metabolik Sağlık** (Obezite, Tip 2 Diyabet, İnsülin Direnci, Aralıklı Oruç, GLP-1 & beslenme)
- **Bağırsak Sağlığı & Mikrobiyota** (Probiyotikler, Prebiyotikler, IBS, Low-FODMAP, Diyet Lifi, IBD)
- **Kadın Sağlığı & Hormonal Beslenme** (PCOS, Gebelik, Gestasyonel Diyabet, Menopoz, Tiroid/Hashimoto)
- **Sporcu Beslenmesi & Takviyeler** (Protein, Kreatin, D Vitamini, Omega-3, Magnezyum, Demir)

## 🔬 Resmi Bilimsel Kaynaklar

1. **PubMed (NCBI E-utilities Resmi API):** Tüm uzmanlık alanları + Cochrane derlemeleri + yayın türü filtresi (`Meta-Analysis`, `Systematic Review`, `Randomized Controlled Trial`, `Practice Guideline`).
2. **ScienceDirect / Elsevier:** `ELSEVIER_API_KEY` varsa doğrudan resmi ScienceDirect API'si; yoksa resmi Crossref API üzerinden *Clinical Nutrition*, *AJCN*, *JAND*, *Advances in Nutrition*, *Nutrition*, *Clinical Nutrition ESPEN* vb. önde gelen Elsevier beslenme dergileri.
3. **Europe PMC (Resmi REST API):** Hakemli MEDLINE / PMC / Avrupa klinik kılavuzları.

> Hayvan çalışmaları (`mice`, `rats`, `murine`, `in vitro` vb.) otomatik olarak filtrelenir. Daha önce gönderilen makaleler `data/seen_articles.json` içinde 90 gün boyunca saklanır, böylece aynı makale asla tekrar gönderilmez.

---

## 📱 Telefona Uygulama Olarak Kurma (7/24 Ücretsiz & Otomatik Güncel)

Uygulama tam **PWA (Progressive Web App)** desteğine sahiptir ve **GitHub Pages + GitHub Actions** ile **0 TL maliyetle, asla uyumadan, her gün saat 08:00 ve 18:00'de otomatik güncellenerek** çalışır:

1. Bu projeyi kendi GitHub deponuza yükleyin (push edin).
2. GitHub'da **Settings → Secrets and variables → Actions** altına `GEMINI_API_KEY` anahtarınızı ekleyin.
3. GitHub'da **Settings → Pages → Build and deployment → Source** seçeneğini **GitHub Actions** yapın.
4. **Actions → 7/24 Mobil Uygulamayı Otomatik Güncelle → Run workflow** butonuna basın.
5. Size verilen `https://<kullanici-adiniz>.github.io/<depo-adiniz>/` adresini telefonunuzda açın:
   - **iPhone (Safari):** **Paylaş (⬆) → Ana Ekrana Ekle**
   - **Android (Chrome):** Sağ üst **⋮ → Uygulamayı yükle / Ana ekrana ekle**

Uygulama telefonunuzun ana ekranında kendi ikonuyla tam ekran açılır, favori ve notlarınız cihazınızda saklanır ve günde 2 kez otomatik olarak en yeni PubMed, ScienceDirect ve Europe PMC çalışmalarıyla güncellenir!

---

## 🚀 Web Uygulamasını Lokal Başlatma

```bash
pip install -r requirements.txt
python run_app.py
```

Tarayıcınızda **http://127.0.0.1:8000** adresini açın. Uygulama içinden:
- **Canlı Tara** ile PubMed, ScienceDirect ve Europe PMC'yi anında tarayabilir,
- Uzmanlık alanı, kanıt düzeyi, kaynak ve anahtar kelimeye göre filtreleyebilir,
- Favori çalışmaları kaydedip kişisel klinik notlarınızı ekleyebilir,
- **Ayarlar** penceresinden `GEMINI_API_KEY` girerek tek tıkla Türkçe klinik özet üretebilir,
- **Günlük Bülten** ekranından WhatsApp'a hazır özet metnini kopyalayabilirsiniz.

### Komut Satırı (CLI) ile Lokal Test

```bash
copy .env.example .env
python -m src.main --dry-run
```

---

## ☁️ GitHub Actions ile 7/24 Ücretsiz Günlük Otomasyon

Sistem [.github/workflows/daily_digest.yml](.github/workflows/daily_digest.yml) dosyasıyla her gün **Türkiye saatiyle 08:30**'da (`cron: "30 5 * * *"`) otomatik çalışır.

### 1. GitHub Repository Secrets Ayarları
GitHub deponuzda **Settings → Secrets and variables → Actions → New repository secret** yolunu izleyerek aşağıdaki gizli anahtarları ekleyin:

| Secret Adı | Zorunlu mu? | Açıklama |
|---|---|---|
| `GEMINI_API_KEY` | ✅ Evet | [Google AI Studio](https://aistudio.google.com/apikey) üzerinden alınan ücretsiz Gemini API anahtarı |
| `WHATSAPP_PROVIDER` | ✅ Evet | `meta`, `twilio` veya `evolution` |
| `WHATSAPP_TO` | ✅ Evet | Alıcı numara (ülke kodu ile, `+` olmadan, örn: `905321234567`) |
| `NCBI_EMAIL` | Opsiyonel | PubMed API nezaket kuralı için e-posta adresiniz |
| `ELSEVIER_API_KEY` | Opsiyonel | Varsa resmi ScienceDirect API anahtarınız (yoksa Crossref ile otomatik çalışır) |

### 2. Seçtiğiniz WhatsApp Sağlayıcısına Göre Ek Secret'lar

#### Seçenek A: Evolution API (`WHATSAPP_PROVIDER=evolution`) — *En Esnek*
24 saat şablon kısıtı olmadan doğrudan kendi WhatsApp hattınızdan zengin mesaj gönderir.
- `EVOLUTION_API_URL` (ör. `https://evo.sunucunuz.com`)
- `EVOLUTION_API_KEY`
- `EVOLUTION_INSTANCE`

#### Seçenek B: Meta WhatsApp Cloud API (`WHATSAPP_PROVIDER=meta`) — *Resmi Meta API*
- `WHATSAPP_META_TOKEN` (Kalıcı System User Token)
- `WHATSAPP_META_PHONE_NUMBER_ID`
- `WHATSAPP_META_TEMPLATE_NAME` = `gunluk_beslenme_bulteni` *(Önerilen: Meta'nın 24 saat kuralı nedeniyle her sabah otomatik gönderim için WhatsApp Manager'da onaylı **Utility** şablonu)*

Meta WhatsApp Manager'da **Utility** kategorisinde, **Türkçe (`tr`)** dilinde oluşturacağınız `gunluk_beslenme_bulteni` şablonunun gövdesi:

```text
🩺 *Günlük Kanıta Dayalı Beslenme Bülteni* ({{1}})

*{{2}}*
🏷️ {{3}} | 🧬 {{4}}

📌 *Özet:* {{5}}

🩺 *Klinik Not:* {{6}}

🔗 Kaynak: {{7}}
_Dyt. Aydan Bilgin Literatür Takip Sistemi_
```

#### Seçenek C: Twilio WhatsApp API (`WHATSAPP_PROVIDER=twilio`)
- `TWILIO_ACCOUNT_SID`
- `TWILIO_AUTH_TOKEN`
- `TWILIO_WHATSAPP_FROM` (ör. `whatsapp:+14155238886`)

### 3. Manuel Tetikleme (İlk Test)
GitHub deponuzda **Actions → Günlük Kanıta Dayalı Beslenme Bülteni → Run workflow** butonuna basarak `dry_run: true` ile ilk denemeyi anında yapabilirsiniz.
