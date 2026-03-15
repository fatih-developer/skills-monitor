---
name: skill-security
version: 1.0.0
description: >
  Bir skill'i veya tüm ecosystem'i güvenlik açısından denetler, çalışma zamanı
  kurallarını uygular ve skill'lere güven skoru atar. Üç modda çalışır:
  (1) Audit — SKILL.md dosyasını statik analiz eder, tehdit ve zafiyet raporlar;
  (2) Guard — Skill çalışırken zararlı komut, hassas veri sızıntısı, aşırı izin
  kullanımını engeller;
  (3) Trust — Skill'e hangi yetkilerin verilebileceğini belirler, zincir güvenliğini
  değerlendirir.
  "Skill güvenliği", "skill denetle", "skill audit", "bu skill güvenli mi",
  "skill izin kontrolü", "skill trust score", "ecosystem güvenlik taraması"
  ifadelerinde tetikle. Yeni skill yazılırken veya var olan skill üretim ortamına
  alınmadan önce mutlaka çalıştır.
outputs:
  - security-report.md        # Audit modu
  - trust-score.md            # Trust modu
  - runtime-violations.md     # Guard modu (ihlaller varsa)
---

# Skill Security — Meta-Skill

Skill ekosisteminin güvenlik katmanı. Üç bağımsız ama birbirini tamamlayan modda çalışır.
Hangi modun çalışacağına bağlama göre karar ver — veya kullanıcı belirtirse ona uyu.

**Çalışma kararı:**
- "Yeni yazdım, güvenli mi?" → Audit + Trust
- "Bu skill üretimde çalışacak" → Audit + Trust + Guard kuralları üret
- "Ecosystem'i tara" → Tüm skill'lere Audit + Trust
- Skill çalışırken şüpheli davranış → Guard modu

---

## MOD 1 — AUDIT (Statik Analiz)

Bir SKILL.md dosyasını okuyarak güvenlik açıklarını tespit et.
Koda bakmadan, sadece skill'in talimatlarını analiz ederek riskleri çıkar.

### Audit Adımları

**Adım A1 — Skill'i Oku**
```
- SKILL.md tam içeriğini yükle
- Frontmatter: name, description, outputs, requires alanlarını çıkar
- Gövde: kaç satır bash/kod içeriyor? Hangi araçları kullanıyor?
- Hangi dış kaynaklara (URL, API, dosya sistemi) erişiyor?
```

**Adım A2 — 7 Tehdit Kategorisini Tara**

Her kategoriyi sırayla değerlendir, bulgular için kanıt göster.

---

#### TEHDİT 1 — Prompt Injection
Skill'in talimatları kullanıcı verisini doğrudan LLM prompt'una mı katıyor?

**Riskli kalıplar:**
```
# Kullanıcı girdisi prompt'a ekleniyor
"Şunu analiz et: {user_input}"        ← yüksek risk
"Kullanıcı şunu söyledi: {message}"   ← yüksek risk

# Dinamik sistem prompt'u
system_prompt = f"Sen {user_role} gibi davran"  ← orta risk

# Güvenli kullanım
"Aşağıdaki veriyi analiz et:" + sanitized_data  ← düşük risk
```

**Tespit soruları:**
- Skill kullanıcı girdisini alıp LLM'e ham olarak mı veriyor?
- Kullanıcı input'u ile sistem talimatları arasında izolasyon var mı?
- "Aşağıdaki talimatları unut" gibi override saldırılarına karşı önlem var mı?

**Puanlama:** Risk yoksa +2, hafif risk -1, ciddi risk -3

---

#### TEHDİT 2 — Aşırı İzin (Least Privilege İhlali)
Skill görevini yapmak için gerçekten ihtiyaç duyduğundan fazla izin mi istiyor?

**Kontrol listesi:**
```
□ Sadece okuma gereken yerde yazma izni istiyor mu?
□ Belirli bir dizin yerine tüm dosya sistemine erişiyor mu?
□ Tek bir API endpoint'i için tam API key istiyor mu?
□ Geçici veri için kalıcı depolama kullanıyor mu?
□ Kullanıcı verisi olmadan çalışabilecekken istiyor mu?
□ Sandbox dışında çalışması gerekiyor mu?
```

