# HOLLOW HOUSE: SON ÇIKIŞ

Terk edilmiş bir ahşap malikânede geçen, **4 oyunculu, birinci şahıs 3B, sunucu otoriteli asimetrik korku kaçış oyunu** (tarayıcıda çalışır). Arayüz varsayılan olarak Türkçedir. Tüm isimler, harita, modeller ve sesler özgündür (Granny ya da başka bir markayla ilgisi yoktur). Mikrofon/ses sohbeti **yoktur** ve hiçbir yerde mikrofon izni istenmez.

> **Altta yatan mimari ve bilinçli sapmalar (dürüst not)**
> Bu depo, tek portlu bir Next.js şablonu (Next.js 16 + PostgreSQL/Drizzle sağlık denetimi) üzerinde teslim edildi ve platform yalnızca `npm run build` / `next start` çalıştırıyor. Bu yüzden istenen "Vite + Colyseus + Rapier monorepo" yerine şunlar kullanıldı:
>
> | İstenen | Burada |
> |---|---|
> | Vite istemcisi | Next.js (App Router) içinde yalnızca istemci tarafında çalışan React + Three.js |
> | Colyseus (WebSocket) | Kendi yazdığımız otoriter oyun sunucusu (`src/server`), taşıma katmanı **SSE (sunucu→istemci) + HTTP POST (istemci→sunucu)**; aynı porttan çalışır, ayrı WebSocket portu gerekmez |
> | Rapier 3B fizik | Paylaşılan, deterministik **daire-AABB çarpışma + rampa/zemin yüksekliği** (`src/shared/movement.ts`); sunucu ve istemci aynı kodu kullanır (tahmin + uzlaştırma) |
> | `client/ server/ shared/` kökleri | `src/client`, `src/server`, `src/shared` |
>
> Sonuç: oyun çalışır ve sunucu otoritelidir; fakat HTTP/SSE taşıması WebSocket'ten daha yüksek gecikmeye sahiptir ve oyun durumu **tek sunucu sürecinin belleğindedir** (yatay ölçeklenmez; sunucu yeniden başlarsa odalar kaybolur). Colyseus'a geçiş için `src/server/hub.ts` (oda/lobi) ve `src/server/match.ts` (maç) zaten taşımadan bağımsızdır; yalnızca `src/app/api/game/*` ve `src/client/network/net.ts` değiştirilmelidir.

## Hızlı başlangıç

```bash
npm install
npm run dev          # http://localhost:3000
npx vitest run       # otomatik testler (kurallar, harita erişilebilirliği, maç simülasyonu)
npm run typecheck    # tsc --noEmit
npm run build && npm run start
```

> Not: `package.json` betikleri şablonun orijinal hâlindedir; test için `npx vitest run` kullanın (isterseniz kendiniz `"test": "vitest run"` ekleyebilirsiniz).
> Oyun durumu bellekte tutulduğu için veritabanı yalnızca `/api/health` denetimi için gerekir (`DATABASE_URL`, bkz. `.env.example`).

## Oda kurma ve katılma (birden çok sekme / cihaz)

1. `http://localhost:3000` adresini **4 ayrı tarayıcı sekmesinde** (veya aynı ağdaki cihazlarda `http://<bilgisayar-ip>:3000`) açın.
2. Sekme 1: adınızı yazın → **Özel Oda Kur**. 5 haneli oda kodunu ya da **Davet Bağlantısı**'nı kopyalayın.
3. Diğer sekmeler: adı yazın → kodu girip **Odaya Katıl** (veya davet bağlantısını açın). **Hızlı Eşleşme** herkese açık oda bulur/kurar.
4. Ev sahibi modu (Klasik 3v1 / Çifte Av 2v2), avcı seçim yöntemini (Rastgele / Gönüllü / Ev Sahibi Seçer), özel odada can sayısını (1–5) ayarlar.
5. 4 oyuncu da **HAZIRIM**'a basınca 5 sn geri sayım başlar.
6. **Tek başına deneme:** ev sahibi özel odada **Test Kuklası Ekle** ile hareketsiz sahte oyuncular ekleyebilir (yalnızca test içindir).
7. Oyuna girince fareye tıklayın (imleç kilitlenir, ses motoru başlar). Esc menüyü açar; **maç durmaz**.

Kontroller: `WASD` hareket • fare bakış • `Shift` sessiz yürüyüş (tam yarı hız, ayak sesi/işareti yok) • `E` etkileşim (al, kapı, saklan, geçit…) • `Q` bonus eşya • `F` eşya bırak • `T` tuzak (avcı) • sol tık saldırı (avcı) • `G` basılı tut + fare yönü (veya 1–4) işaret çarkı • `Tab` (basılı) harita/hedefler • `Esc` menü.

## Oyun kuralları (sunucuda uygulanır)

