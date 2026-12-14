// Merkezî arayüz metinleri. Varsayılan dil Türkçe; İngilizce eklemek için STRINGS.en doldurulup LANG değiştirilebilir.
export type Lang = "tr" | "en";
let LANG: Lang = "tr";
export function setLang(l: Lang) { LANG = l; }

const tr: Record<string, string> = {
  // Genel
  "app.title": "HOLLOW HOUSE", "app.subtitle": "SON ÇIKIŞ", "app.tag": "Terk edilmiş malikânede 4 oyunculu asimetrik kaçış kabusu.",
  "app.credit": "Carefully crafted by Sami.",
  // Menü
  "menu.name": "Takma adın", "menu.namePh": "Adını yaz…", "menu.create": "Özel Oda Kur", "menu.join": "Odaya Katıl", "menu.joinCode": "Oda kodu", "menu.quick": "Hızlı Eşleşme",
  "menu.howto": "Nasıl Oynanır", "menu.settings": "Ayarlar", "menu.connecting": "Sunucuya bağlanılıyor…", "menu.close": "Kapat", "menu.noMic": "Mikrofon / sesli sohbet yoktur. Takım iletişimi görsel işaretlerle yapılır.",
  "menu.codeHint": "5 haneli kod", "menu.or": "veya",
  // Nasıl oynanır
  "how.title": "Nasıl Oynanır", "how.goal": "Hayatta kalanlar: iki çıkıştan birini aç ve kaç. Avcı: hepsini yakala ya da süre dolana kadar dayan.",
  "how.exit1": "Ön kapı: pense ile zinciri kes, anahtarla kilidi aç.", "how.exit2": "Garaj arabası: yakıt bidonunu doldur, araba anahtarıyla çalıştır, bin.",
  "how.passages": "Gizli geçitler (yalnızca hayatta kalanlar): kiler→bodrum sürünme geçidi, üst kat→bodrum çamaşır bacası (tek yön), çalışma odası kitaplığı→çatı arası.",
  "how.stealth": "Shift = sessiz yürüyüş (yarı hız, ayak sesi yok). Kapılar, eşyalar ve çıkışlar yine de ses çıkarır.",
  "how.hunter": "Avcı: sol tık saldırı, T tuzak. Haritada yalnızca kısa süreli ses işaretleri görürsün.",
  "how.controls": "WASD hareket • Fare bakış • Shift sessiz • E etkileşim • Q bonus • F eşya bırak • T tuzak (avcı) • G işaret çarkı • Tab harita/hedefler • Esc menü (oyun durmaz)",
  // Lobi
  "lobby.title": "Oda", "lobby.code": "Oda Kodu", "lobby.copy": "Kodu Kopyala", "lobby.copyLink": "Davet Bağlantısı", "lobby.copied": "Kopyalandı!", "lobby.players": "Oyuncular",
  "lobby.empty": "Boş koltuk", "lobby.host": "Ev sahibi", "lobby.ready": "Hazır", "lobby.notReady": "Hazır değil", "lobby.setReady": "HAZIRIM", "lobby.unready": "Hazır Değilim",
  "lobby.leave": "Odadan Ayrıl", "lobby.mode": "Mod", "lobby.classic": "Klasik 3v1", "lobby.double": "Çifte Av 2v2", "lobby.select": "Avcı Seçimi", "lobby.random": "Rastgele",
  "lobby.volunteer": "Gönüllü", "lobby.hostPick": "Ev Sahibi Seçer", "lobby.lives": "Can Sayısı", "lobby.settings": "Oda Ayarları", "lobby.hostOnly": "Sadece ev sahibi değiştirebilir.",
  "lobby.privateOnly": "Özel odalara özel", "lobby.volunteerBtn": "Gönüllü Avcı Ol", "lobby.volunteerOn": "Gönüllüsün ✓", "lobby.dummy": "Test Kuklası Ekle", "lobby.dummyHint": "Tek başına denemek için hareketsiz sahte oyuncu (yalnızca özel oda).",
  "lobby.waiting": "4 oyuncu bekleniyor…", "lobby.allReady": "Herkes hazır olunca geri sayım başlar.", "lobby.countdown": "Maç başlıyor", "lobby.pickHint": "Avcı olacak oyuncuya tıkla",
  "lobby.hunterPick": "Avcı", "lobby.public": "Hızlı eşleşme odası", "lobby.private": "Özel oda", "lobby.offline": "bağlantı yok", "lobby.dummyTag": "kukla",
  "lobby.modeInfoClassic": "3 Hayatta Kalan, 1 Avcı. En az 2 hayatta kalan kaçarsa hayatta kalanlar kazanır.",
  "lobby.modeInfoDouble": "2 Hayatta Kalan, 2 Avcı. 1 kaçış yeterli. Avcılar tuzak limitini ve bekleme süresini paylaşır.",
  "lobby.rules": "8 dakika • 15 sn avcı bekleme (baş başlangıç) • Yakalanınca can gider, 15 sn sonra korumalı yeniden doğarsın • Sunucu tüm kararları verir.",
  "lobby.selRandom": "Rastgele: avcı rastgele seçilir; art arda aynı kişi olmamaya çalışılır.", "lobby.selVolunteer": "Gönüllü: gönüllüler arasından seçilir, eksik kalırsa rastgele tamamlanır.", "lobby.selHost": "Ev sahibi: avcıları ev sahibi seçer.",
  "role.survivor": "Hayatta Kalan", "role.hunter": "Avcı", "role.you": "Sen",
  // Oyun
  "game.clickStart": "Oynamak için tıkla", "game.paused": "Menü (oyun duraklamaz!)", "game.resume": "Oyuna Dön", "game.leave": "Maçtan Ayrıl", "game.settings": "Ayarlar",
  "game.onlineNote": "Çevrimiçi maç Esc ile duraklamaz — karakterin hâlâ savunmasız.", "game.youSurvivor": "Hayatta kalansın. Kaç!", "game.youHunter": "Avcısın. Hepsini yakala.",
  "hud.time": "Süre", "hud.headStart": "Avcı kilitli", "hud.headStartHunter": "Hazırlan… hareket edemezsin", "hud.lives": "Can", "hud.objectives": "Hedefler", "hud.inventory": "Envanter", "hud.bonus": "Bonus (Q)",
  "hud.escaped": "Kaçan", "hud.need": "gerekli", "hud.left": "Kalan", "hud.trap": "Tuzak", "hud.trapReady": "Hazır", "hud.trapsActive": "Aktif tuzak", "hud.respawn": "Yeniden doğuyorsun", "hud.respawnIn": "saniye sonra",
  "hud.eliminated": "Elendin", "hud.spectating": "Takım arkadaşını izliyorsun", "hud.spectateHint": "Tıkla / Boşluk: sonraki", "hud.escapedYou": "Kaçtın!", "hud.hidden": "Saklanıyorsun — E ile çık",
  "hud.slowed": "Yavaşladın!", "hud.protected": "Koruma", "hud.frozen": "DONDURULDUN", "hud.blind": "KÖRLEŞTİN", "hud.immune": "Etki bağışıklığı", "hud.hunterMap": "Ses Haritası", "hud.mapNote": "Yalnızca kısa süreli ses işaretleri",
  "hud.objMap": "Ev Planı", "hud.objNote": "Eşya konumları gösterilmez.", "hud.noiseHint": "Turuncu halkalar: duyulan sesin yeri",
  "hud.reconnecting": "Bağlantı yeniden kuruluyor…", "hud.floorAuto": "Oto",
  "obj.used": "kullanıldı", "obj.you": "sende", "obj.team": "takımda", "obj.unknown": "aranıyor", "obj.chain": "Zincir", "obj.chainCut": "kesildi", "obj.locked": "Kilit", "obj.unlocked": "açık",
  "obj.fuel": "Depo", "obj.fueled": "dolu", "obj.engine": "Motor", "obj.running": "çalışıyor", "obj.exits": "Çıkışlar", "obj.door": "Ön Kapı", "obj.car": "Garaj Arabası",
  "floor.B": "Bodrum", "floor.G": "Zemin", "floor.U": "Üst Kat", "floor.A": "Çatı Arası", "floor.garden": "Bahçe",
  "item.frontKey": "Ön Kapı Anahtarı", "item.boltCutters": "Pense", "item.carKey": "Araba Anahtarı", "item.fuelCan": "Yakıt Bidonu", "item.freeze": "Dondurucu", "item.flash": "Flaş",
  "hud.interact": "E", "hud.empty": "boş",
  // Ping
  "ping.item": "Eşya buldum", "ping.help": "Yardım!", "ping.exit": "Bu çıkış", "ping.danger": "Tehlike!", "ping.wheel": "İşaret Çarkı", "ping.wheelHint": "G'yi basılı tut, fareyle yön seç, bırak • veya 1-4",
  // Yönler / altyazılar
  "dir.left": "sol", "dir.right": "sağ", "dir.front": "ön", "dir.back": "arka",
  "cap.step": "Ayak sesi", "cap.door": "Kapı", "cap.door_creak": "Gıcırdayan kapı", "cap.creak": "Gıcırdayan zemin", "cap.chain": "Zincir sesi", "cap.unlock": "Kilit sesi", "cap.engine": "Motor sesi",
  "cap.trap_snap": "Tuzak kapandı", "cap.drop": "Eşya düştü", "cap.chute": "Çamaşır bacası", "cap.bookshelf": "Kitaplık kayıyor", "cap.crawl": "Sürünme sesi", "cap.catch": "Yakalandı!", "cap.freeze": "Dondurma",
  "cap.flash": "Flaş", "cap.disarm": "Tuzak etkisizleştiriliyor", "cap.step_glass": "Kırık cam", "cap.step_gravel": "Çakıl", "cap.fuel": "Yakıt dolumu", "cap.hit": "Saldırı",
  // İstemciye giden sunucu metinleri
  "prompt.pickup.frontKey": "Ön kapı anahtarını al", "prompt.pickup.boltCutters": "Pense al", "prompt.pickup.carKey": "Araba anahtarını al", "prompt.pickup.fuelCan": "Yakıt bidonunu al",
  "prompt.pickup.freeze": "Dondurucuyu al", "prompt.pickup.flash": "Flaşı al", "prompt.invFull": "Envanter dolu", "prompt.trap.disarm": "Tuzağı etkisizleştir (3 sn)",
  "prompt.front.cut": "Zinciri kes (gürültülü)", "prompt.front.needCutters": "Zincirli kapı — pense lazım", "prompt.front.unlock": "Kilidi aç", "prompt.front.needKey": "Kilitli — anahtar lazım",
  "prompt.car.fuel": "Arabaya yakıt doldur", "prompt.car.needFuel": "Yakıt bidonu lazım", "prompt.car.start": "Arabayı çalıştır (gürültülü)", "prompt.car.needKey": "Araba anahtarı lazım", "prompt.car.enter": "Arabaya bin",
  "prompt.passage.crawl": "Dar geçide gir", "prompt.passage.chute": "Çamaşır bacasına atla", "prompt.passage.shelf": "Gizli kitaplık geçidi",
  "prompt.hide.enter": "Saklan", "prompt.hide.leave": "Saklanma yerinden çık", "prompt.hide.check": "Kontrol et / aç", "prompt.door.open": "Kapıyı aç", "prompt.door.close": "Kapıyı kapat",
  "act.cut": "Zincir kesiliyor…", "act.unlock": "Kilit açılıyor…", "act.fuel": "Yakıt dolduruluyor…", "act.start": "Motor çalıştırılıyor…", "act.disarm": "Tuzak etkisizleştiriliyor…", "act.hideIn": "Saklanıyorsun…",
  "act.hideOut": "Çıkıyorsun…", "act.travel": "Geçitte ilerliyorsun…",
  "toast.invFull": "Envanter dolu.", "toast.needCutters": "Zinciri kesmek için pense gerek.", "toast.needKey": "Kapı kilitli. Anahtar gerek.", "toast.needFuel": "Önce yakıt bidonu bul.", "toast.needCarKey": "Araba anahtarı gerek.",
  "toast.chainCut": "Zincir kesildi! Gürültü çıktı.", "toast.frontOpen": "Ön kapı açıldı — koş!", "toast.fueled": "Depo dolu.", "toast.carStarted": "Motor çalıştı! Arabaya bin.", "toast.disarmed": "Tuzak etkisizleşti.",
  "toast.hideTaken": "Orası dolu.", "toast.hideEmpty": "Boş.", "toast.doorBlocked": "Kapının önünde biri var.", "toast.nothingToDrop": "Bırakılacak eşya yok.", "toast.eliminated": "Elendin.", "toast.caughtSomeone": "Yakaladın!",
  "toast.noBonus": "Bonus eşyan yok.", "toast.noTarget": "Hedef yok (menzil/görüş hattı).", "toast.immune": "Avcı şu an etkilenemez (bağışıklık).", "toast.freezeHit": "Avcı donduruldu!", "toast.flashHit": "Avcı körleşti!",
  "toast.trapCooldown": "Tuzak beklemede (ortak 20 sn).", "toast.trapLimit": "En fazla 3 aktif tuzak.", "toast.trapInvalid.floor": "Burada tuzak kurulamaz.", "toast.trapInvalid.blocked": "Engel var.", "toast.trapInvalid.stairs": "Merdivene kurulamaz.",
  "toast.trapInvalid.spawn": "Doğma noktasına kurulamaz.", "toast.trapInvalid.exit": "Çıkışa kurulamaz.", "toast.trapInvalid.passage": "Geçit ağzına kurulamaz.", "toast.trapInvalid.near": "Başka bir tuzağa çok yakın.",
  "err.noRoom": "Böyle bir oda yok.", "err.inProgress": "Maç başladı, katılamazsın.", "err.roomFull": "Oda dolu.", "err.lost": "Bağlantı koptu. Sayfayı yenile.",
  // Sonuç
  "res.title": "Maç Bitti", "res.win.survivor": "HAYATTA KALANLAR KAZANDI", "res.win.hunter": "AVCILAR KAZANDI", "res.r.escaped": "Yeterli sayıda kişi kaçtı.", "res.r.eliminated": "Tüm hayatta kalanlar elendi.", "res.r.time": "Süre doldu.",
  "res.name": "Oyuncu", "res.role": "Rol", "res.status": "Durum", "res.lives": "Can", "res.catches": "Yakalama", "res.s.escaped": "Kaçtı", "res.s.eliminated": "Elendi", "res.s.alive": "Hayatta", "res.s.hunter": "—",
  "res.rematch": "Rövanş (Lobiye Dön)", "res.menu": "Ana Menü",
  // Ayarlar
  "set.title": "Ayarlar", "set.quality": "Grafik Kalitesi", "set.low": "Düşük", "set.medium": "Orta", "set.high": "Yüksek", "set.qualityNote": "Grafik kalitesi bir sonraki maçta uygulanır.", "set.sens": "Fare Hassasiyeti", "set.fov": "Görüş Açısı (FOV)",
  "set.master": "Ana Ses", "set.music": "Müzik", "set.sfx": "Efektler", "set.amb": "Ortam", "set.reduceMotion": "Hareketi azalt (kamera sallanması)", "set.reduceFx": "Ekran efektlerini azalt (körlük, flaş)", "set.captions": "Ses altyazıları", "set.lang": "Dil: Türkçe",
  "set.close": "Tamam",
  // Odalar
  "room.kitchen": "Mutfak", "room.nookG": "Servis Merd.", "room.pantry": "Kiler", "room.laundry": "Çamaşırhane", "room.hallway": "Koridor", "room.dining": "Yemek Odası", "room.study": "Çalışma Odası", "room.garage": "Garaj",
  "room.hall": "Giriş Holü", "room.living": "Oturma Odası", "room.bed1": "Yatak Odası 1", "room.bed2": "Yatak Odası 2", "room.bed3": "Yatak Odası 3", "room.landing": "Sahanlık", "room.bath": "Banyo", "room.nookU": "Servis",
  "room.attic": "Çatı Arası", "room.storage": "Depo", "room.boiler": "Kazan Dairesi", "room.workshop": "Atölye", "room.bcorr": "Bodrum Koridoru", "room.shed": "Bahçe Kulübesi",
};
export const STRINGS: Record<Lang, Record<string, string>> = { tr, en: {} };
export function t(key: string, vars?: Record<string, string | number>): string {
  let s = STRINGS[LANG][key] ?? STRINGS.tr[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}