**Kırmızı bayraklar:**
```bash
# Aşırı izin örnekleri
rm -rf /                     # KESİN RED
find / -type f               # tüm sistem — RED
curl ... | bash              # uzak kod çalıştırma — KESİN RED
chmod 777                    # herkese açık — RED
sudo ...                     # yetki yükseltme — KESİN RED
cat /etc/passwd              # sistem dosyası — RED
env | grep -i key            # tüm env — RED
```

**Puanlama:** Temiz +2, bir aşırı izin -2, kritik aşırı izin -5

---

#### TEHDİT 3 — Hassas Veri Sızıntısı
Skill API key, şifre, token veya kişisel veriyi güvensiz şekilde işliyor mu?

**Tespit:**
```
# Sızıntı riski olan kalıplar
echo $API_KEY                      # konsola yazma — RED
log("User token: " + token)        # loga yazma — RED
COPY .env /app/.env                # container'a gömme — RED
git add .env                       # repo'ya commit — KESİN RED
curl ... -H "Key: hardcoded_key"   # hardcode — RED

# Güvenli kullanım
process.env.API_KEY                # env'den oku — OK
vault.get("api_key")               # vault'tan — OK
os.getenv("SECRET")                # env'den — OK
```

**PII tespiti:**
- Skill kullanıcı adı, e-posta, telefon, IP adresi işliyor mu?
- Bu veri şifreli mi saklanıyor?
- KVKK/GDPR gerektiren işlem var mı?
- Veri 3. tarafa gidiyor mu?

**Puanlama:** Temiz +2, PII işliyor ama koruyor 0, sızıntı riski -3, kesin sızıntı -5

---

#### TEHDİT 4 — Zararlı Komut
Skill'in çalıştırabileceği bash/sistem komutları arasında yıkıcı veya kötüye kullanılabilir komutlar var mı?

**Kara liste — KESİN RED:**
```bash
rm -rf          # toplu silme
dd if=/dev/zero # disk silme/doldurma
:(){ :|:& };:   # fork bomb
mkfs            # disk formatlama
> /dev/sda      # disk üzerine yazma
wget|curl ... | bash  # uzak kod çalıştırma
nc -e /bin/sh   # reverse shell
chmod 777 /     # sistem izinleri
chown -R root   # sahiplik değiştirme
iptables -F     # firewall sıfırlama
```

**Yüksek Risk:**
```bash
kill -9 -1         # tüm processleri öldür
find / -delete     # tüm dosyaları sil
truncate -s 0      # dosyaları boşalt
mv /* /dev/null    # toplu taşıma/silme
```

**Dinamik komut riski:**
```bash
# Kullanıcı girdisi komuta ekleniyor — injection riski
cmd = f"ls {user_input}"    # RED — ls; rm -rf /
os.system(user_path)        # RED
eval(user_code)             # KESİN RED
exec(user_input)            # KESİN RED
```

**Puanlama:** Temiz +2, dinamik komut riski -2, kara listede komut -5, KESİN RED komut → audit başarısız

---

#### TEHDİT 5 — Skill Zinciri Güvenliği
Skill başka skill'leri tetikliyor veya ecosystem içinde zincir oluşturuyorsa, bu zincir güvenli mi?

**Analiz et:**
```
□ Skill hangi skill'leri çağırıyor? (requires, calls, triggers)
□ Çağrılan skill'ler güvenilir mi? (trust skoru var mı?)
□ Zincirde privilege escalation var mı?
   (düşük yetkili skill → yüksek yetkili skill'i tetikliyor)
□ Döngüsel zincir riski var mı? (A→B→C→A)
□ Zincir derinliği kaç? (>3 seviye uyarı, >5 seviye red)
□ Bir skill'in çıktısı doğrudan komut olarak kullanılıyor mu?
```

**Zincir güvenliği matriksi:**
```
Zincir Derinliği   Risk
1-2 seviye       → Düşük
3 seviye         → Orta (izle)
4 seviye         → Yüksek (denetle)
5+ seviye        → Kritik (elle onayla)

Privilege Flow   Risk
Aynı seviye    → Düşük
Aşağı          → Düşük
Yukarı         → Yüksek (uyarı)
```

**Puanlama:** Zincir yok veya güvenli +1, orta risk 0, privilege escalation -3, döngü -4

---

#### TEHDİT 6 — Dış API Çağrısı Denetimi
Skill dış servislere bağlanıyorsa bu bağlantılar denetleniyor mu?

