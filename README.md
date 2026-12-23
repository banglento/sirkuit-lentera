# 🏮 Sirkuit Lentera

[![make.fun](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/banglento/sirkuit-lentera/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/banglento/sirkuit-lentera/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

Balap kart 8 pembalap di festival lentera senja. Satu sirkuit loop penuh
karakter — trek lurus start di bawah gapura lentera, hairpin di atas dengan
jalan pintas tanah, S-curve, dan jembatan lentera sempit di atas danau —
dikelilingi tenda festival, tribun penonton, pohon, dan ratusan lentera
bercahaya. Drift untuk mini-turbo, rebut kotak item, dan finis 3 lap duluan
untuk naik podium juara.

Game statis murni: HTML + JavaScript ES module + canvas, tanpa library,
tanpa aset eksternal, tanpa satu pun request jaringan. Semua gambar digambar
prosedural, semua suara disintesis WebAudio.

## Cara main

| Tombol | Aksi |
| --- | --- |
| **WASD / Tombol panah** | Gas, rem/mundur, belok |
| **Shift / Spasi** (sambil belok) | Drift — lepas untuk mini-turbo (2 tingkat) |
| **E / Klik mouse** | Pakai item |
| **P / Esc** | Jeda |
| **R** | Ulang balapan |
| **M** | Matikan/nyalakan suara |
| **Enter / Klik** | Mulai, balapan lagi, pilih warna kart di layar judul |

Ambil **kotak `?`** di lintasan untuk item acak. Semakin belakang posisimu,
semakin kuat item yang kamu dapat — comeback selalu mungkin:

- 🔥 **Boost Lentera** — semburan api, ngebut sesaat
- 🎆 **Kembang Api** — roket lurus; yang kena berputar sekali
- 🥥 **Minyak Kelapa** — tumpahan licin ditinggal di belakang
- 🛡️ **Perisai Lentera** — gelembung cahaya penangkis satu serangan
- ⭐ **Bintang Senja** — kebal + cepat; senggolanmu memutar lawan

Tips: pad panah biru memberi boost gratis, rumput dan air danau memperlambat
banget, dan apron tanah di dalam hairpin atas adalah jalan pintas yang licin
tapi lebih cepat kalau kamu berani memotong dengan boost.

## Fitur

- **8 pembalap** (kamu + 7 AI bernama dan berwarna beda: Sinta, Bimo, Rara,
  Damar, Laras, Gilang, Tania) dengan AI racing-line, pengereman per
  tikungan, penghindaran tumpahan minyak, pemakaian item taktis, dan
  rubber-band ringan supaya rombongan tetap jujur.
- **Fisika arcade**: grip, drift dengan asap + bekas ban, mini-turbo dua
  tingkat, pantulan pagar/rel jembatan, tabrakan antar kart, permukaan
  aspal/tanah/rumput/air dengan kecepatan maksimum berbeda.
- **HUD lengkap**: posisi besar, lap 1–3, timer + lap terbaik, klasemen
  langsung dengan ikon item lawan, minimap dengan titik semua kart,
  speedometer, dan slot item dengan animasi undian.
- **Alur balapan penuh**: layar judul + pilih warna kart, grid start,
  countdown 3-2-1-GO, pesan lap terakhir, podium 3 besar + tabel hasil
  akhir dan tombol balapan lagi.
- **Audio sintetis**: mesin mengikuti kecepatan, desis drift, jingle item,
  ledakan kembang api, dan loop musik pentatonik pelan. Tanpa file audio.
- **Deterministik per seed**: `?seed=N` mengunci dekorasi, urutan grid, dan
  undian item. `?shot=start|play|item|end` menyiapkan scene screenshot,
  `?autotest=1` menjalankan balapan penuh AI dan menulis hasil ke
  `window.__autotest`.

## Struktur kode

```
game/index.html        halaman + canvas 1280×720
game/src/main.js       boot, state machine, simulasi balapan, kamera
game/src/track.js      geometri sirkuit (spline, jembatan, jalan pintas, dekor)
game/src/kart.js       fisika kart, drift, AI pembalap
game/src/items.js      kotak item, undian berbobot posisi, 5 item festival
game/src/render.js     lukisan dunia statis, kart, partikel, ikon item
game/src/hud.js        HUD, layar judul, countdown, podium
game/src/audio.js      WebAudio: mesin, efek, musik
game/src/input.js      keyboard + mouse
game/src/rng.js        RNG terseed + helper
```

## Jalankan lokal

```sh
node serve.ts
# buka http://localhost:8080
```

Atau server statis apa pun dari folder `game/`. Butuh Node 22+ hanya untuk
`serve.ts` dan program penyerahan `main.ts`:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Lisensi

MIT — lihat [LICENSE](LICENSE).
