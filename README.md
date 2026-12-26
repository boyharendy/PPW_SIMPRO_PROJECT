# SIMPRO

SIMPRO (Sistem Informasi Manajemen Program Studi) adalah aplikasi web internal untuk memusatkan 14 modul operasional program studi dalam satu sistem terpadu.

## Menjalankan Aplikasi

### Pengembangan lokal

Setelah `git pull`, jalankan perintah berikut dari direktori proyek. Jika server sedang berjalan, hentikan dulu dengan `Ctrl+C`.

```powershell
npm install
if (!(Test-Path frontend/.env.local)) { Copy-Item frontend/.env.example frontend/.env.local }
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
npm run dev
```

Buka [halaman login lokal](http://localhost:3000/login). Masuk dengan username dan kata sandi dari Supabase Auth, atau dengan [akun lokal](backend/README.md#akun-lokal) bila `SIMPRO_LOCAL_STORE=memory`.

Akun dengan beberapa peran tidak perlu berganti peran: menu semua perannya langsung tampil, dan sistem memilih sendiri peran yang sesuai untuk tiap halaman dan tindakan.

Jika terminal tidak menemukan `go`, isi `SIMPRO_GO_EXE` di `backend/.env` dengan path lengkap ke executable Go. Status API dapat diperiksa di [alamat ini](http://localhost:8080/api/v1/health).

### Membuat akun login

Jalankan perintah berikut, ketik username, lalu ikuti pertanyaannya. Username yang belum ada akan dibuatkan akun baru sebagai Admin Prodi, Dosen, atau Mahasiswa, dan tidak bisa diubah lagi setelah dibuat. Untuk profil yang sudah ada tetapi belum punya login, ketik emailnya. Peran lainnya ditetapkan Admin Prodi di menu Penetapan Peran. Perintah yang sama dipakai untuk mengganti kata sandi yang lupa.

```powershell
npm run akun:login
```

Perintah ini menulis ke Supabase yang diisi di `backend/.env`, yang dipakai bersama seluruh tim.

### Mengaktifkan kode ganti kata sandi lewat Gmail

Di halaman Profil, pengguna mengaitkan Gmail miliknya. Setelah itu kata sandi hanya bisa diganti dengan kode yang dikirim ke Gmail tersebut. Server memerlukan satu akun Gmail sebagai pengirim:

1. Aktifkan Verifikasi 2 Langkah pada akun Gmail pengirim.
2. Buat sandi aplikasi di <https://myaccount.google.com/apppasswords>.
3. Isi `SMTP_USER` (alamat Gmail pengirim) dan `SMTP_PASSWORD` (sandi aplikasi 16 huruf) di `backend/.env`, lalu mulai ulang server.

Selama keduanya kosong, login tetap berjalan tetapi Gmail belum bisa dikaitkan.

### Jika muncul pesan `Cannot find module` saat menjalankan `npm run dev`

Dependensi belum terpasang atau pemasangannya terputus. Jalankan `npm install` dari root proyek, lalu ulangi `npm run dev`. Skrip gabungan menemukan Next.js di `node_modules` pada root maupun di dalam direktori frontend.

## Catatan audit

Pada audit read-only sebelumnya, 90 dari 90 tes frontend lulus dan pemeriksaan TypeScript selesai tanpa error. Pengujian dan pemeriksaan statis backend dengan `go test` dan `go vet` belum berjalan saat audit karena executable Go belum tersedia di lingkungan pemeriksaan. Temuan otorisasi, kebijakan akses database (RLS), dan kesesuaian data antara frontend dan backend masih memerlukan tindak lanjut.

## Perintah Tersedia

- `npm run dev --workspace frontend` - menjalankan frontend Next.js dari root proyek.
- `npm run dev` - menjalankan skrip gabungan backend dan frontend.
- `npm run dev:backend` - menjalankan API Go.
- `npm run akun:login` - membuat akun login atau mengganti kata sandinya.
- `npm run lint` - memeriksa kode dengan ESLint.
- `npm run build` - membuat build produksi.
- `npm run start --prefix frontend` - menjalankan build frontend yang sudah dibuat.