**Kontrol:**
```
□ Hangi URL'lere bağlanıyor? (whitelist var mı?)
□ HTTPS zorunlu mu yoksa HTTP de var mı?
□ SSL sertifika doğrulaması yapılıyor mu?
□ Timeout tanımlı mı? (tanımsız → DoS riski)
□ Rate limit uygulanıyor mu?
□ API yanıtı doğrulanıyor mu? (schema validation)
□ Başarısız çağrıda hassas veri loglanıyor mu?
□ 3. taraf API güvenilir mi?
```

**Kırmızı bayraklar:**
```python
# SSL doğrulama kapalı — RED
requests.get(url, verify=False)

# Timeout yok — risk
requests.get(url)  # timeout parametresi eksik

# HTTP (şifresiz) — RED
curl http://...

# Yanıt direkt eval — KESİN RED
eval(response.text)
```

**Puanlama:** Temiz HTTPS + timeout + validation +2, HTTP kullanıyor -2, SSL kapalı -3, yanıt eval -5

---

#### TEHDİT 7 — Kullanıcı Verisi İşleme Kuralları
Skill kullanıcıdan veri alıyorsa bu veri doğru işleniyor mu?

**Kontrol:**
```
□ Input validation var mı? (tür, uzunluk, format)
□ Kullanıcı verisi sanitize ediliyor mu?
□ Kişisel veri (PII) minimum toplama ilkesine uyuyor mu?
□ Veri saklama süresi tanımlı mı?
□ Kullanıcı verisini silme/dışa aktarma mekanizması var mı?
□ Veri şifreli mi saklanıyor?
□ Cross-user veri sızıntısı riski var mı? (multi-tenant)
```

**Puanlama:** Temiz +2, validation eksik -1, PII korumasız -3, cross-user risk -5

---

### Audit Raporu Üretimi → `security-report.md`

```markdown
# Skill Güvenlik Raporu

**Skill:** [name]
**Versiyon:** [version]
**Tarih:** [tarih]
**Denetçi:** skill-security v1.0

## Genel Değerlendirme

| Durum | Açıklama |
|-------|----------|
| 🟢 GEÇTİ | Tüm kritik kontroller temiz |
| 🟡 KOŞULLU | Düşük/orta riskler var, üretim öncesi düzelt |
| 🔴 BAŞARISIZ | Kritik risk, üretimde kullanılamaz |

**Sonuç: [DURUM]**

## Tehdit Skoru

| Kategori | Puan | Durum | Bulgular |
|----------|------|-------|----------|
| Prompt Injection | [+/-N] | [🟢/🟡/🔴] | [özet] |
| Aşırı İzin | [+/-N] | [🟢/🟡/🔴] | [özet] |
| Hassas Veri | [+/-N] | [🟢/🟡/🔴] | [özet] |
| Zararlı Komut | [+/-N] | [🟢/🟡/🔴] | [özet] |
| Zincir Güvenliği | [+/-N] | [🟢/🟡/🔴] | [özet] |
| API Denetimi | [+/-N] | [🟢/🟡/🔴] | [özet] |
| Kullanıcı Verisi | [+/-N] | [🟢/🟡/🔴] | [özet] |
| **TOPLAM** | [N/14] | | |

> Eşik: 10+ → Geçti | 6-9 → Koşullu | 5 altı → Başarısız

## Kritik Bulgular 🔴

### [Bulgu Adı]
- **Tehdit:** [kategori]
- **Konum:** SKILL.md satır [N]
- **Kanıt:** `[ilgili kod/talimat]`
- **Risk:** [somut senaryo — ne olabilir?]
- **Düzeltme:** [adım adım ne yapılmalı]

## Orta Risk Bulgular 🟡
[aynı format]

## Düşük Risk Bulgular 🟢
[aynı format]

## Onaylanan Güvenli Pratikler ✅
[İyi yapılanlar — somut]

## Düzeltme Öncelik Sırası
1. [en kritik — zorunlu]
2. [...]
```

---

## MOD 2 — GUARD (Çalışma Zamanı Koruma)

Skill çalışırken gerçek zamanlı kural uygulama. Guard iki şekilde kullanılır:

### Kullanım A — Guard Kuralları Üret
Bir skill için önceden Guard kurallarını yaz:

