# SIMPRO

SIMPRO (Sistem Informasi Manajemen Program Studi) adalah aplikasi web internal untuk memusatkan 14 modul operasional program studi dalam satu sistem terpadu.

## Menjalankan Aplikasi

### Pengembangan lokal tanpa login

Setelah `git pull`, jalankan perintah berikut dari direktori proyek. Jika frontend sedang berjalan, hentikan dulu dengan `Ctrl+C` agar proses baru memuat konfigurasi terbaru.

```powershell
npm install
if (!(Test-Path frontend/.env.local)) { Copy-Item frontend/.env.example frontend/.env.local }
npm run dev
```

if (!(Test-Path frontend/.env.local)) { Copy-Item frontend/.env.example frontend/.env.local }

Buka [dashboard lokal](http://localhost:3000/dashboard). Dashboard langsung menampilkan peran Kaprodi, termasuk saat API Go mati. Anda dapat mengganti peran melalui menu dashboard. Pilihan tersimpan saat tab yang sama dimuat ulang.

Konfigurasi tim tersimpan di `frontend/.env.development` dan otomatis dimuat oleh Next.js saat frontend berjalan dalam mode pengembangan. Jika login masih muncul di localhost, periksa apakah `NEXT_PUBLIC_DEV_SKIP_LOGIN=false` pernah disetel di terminal, `frontend/.env.development.local`, atau `frontend/.env.local`. Hapus pengaturan tersebut dan jalankan ulang frontend untuk memakai konfigurasi tim.

Mode ini berlaku saat menjalankan `next dev` melalui `localhost`, `127.0.0.1`, atau `[::1]`. Halaman dengan data contoh dapat digunakan secara lokal. Operasi yang membaca atau menyimpan data melalui endpoint terproteksi memerlukan API aktif dan sesi login. Build produksi selalu menggunakan autentikasi.

### Mengaktifkan kembali login untuk pengujian

1. Tambahkan atau ubah baris `NEXT_PUBLIC_DEV_SKIP_LOGIN=false` di `frontend/.env.local`. Buat file tersebut jika belum ada.
2. Siapkan Go 1.25 atau lebih baru. Dari root proyek, jalankan API di terminal terpisah.

   ```powershell
   if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
   npm run dev:backend
   ```

   Jika terminal tidak menemukan `go`, isi `SIMPRO_GO_EXE` di `backend/.env` dengan path lengkap ke executable Go, lalu jalankan ulang API. Periksa [status API lokal](http://localhost:8080/api/v1/health).

3. Hentikan frontend dengan `Ctrl+C`, lalu jalankan kembali `npm run dev --workspace frontend`. Buka dashboard di jendela privat baru untuk melihat formulir login dan masuk dengan [akun demo lokal](backend/README.md#akun-demo-lokal).

Untuk kembali memakai konfigurasi tim, hapus baris `NEXT_PUBLIC_DEV_SKIP_LOGIN` dari `frontend/.env.local` dan jalankan ulang frontend.

### Jika muncul pesan `Cannot find module` saat menjalankan `npm run dev`

Jika pesan error menyebut `frontend/node_modules/next/dist/bin/next`, skrip gabungan mencari Next.js di lokasi tersebut. Pada instalasi npm workspace, Next.js dapat terpasang di `node_modules` pada root proyek. Jalankan `npm run dev --workspace frontend` dari root agar npm menemukan executable yang terpasang. Jika fitur yang digunakan memerlukan API, jalankan `npm run dev:backend` di terminal kedua sesuai panduan di atas.

## Catatan audit

Pada audit read-only sebelumnya, 90 dari 90 tes frontend lulus dan pemeriksaan TypeScript selesai tanpa error. Pengujian dan pemeriksaan statis backend dengan `go test` dan `go vet` belum berjalan saat audit karena executable Go belum tersedia di lingkungan pemeriksaan. Temuan otorisasi, kebijakan akses database (RLS), dan kesesuaian data antara frontend dan backend masih memerlukan tindak lanjut.

## Perintah Tersedia

- `npm run dev --workspace frontend` - menjalankan frontend Next.js dari root proyek.
- `npm run dev` - menjalankan skrip gabungan backend dan frontend. Skrip ini mengharapkan Next.js terpasang di dalam direktori frontend.
- `npm run dev:backend` - menjalankan API Go.
- `npm run lint` - memeriksa kode dengan ESLint.
- `npm run build` - membuat build produksi.
- `npm run start --prefix frontend` - menjalankan build frontend yang sudah dibuat.

