# Backend REST API — Sistem Pencatatan Penelitian, Publikasi Karya, dan HKI

Backend REST API produksi berbasis **Node.js + Express.js + TypeScript + Prisma ORM + PostgreSQL + Multer + Zod** yang mengadopsi standar **SISTER Kemdikbudristek** dan mekanisme kepemilikan/kolaborasi **UCL**, lengkap dengan **Postman Collection v2.1 & Environment** siap pakai.

---

## 1. Fitur Utama & Arsitektur 5 Role Murni

| Role | Hak Akses Modul Penelitian | Hak Akses Publikasi Karya & HKI | Hak Review & Administrasi |
| :--- | :--- | :--- | :--- |
| **Mahasiswa** | **Read-Only (`403` untuk mutasi):** Hanya melihat penelitian tempat ia tercantum sebagai anggota internal (`is_owner = false`). | Boleh membuat baru; melihat karya yang diikuti; edit/kelola dokumen/hapus **hanya jika** ia **Pembuat** atau **Corresponding Author** dan `status !== 1`. | Melihat status & riwayat review karyanya. |
| **Dosen** | Boleh membuat baru; melihat yang diikuti; edit/kelola dokumen/hapus **hanya jika** ia **Pembuat** atau **Ketua Penelitian** dan `status !== 1`. | Boleh membuat baru; melihat yang diikuti; edit/kelola dokumen/hapus **hanya jika** ia **Pembuat** atau **Corresponding Author** dan `status !== 1`. | Melihat status & catatan review pada karyanya. |
| **Reviewer** | Melihat seluruh unggahan Penelitian Dosen beserta dokumennya. | Melihat seluruh unggahan Publikasi Karya & HKI dari Dosen & Mahasiswa. | Memberi komentar/skor review, **Approve (`status = 1`)**, & **Reject (`status = 2`)**. *(Ditambahkan melalui pembuatan akun user baru ber-role `Reviewer` oleh Admin)*. |
| **LPPM** | Melihat seluruh unggahan Penelitian Dosen beserta dokumennya. | Melihat seluruh unggahan Publikasi Karya & HKI dari Dosen & Mahasiswa. | Memberi komentar/skor review, **Approve (`status = 1`)**, & **Reject (`status = 2`)**. |
| **Admin** | Akses supervisi & kelola penuh seperti UCL. | Akses supervisi & kelola penuh seperti UCL. | Kelola seluruh akun user (termasuk menambah akun `Reviewer`), Master Fakultas & Prodi, Master Kategori Capaian, Kategori Poin, & validasi penuh. |

### Keunggulan Arsitektur Database (21 Tabel Prisma ORM)
- **Master Fakultas & Program Studi Dinamis (`master_fakultas` 1:N `master_prodi` 1:N `tb_data_pribadi`):** Menjamin konsistensi nama Prodi & Fakultas pada profil pengguna melalui relasi `prodi_id` (opsional untuk akun Reviewer eksternal/Admin/LPPM).
- **Master Kategori Capaian Dinamis (`master_kategori_capaian`):** Digunakan oleh modul **Publikasi Karya** dan **HKI** melalui `kategori_capaian_id` dengan dukungan filter `modul` (`PUBLIKASI`, `HKI`, atau `SEMUA`).
- **Reviewer Murni sebagai Role:** Tidak ada pencampuran status `is_reviewer` pada akun Dosen; setiap Reviewer didaftarkan sebagai akun tersendiri dengan `role = Reviewer` oleh Admin (`POST /api/admin/users`).
- **Distribusi & Penarikan Poin Atomik (`prisma.$transaction`):** Saat pengajuan di-Approve (`status = 1`), poin otomatis ditambahkan ke `point_penelitian` seluruh `user_id` internal unik, ditolak `400` bila di-approve ganda, dan ditarik otomatis (minimal `0`) bila dibatalkan/di-reject kembali atau dihapus.

---

## 2. Endpoint Master Baru

- **Master Fakultas:** `GET / POST / PUT /:id / DELETE /:id` pada `/api/master/fakultas`
- **Master Program Studi:** `GET (?fakultas_id=...) / POST / PUT /:id / DELETE /:id` pada `/api/master/prodi`
- **Master Kategori Capaian:** `GET (?modul=PUBLIKASI|HKI|SEMUA) / POST / PUT /:id / DELETE /:id` pada `/api/master/kategori-capaian` *(tersedia juga pada alias `/api/kategori/capaian`)*

---

## 3. Daftar 7 Akun Demo (Hasil Seed — UUID v4 Acak)

Seluruh akun demo menggunakan password: **`Password123!`**

| No | Email | Role | Prodi & Fakultas | Keterangan Pengujian |
| :-: | :--- | :--- | :--- | :--- |
| 1 | `admin@kampus.ac.id` | `Admin` | - | Kelola user, master data, & supervisi penuh |
| 2 | `lppm@kampus.ac.id` | `LPPM` | - | Review & Approve/Reject semua pengajuan |
| 3 | `reviewer.eksternal@mitra.or.id` | `Reviewer` | - (BRIN) | Reviewer independen (tugas setara LPPM) |
| 4 | `dosen1@kampus.ac.id` | `Dosen` | S1 Teknik Informatika (FTI) | Pembuat / Ketua Penelitian |
| 5 | `dosen2@kampus.ac.id` | `Dosen` | S1 Sistem Informasi (FTI) | Anggota Penelitian / Corresponding Author |
| 6 | `mhs1@kampus.ac.id` | `Mahasiswa` | S1 Teknik Informatika (FTI) | Anggota Penelitian (Read-Only) & Pengusul HKI |
| 7 | `mhs2@kampus.ac.id` | `Mahasiswa` | S1 Teknik Informatika (FTI) | Anggota Penulis Biasa (untuk uji negatif `403`) |

---

## 4. Perintah Menjalankan & Pengujian

```bash
# Migrasi & seed data
npx prisma migrate deploy
npm run prisma:seed

# Jalankan server development (http://localhost:5000)
npm run dev

# Cek kompilasi TypeScript & pengujian End-to-End
npm run typecheck
npm run test:e2e
```