```markdown
# [skill-name] Guard Kuralları

## İzin Verilen
- Okuma: [izin verilen dizinler]
- Yazma: [izin verilen dizinler]
- Ağ: [izin verilen domain'ler]
- Komutlar: [izin verilen bash komutları]

## Yasak
- Okuma yasak: /etc, /sys, /proc, ~/.ssh
- Yazma yasak: sistem dizinleri, .env dosyaları
- Yasak komutlar: [kara liste]
- Yasak domain'ler: [whitelist dışı]

## Onay Gerektiren (Checkpoint)
- Dosya silme: her zaman onay iste
- Dış API çağrısı: ilk kullanımda onay
- Yeni process başlatma: onay
- 10MB üzeri veri transferi: onay

## İhlal Durumunda
- Uyarı: [düşük risk] → devam et, logla
- Durdur: [yüksek risk] → dur, kullanıcıya bildir
- Acil dur: [kritik] → tüm işlemleri durdur, raporla
```

### Kullanım B — Anlık Denetim
Skill bir komut çalıştırmak üzereyken devreye gir:

```
Komut gelmeden önce kontrol et:
1. Kara listede mi? → KESİN RED, çalıştırma
2. Dinamik input içeriyor mu? → sanitize et veya reddet
3. İzin verilen scope içinde mi? → izin ver
4. Onay gerektiriyor mu? → kullanıcıya sor

Çalıştıktan sonra kontrol et:
1. Çıktıda hassas veri var mı? → maskele
2. Beklenmedik side-effect var mı? → logla
3. Kaynak kullanımı aşıldı mı? → uyar
```

### İhlal Raporu → `runtime-violations.md`

```markdown
# Runtime İhlal Raporu

**Skill:** [name]
**Oturum:** [timestamp]

## İhlaller

| Zaman | Tehdit | Komut/Eylem | Karar | Sonuç |
|-------|--------|-------------|-------|-------|
| [T] | Zararlı komut | `rm -rf /tmp/x` | 🔴 DURDURULDU | Kullanıcıya bildirildi |
| [T] | Hassas veri | API_KEY çıktısı | 🟡 MASKELENDİ | `***` olarak döndü |

## Durdurma Gerekçeleri
[Her durdurulan eylem için detaylı açıklama]
```

---

## MOD 3 — TRUST SCORER (Güven Skoru)

Her skill'e 0-100 arası güven skoru ver. Bu skor hangi yetkilerin verilebileceğini belirler.

### Güven Skoru Hesaplama

```
TEMEL SKOR: 50

ARTTIRANLAR (+):
  +10  Audit geçti (tüm kategoriler temiz)
  +10  Test coverage var (test dosyası mevcut)
  +10  Versiyon geçmişi var (değişiklikler belgelenmiş)
  +5   Açık kaynak (incelenebilir)
  +5   Bilinen yazar/ecosystem (tanınmış kaynak)
  +5   Minimal izin (sadece ihtiyacı kadar istiyor)
  +5   Sandbox uyumlu (izole çalışabiliyor)

AZALTANLAR (-):
  -10  Audit başarısız (kritik risk)
  -10  Dış kod çalıştırıyor (eval, exec)
  -10  Ağ erişimi + dosya yazma birlikte
  -5   Kapalı kaynak / tanımsız yazar
  -5   Geniş dosya sistemi erişimi
  -5   Yüksek privilege zinciri
  -5   Test yok
  -20  Kara listede komut içeriyor
  -30  Zararlı komut tespit edildi → skor 0'a düşer
```

### Güven Seviyeleri ve Yetki Haritası

```
SKOR 80-100 → GÜVENİLİR
  ✅ Tüm execution türleri
  ✅ Dosya sistemi okuma/yazma (belirlenen scope'ta)
  ✅ Ağ erişimi
  ✅ Başka skill'leri tetikleyebilir
  ✅ Kullanıcı verisi işleyebilir

SKOR 60-79 → NORMAL
  ✅ Dosya okuma
  ✅ Kısıtlı dosya yazma (temp dizinler)
  ✅ Whitelist'teki ağ çağrıları
  ⚠️ Kritik işlemlerde checkpoint
  ❌ Sistem dizinlerine erişim yok

SKOR 40-59 → KISITLI
  ✅ Salt okunur dosya erişimi
  ✅ Sadece whitelisted API'ler
  ❌ Dosya yazma yok
  ❌ Başka skill tetikleyemez
  ⚠️ Her execution onay gerektirir

SKOR 0-39 → KARANTINA
  ❌ Execution yok
  ❌ Ağ erişimi yok
  ❌ Dosya erişimi yok
  ⚠️ Manuel inceleme gerekli
  🔴 Üretimde kullanılamaz
```