* 8 dk maç; hayatta kalanlara 15 sn avantaj (avcılar hareket/saldırı/tuzak/etkileşim yapamaz).
* Yakalanma: 1 can gider, taşıdığı eşyalar yakınında erişilebilir bir noktaya düşer; canı varsa tam 15 sn sonra rastgele güvenli noktada 2 sn korumayla yeniden doğar, yoksa elenir (yalnızca hayatta kalan takım arkadaşlarını izleyebilir; düşman bilgisi sızmaz).
* Kazanma: 3v1'de ≥2, 2v2'de ≥1 kaçış → hayatta kalanlar. Herkes elenir ya da süre dolarsa avcılar kazanır.
* İki çıkış: **Ön kapı** (pense → zincir, anahtar → kilit) ve **garaj arabası** (yakıt bidonu → araba anahtarı → binme; araba 2 kişiliktir). Eşyalar her turda önceden tanımlı, erişilebilirliği testle doğrulanmış noktalara rastgele dağıtılır (bölge başına ≤2 zorunlu eşya).
* Gizli geçitler (yalnızca hayatta kalanlar, sunucu doğrular; çarpışma açıklığı yoktur, geçiş ışınlanma + animasyon süresidir): kiler↔bodrum depo (sürünme), üst kat→bodrum (tek yönlü çamaşır bacası, inişte yüksek ses), çalışma odası kitaplığı↔çatı arası.
* Avcı sesleri: hayatta kalanın sesleri (adımlar, kapılar, eşyalar, bonus kullanımı, tuzak…) **sadece avcı takımına** geçici (2–3 sn) harita işaretleri olarak gider; canlı konum hiç gönderilmez. Avcı bir hayatta kalanı yalnızca menzil + görüş hattı varken 3B dünyada görür (sunucu tarafı filtreleme).
* Bonus: **Dondurucu** (2 sn), **Flaş** (5 sn körlük; ses kapanmaz, bilinen çıkışa yumuşak yönlü ses ipucu verilir). Menzil, görüş hattı, sahiplik ve zamanlama sunucuda denetlenir; etki sonrası 8 sn bağışıklık.
* Tuzaklar: 20 sn ortak bekleme, en çok 3 aktif tuzak (Çifte Av'da paylaşılır), 60 sn ömür; doğma noktası/çıkış/geçit ağzı/merdiven yasak; tetiklenince 5 sn %50 yavaşlama (katlanmaz) + gürültü işareti; hayatta kalan 3 sn'de etkisizleştirebilir (ses + yaklaşık konum).

## Mimari

```
src/shared   sabitler, protokol, harita (duvar/yüzey/kapı/geçit/doğma noktaları), hareket-çarpışma, saf kurallar, TR metinleri
src/server   match.ts (otoriter maç simülasyonu, 30 Hz tick) • hub.ts (oda/lobi/yeniden bağlanma)
src/app/api  /api/game (POST komut), /api/game/stream (SSE), /api/health
src/client   network/ (taşıma) • game/ (Three.js: dünya, avatar, motor) • audio/ (Web Audio) • ui/ (React)
public/assets  models/, audio/, textures/ (+ manifest.json) — isteğe bağlı gerçek varlıklar
tests        kural, harita-erişilebilirlik (BFS), maç simülasyon testleri
```

* Sunucu 30 Hz sabit tick; istemci 30 Hz komut üretir, yerelde **tahmin** yapar ve sunucu `ack` ile **uzlaştırır**; uzak oyuncular enterpole edilir (≈110 ms).
* Sunucu hız hilesine karşı komut bütçesi uygular; konum, yakalama, kaçış, envanter, kapılar, tuzaklar ve kazanma tamamen sunucuda belirlenir.
* Düşmanlar için anlık görüntüler sunucuda menzil+görüş hattıyla süzülür; saklanan oyuncular düşmana gönderilmez; avcıya eşya konumu gönderilmez.
* Bağlantı koparsa 45 sn içinde aynı sekme otomatik yeniden bağlanır (EventSource + oturum belirteci). Maç başladıktan sonra odaya katılım reddedilir.

## Grafik ve ses — dürüst durum

* Dünya, tüm geometri ve malzemeler **prosedürel** üretilir (Canvas ile üretilen renk + yükseklik/pürüzlülük haritaları; PBR `MeshStandardMaterial`). Bu **fotogerçekçi değildir**; gerçek varlık yoksa kullanılan işlevsel yedektir.
* Ay ışığı + gölge (orta/yüksek), lamba havuzu (yakın lambalara dinamik ışık, titreyen lambalar), yağmur, toz, sis, ACES ton eşleme, ölçülü bloom, vinyet/tane renk derecelendirmesi. Düşük/Orta/Yüksek kalite: doku boyutu, gölge, ışık sayısı, piksel oranı, bloom, ot/orman yoğunluğu değişir. Statik geometri materyale göre birleştirilir, orman `InstancedMesh`.
* Gerçek ortam tıkanma (SSAO/GTAO) **uygulanmadı**; doku içine pişirilmiş kirlenme/leke ve ışık havuzu ile taklit edilir.
* Avatarlar: prosedürel animasyonlu yedek karakter (boşta, yürüme, çömelme, yakalama, darbe, donma, körlük, etkileşim, eşya alma/kullanma, tuzak kurma, saklanma, yeniden doğma solması, kaçış, yere yatma) — blend'li. Rigged GLB için aşağıya bakın.
* Ses tamamen **Web Audio ile sentezlenir** (3B `PannerNode`/HRTF, mesafe sönümü, duvar sayısına göre alçak geçiren filtre, yüzey türüne göre adım sesleri, yağmur/rüzgâr/gök gürültüsü/drone müzik). Master/müzik/efekt/ortam ses ayarları vardır. Ses motoru yalnızca kullanıcı tıklamasından sonra başlar (otomatik oynatma kuralları).
* Rapier yok; fizik basit olduğundan (yürüme, merdiven rampası, yerçekimi) ortak AABB kodu kullanılır.

## Lisanslı varlık ekleme

`public/assets/` altındaki `manifest.json` dosyaları isteğe bağlı değiştirme hattıdır; dosya yoksa/`null` ise oyun hatasız şekilde prosedürel yedeğe düşer.

* **Karakter modelleri (GLB):** `public/assets/models/survivor.glb`, `hunter.glb` koyun ve `models/manifest.json` içinde yolları yazın. Klip adları: `idle, walk, sneak, catch, hit, blind, interact, pickup, use, trap, hide, unhide, respawn, escape, down` (eksik klipler `idle`'a düşer). Model +Z'ye bakmalı, ayakları orijinde olmalıdır. Kod: `src/client/game/avatar.ts` (`GlbAvatar`).
* **Dokular:** `public/assets/textures/manifest.json` içinde `wood, wallpaper, plaster, concrete, boards, tile, carpet, grass, gravel, soil, metal, cloth, roof` türleri için `{ "color": "...", "normal": "...", "rough": "..." }` verin (`src/client/game/textures.ts`).
* **Sesler:** `public/assets/audio/manifest.json` içindeki `sounds` alanına `"door": "/assets/audio/door.ogg"` gibi eşlemeler ekleyin; tür listesi dosyadaki açıklamadadır (`src/client/audio/audio.ts`).
* Yalnızca kendi ürettiğiniz ya da yeniden dağıtımına izin veren (CC0/CC-BY vb.) varlıkları kullanın ve `ASSET_CREDITS.md` dosyasına kaynak/lisans yazın. Şu an depoda **harici varlık yoktur** (ayrıntı: `ASSET_CREDITS.md`).

## Dağıtım

Çevrimiçi üretim oyunu için yalnızca statik HTML yüklemek **yetmez**: oyun sunucusu (otoriter simülasyon + SSE akışı) sürekli çalışan bir Node.js süreci ister ve tarayıcıya **HTTPS** ile sunulmalıdır (karışık içerik engeli nedeniyle SSE/POST de HTTPS olmalıdır; Colyseus/WebSocket'e geçerseniz **WSS** gerekir).

* **Tek parça (önerilen):** `npm run build && npm run start` — kalıcı süreç çalıştıran bir Node barındırmaya (Fly.io, Railway, Render, VPS + Nginx/Caddy ile TLS) dağıtın. Proxy'de yanıt tamponlamasını kapatın (SSE için `X-Accel-Buffering: no` zaten gönderilir; Nginx: `proxy_buffering off; proxy_read_timeout 1h;`). Tek örnek çalıştırın (durum bellekte).
* **İstemci statik, sunucu ayrı:** İstemciyi `next build` çıktısıyla kendi Node barındırmanızda ya da Next.js'i destekleyen bir statik/edge platformda yayınlayın; oyun sunucusunu ayrı bir Node barındırmasına koyup istemcide `NEXT_PUBLIC_GAME_SERVER_URL=https://oyun.example.com`, sunucuda `GAME_ALLOWED_ORIGIN=https://istemci.example.com` ayarlayın (`.env.example`). Sunucu örneğinin kalıcı bellekli tek süreç olması gerekir; sunucusuz (serverless) platformlar **uygun değildir**.
* Gizli anahtar kullanılmaz; yalnızca `DATABASE_URL` (sağlık denetimi) vardır.

## Bilinen sınırlamalar

* Taşıma HTTP/SSE'dir (WebSocket değil): yüksek gecikmeli ağlarda hareket daha az akıcı olabilir. Tahmin/uzlaştırma bunu hafifletir.
* Oda ve maç durumu bellektedir; sunucu yeniden başlarsa kaybolur.
* Yalnızca masaüstü fare/klavye; mobil dokunmatik kontrol yok. Bazı gömülü (iframe) önizlemelerde işaretçi kilidi engellenirse oyun, fare hareketiyle bakma moduna düşer.
* Dış varlık yok: görsel kalite prosedürel yedek düzeyindedir.
