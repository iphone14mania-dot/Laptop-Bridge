# Tutorial: Nyambungin FreeMilk ke Laptop (Windows)

Baca dari atas ke bawah, kerjainnya pelan-pelan. Semua langkah cuma sekali — habis ini
server-nya tinggal dinyalain tiap mau dipakai.

**Yang bakal terjadi:** di laptop dijalankan satu server kecil, lalu Tailscale
nge-expose server itu ke internet dengan alamat rahasia. Dari sana, asisten di HP
bisa nulis kode, nyuruh laptop jalanin perintah (npm, ffmpeg, render video), dan ambil
hasilnya. Koneksi dilindungi token — cuma orang yang punya token yang bisa masuk.

---

## Langkah 1 — Install Tailscale

1. Buka <https://tailscale.com/download/windows> dan download installernya.
2. Install, buka, klik **Log in**, sign in pakai akun Google/GitHub/Microsoft.
3. Biarkan tetap jalan (ikon Tailscale ada di pojok kanan bawah, deket jam).

## Langkah 2 — Install Node.js

1. Buka <https://nodejs.org>, download versi **LTS**, install sampai selesai
   ( semua next-next, default aja ).
2. Buka **PowerShell** (tekan Start, ketik `powershell`, Enter), ketik:
   ```
   node --version
   ```
   Harus muncul angka kayak `v22.x.x`. Kalau "not recognized", restart laptop dulu.

## Langkah 3 — (untuk render video) Install FFmpeg

Dipakai buat menggabungkan frame jadi video. Boleh juga di-skip dulu, diinstall belakangan.

Di PowerShell:
```
winget install Gyan.FFmpeg
```
lalu tutup dan buka lagi PowerShell-nya.

## Langkah 4 — Ambil file `laptop-server.mjs`

File-nya ada di repo ini: buka `laptop-server.mjs` di GitHub, klik tombol
**Download raw file** (ikon panah bawah di kanan atas preview file), simpan ke
folder **Downloads**.

## Langkah 5 — Jalankan server

Di PowerShell:
```
node "$env:USERPROFILE\Downloads\laptop-server.mjs"
```

- Kalau Windows nanya izin firewall, klik **Allow access**.
- Terminal bakal nge-print:
  - sebuah alamat **https://nama-mu.ts.net**
  - sebuah **token** (deretan angka-huruf panjang)
- **Screenshot / foto kedua itu**, terus kirim ke orang yang minta (yang bikin
  tutorial ini). Jangan di-share ke orang lain.

Jendela PowerShell-nya **jangan ditutup** selagi dipakai — servernya mati kalau
jendelanya ditutup. Biar praktis, minimize aja.

Kalau mau nyalain lagi nanti: buka PowerShell, ulangi perintah di Langkah 5.

## Selesai — balik ke yang nunggu

Setelah URL `ts.net` dan token dikirim, sisanya dikerjain dari HP: nulis animasinya,
nurunin kode ke laptop, render di laptop, ambil videonya.

---

## Masalah yang sering muncul

| Gejala | Fix |
| --- | --- |
| `tailscale` is not recognized | Tailscale belum ke-daftar di PATH: reinstall Tailscale, atau tambahin `C:\Program Files\Tailscale` ke PATH |
| `node` is not recognized | Node belum ke-install / baru selesai install: restart laptop |
| funnel-nya gagal "funnel node not found" | Buka aplikasi Tailscale, pastikan udah sign in, tutup PowerShell, buka lagi, ulangi Langkah 5 |
| URL tokennya salah ketik | Token itu harus persis sama, salah satu karakter aja udah ditolak |
| Laptop tidur / ter-kunci lama | Render ke-interupsi. Ubah Settings → Power jadi **never sleep** selagi render |