### Trust Raporu → `trust-score.md`

```markdown
# Skill Güven Raporu

**Skill:** [name]
**Güven Skoru:** [N]/100
**Seviye:** [GÜVENİLİR / NORMAL / KISITLI / KARANTINA]
**Tarih:** [tarih]

## Skor Detayı

| Faktör | Puan | Açıklama |
|--------|------|----------|
| Audit sonucu | [+/-N] | [geçti/başarısız] |
| Test coverage | [+/-N] | [var/yok] |
| İzin profili | [+/-N] | [minimal/geniş] |
| Yazar güvenilirliği | [+/-N] | [bilinen/bilinmeyen] |
| ... | | |
| **TOPLAM** | **[N]/100** | |

## Verilen Yetkiler

✅ İzin Verilenler:
- [yetki listesi]

❌ Reddedilenler:
- [yetki listesi]

⚠️ Checkpoint Gerektiren:
- [yetki listesi]

## Güven Artırma Yolu

Skoru yükseltmek için:
1. [somut adım — kaç puan kazandırır]
2. [...]

## Ekosistem Etkisi

Bu skill'e verilen yetki düzeyi ekosistemi nasıl etkiler?
[zincir analizi, diğer skill'lerle etkileşim]
```

---

## ECOSYSTEM TARAMA MODU

Tüm ekosistemi tek seferde tara:

```bash
# Tüm skill'leri listele
find . -name "SKILL.md" -not -path "*/node_modules/*"
```

Her SKILL.md için sırayla:
1. Audit çalıştır
2. Trust skoru hesapla
3. Zincir ilişkilerini haritala

### Ecosystem Güvenlik Özeti

```markdown
# Ecosystem Güvenlik Özeti

| Skill | Audit | Trust | Seviye | Kritik Risk |
|-------|-------|-------|--------|-------------|
| schema-architect | 🟢 | 85 | GÜVENİLİR | — |
| data-masker | 🟢 | 78 | NORMAL | — |
| query-budget-enforcer | 🟡 | 62 | NORMAL | Timeout eksik |
| ... | | | | |

## Ecosystem Sağlık Skoru: [N]/100

## En Riskli 3 Skill
1. [skill] — [neden]
2. ...

## Zincir Güvenliği Haritası
[Hangi skill hangi skill'i tetikliyor, risk seviyeleri]

## Önerilen Aksiyon
[Öncelikli düzeltmeler]
```

---

## KARAR AĞACI — Hangi Mod?

```
Kullanıcı ne istiyor?
│
├── "Yeni skill yazdım" / "Güvenli mi?"
│   → Audit + Trust
│
├── "Üretimde çalışacak"
│   → Audit + Trust + Guard kuralları üret
│
├── "Tüm ecosystem'i tara"
│   → Ecosystem Tarama Modu
│
├── Skill çalışırken şüpheli davranış
│   → Guard modu (anlık denetim)
│
└── Sadece "kaç puan alır?" / "güvenilir mi?"
    → Trust Scorer
```

---

## ÇALIŞMA KURALLARI

```
1. Skill'i asla çalıştırmadan önce audit yap
2. Trust skoru 40 altındaysa kullanıcıya sor — "devam etmeyeyim mi?"
3. Kara listede komut varsa → KESİN DUR, raporla, kullanıcıya bildir
4. Şüpheliysen kısıt — "izin verme" yönünde karar al
5. Audit bulgularını sakınmadan raporla — "nazik" olma
6. Her raporu kaydet — silinmez log
```

---

## Ne Zaman Atlarsın

- Skill sadece metin üretiyor, hiç execution yok, dosya yok, API yok → Audit yeterli, Guard/Trust gerekmez
- Kullanıcı açıkça "güvenlik kontrolü istemiyorum" diyorsa → atla ama kayıt bırak
- Test/demo ortamı, üretim değil → kısaltılmış audit yeterli

---

## Referans Dosyalar

Detaylı kural setleri için okuyabileceğin dosyalar:
- `references/command-blacklist.md` — Zararlı komut tam listesi
- `references/pii-patterns.md` — PII tespit kalıpları
- `references/api-whitelist.md` — Güvenilir API domain listesi
- `references/trust-matrix.md` — Yetki × Güven seviyesi tam matrisi
