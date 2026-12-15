-- CreateEnum
CREATE TYPE "Role" AS ENUM ('Admin', 'LPPM', 'Reviewer', 'Dosen', 'Mahasiswa');

-- CreateEnum
CREATE TYPE "JenisKelamin" AS ENUM ('Laki_laki', 'Perempuan');

-- CreateEnum
CREATE TYPE "TargetModulReview" AS ENUM ('PENELITIAN', 'PUBLIKASI', 'HKI');

-- CreateEnum
CREATE TYPE "KeputusanReview" AS ENUM ('KOMENTAR', 'APPROVE', 'REJECT');

-- CreateTable
CREATE TABLE "tb_users" (
    "user_id" UUID NOT NULL,
    "email" VARCHAR(150) NOT NULL,
    "password" VARCHAR(255) NOT NULL,
    "role" "Role" NOT NULL,
    "is_reviewer" BOOLEAN NOT NULL DEFAULT false,
    "nidn" VARCHAR(30),
    "npm" VARCHAR(30),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "tb_users_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "tb_data_pribadi" (
    "dp_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "nama_lengkap" VARCHAR(150) NOT NULL,
    "jenkel" "JenisKelamin",
    "nik" VARCHAR(20),
    "nip" VARCHAR(30),
    "no_hp" VARCHAR(25),
    "instansi" VARCHAR(200),
    "prodi" VARCHAR(100),
    "jabatan_fungsional" VARCHAR(100),
    "point_penelitian" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tb_data_pribadi_pkey" PRIMARY KEY ("dp_id")
);

-- CreateTable
CREATE TABLE "kolab_external" (
    "ext_id" UUID NOT NULL,
    "nama" VARCHAR(150) NOT NULL,
    "negara" VARCHAR(100) NOT NULL,
    "instansi" VARCHAR(200),
    "jenkel" "JenisKelamin",
    "nik" VARCHAR(30),
    "email" VARCHAR(150),
    "no_hp" VARCHAR(30),
    "alamat" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "kolab_external_pkey" PRIMARY KEY ("ext_id")
);

-- CreateTable
CREATE TABLE "kelompok_bidang" (
    "id" SERIAL NOT NULL,
    "nama" VARCHAR(150) NOT NULL,
    "is_iptek" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "kelompok_bidang_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "skim_kegiatan" (
    "id" SERIAL NOT NULL,
    "nama" VARCHAR(150) NOT NULL,
    "keterangan" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "skim_kegiatan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jenis_dokumen" (
    "id" SERIAL NOT NULL,
    "nama" VARCHAR(150) NOT NULL,
    "keterangan" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "jenis_dokumen_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kategori_publikasi" (
    "id" UUID NOT NULL,
    "kode" VARCHAR(30) NOT NULL,
    "nama_kategori" VARCHAR(100) NOT NULL,
    "tingkatan" VARCHAR(100) NOT NULL,
    "point" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "kategori_publikasi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kategori_hki" (
    "id" UUID NOT NULL,
    "kode" VARCHAR(30) NOT NULL,
    "nama_kategori" VARCHAR(100) NOT NULL,
    "point" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "kategori_hki_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tb_penelitian" (
    "penelitian_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kelompok_bidang_id" INTEGER,
    "skim_id" INTEGER,
    "judul_kegiatan" VARCHAR(500) NOT NULL,
    "lokasi_kegiatan" VARCHAR(255) NOT NULL,
    "tahun_usulan" INTEGER NOT NULL,
    "tahun_kegiatan" INTEGER NOT NULL,
    "tahun_pelaksanaan" INTEGER NOT NULL,
    "tahun_pelaksanaan_ke" INTEGER NOT NULL DEFAULT 1,
    "lama_kegiatan" VARCHAR(50) NOT NULL,
    "dana_dikti" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "dana_perguruan_tinggi" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "dana_institusi_lain" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "no_sk_penugasan" VARCHAR(150),
    "tgl_sk_penugasan" DATE,
    "point" INTEGER NOT NULL DEFAULT 0,
    "status" INTEGER NOT NULL DEFAULT 0,
    "catatan_verifikasi" TEXT,
    "verified_by_id" UUID,
    "verified_at" TIMESTAMP(3),
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "tb_penelitian_pkey" PRIMARY KEY ("penelitian_id")
);

-- CreateTable
CREATE TABLE "anggota_penelitian" (
    "anggota_id" UUID NOT NULL,
    "penelitian_id" UUID NOT NULL,
    "user_id" UUID,
    "ext_id" UUID,
    "peran" VARCHAR(50) NOT NULL,
    "status" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "anggota_penelitian_pkey" PRIMARY KEY ("anggota_id")
);

-- CreateTable
CREATE TABLE "dokumen_penelitian" (
    "dokumen_id" UUID NOT NULL,
    "penelitian_id" UUID NOT NULL,
    "jenis_dokumen_id" INTEGER,
    "nama_dok" VARCHAR(255) NOT NULL,
    "keterangan" TEXT,
    "tautan_dok" TEXT,
    "file" VARCHAR(255),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dokumen_penelitian_pkey" PRIMARY KEY ("dokumen_id")
);

-- CreateTable
CREATE TABLE "tb_publikasi_karya" (
    "publikasi_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kategori_id" UUID NOT NULL,
    "penelitian_id" UUID,
    "jenis" VARCHAR(100) NOT NULL,
    "kategori_capain" VARCHAR(100),
    "judul_artikel" VARCHAR(500) NOT NULL,
    "nama_jurnal" VARCHAR(255) NOT NULL,
    "tautan_jurnal" TEXT,
    "tgl_terbit" DATE,
    "volume" VARCHAR(50),
    "nomor" VARCHAR(50),
    "halaman" VARCHAR(50),
    "jumlah_halaman" INTEGER,
    "penerbit" VARCHAR(200),
    "doi" VARCHAR(255),
    "issn" VARCHAR(50),
    "e_issn" VARCHAR(50),
    "isbn" VARCHAR(50),
    "tautan_eksternal" TEXT,
    "keterangan" TEXT,
    "status" INTEGER NOT NULL DEFAULT 0,
    "catatan_verifikasi" TEXT,
    "verified_by_id" UUID,
    "verified_at" TIMESTAMP(3),
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "tb_publikasi_karya_pkey" PRIMARY KEY ("publikasi_id")
);

-- CreateTable
CREATE TABLE "penulis_publikasi" (
    "penulis_id" UUID NOT NULL,
    "publikasi_id" UUID NOT NULL,
    "user_id" UUID,
    "ext_id" UUID,
    "urutan" INTEGER NOT NULL DEFAULT 1,
    "afiliasi" TEXT,
    "peran" VARCHAR(50) NOT NULL DEFAULT 'Penulis',
    "correspond" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "penulis_publikasi_pkey" PRIMARY KEY ("penulis_id")
);

-- CreateTable
CREATE TABLE "dokumen_publikasi" (
    "dokumen_id" UUID NOT NULL,
    "publikasi_id" UUID NOT NULL,
    "jenis_dokumen_id" INTEGER,
    "nama_dok" VARCHAR(255) NOT NULL,
    "keterangan_dok" TEXT,
    "tautan_dok" TEXT,
    "file" VARCHAR(255),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dokumen_publikasi_pkey" PRIMARY KEY ("dokumen_id")
);

-- CreateTable
CREATE TABLE "tb_hki" (
    "hki_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kategori_id" UUID NOT NULL,
    "penelitian_id" UUID,
    "jenis_hki" VARCHAR(150) NOT NULL,
    "kategori_capain" VARCHAR(100),
    "judul_hki" VARCHAR(500) NOT NULL,
    "tgl_terbit_hki" DATE,
    "nomor_paten" VARCHAR(100),
    "pemberi_paten" VARCHAR(150),
    "penerbit" VARCHAR(200),
    "isbn" VARCHAR(50),
    "jumlah_halaman" INTEGER,
    "tautan_eksternal" TEXT,
    "keterangan" TEXT,
    "status" INTEGER NOT NULL DEFAULT 0,
    "catatan_verifikasi" TEXT,
    "verified_by_id" UUID,
    "verified_at" TIMESTAMP(3),
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "tb_hki_pkey" PRIMARY KEY ("hki_id")
);

-- CreateTable
CREATE TABLE "penulis_hki" (
    "penulis_id" UUID NOT NULL,
    "hki_id" UUID NOT NULL,
    "user_id" UUID,
    "ext_id" UUID,
    "urutan" INTEGER NOT NULL DEFAULT 1,
    "afiliasi" TEXT,
    "peran" VARCHAR(50) NOT NULL DEFAULT 'Penemu/Inventor',
    "correspond" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "penulis_hki_pkey" PRIMARY KEY ("penulis_id")
);

-- CreateTable
CREATE TABLE "dokumen_hki" (
    "dokumen_id" UUID NOT NULL,
    "hki_id" UUID NOT NULL,
    "jenis_dokumen_id" INTEGER,
    "nama_dok" VARCHAR(255) NOT NULL,
    "keterangan_dok" TEXT,
    "tautan_dok" TEXT,
    "file" VARCHAR(255),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dokumen_hki_pkey" PRIMARY KEY ("dokumen_id")
);

-- CreateTable
CREATE TABLE "tb_review_logs" (
    "log_id" UUID NOT NULL,
    "modul" "TargetModulReview" NOT NULL,
    "penelitian_id" UUID,
    "publikasi_id" UUID,
    "hki_id" UUID,
    "reviewer_id" UUID NOT NULL,
    "role_saat_aksi" VARCHAR(50) NOT NULL,
    "keputusan" "KeputusanReview" NOT NULL,
    "skor" INTEGER,
    "catatan" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tb_review_logs_pkey" PRIMARY KEY ("log_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tb_users_email_key" ON "tb_users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "tb_users_nidn_key" ON "tb_users"("nidn");

-- CreateIndex
CREATE UNIQUE INDEX "tb_users_npm_key" ON "tb_users"("npm");

-- CreateIndex
CREATE INDEX "tb_users_role_is_reviewer_idx" ON "tb_users"("role", "is_reviewer");

-- CreateIndex
CREATE UNIQUE INDEX "tb_data_pribadi_user_id_key" ON "tb_data_pribadi"("user_id");

-- CreateIndex
CREATE INDEX "kolab_external_nama_idx" ON "kolab_external"("nama");

-- CreateIndex
CREATE INDEX "kolab_external_instansi_idx" ON "kolab_external"("instansi");

-- CreateIndex
CREATE UNIQUE INDEX "kategori_publikasi_kode_key" ON "kategori_publikasi"("kode");

-- CreateIndex
CREATE INDEX "kategori_publikasi_nama_kategori_idx" ON "kategori_publikasi"("nama_kategori");

-- CreateIndex
CREATE UNIQUE INDEX "kategori_hki_kode_key" ON "kategori_hki"("kode");

-- CreateIndex
CREATE UNIQUE INDEX "kategori_hki_nama_kategori_key" ON "kategori_hki"("nama_kategori");

-- CreateIndex
CREATE INDEX "tb_penelitian_user_id_is_deleted_idx" ON "tb_penelitian"("user_id", "is_deleted");

-- CreateIndex
CREATE INDEX "tb_penelitian_status_is_deleted_idx" ON "tb_penelitian"("status", "is_deleted");

-- CreateIndex
CREATE INDEX "anggota_penelitian_penelitian_id_idx" ON "anggota_penelitian"("penelitian_id");

-- CreateIndex
CREATE INDEX "anggota_penelitian_user_id_idx" ON "anggota_penelitian"("user_id");

-- CreateIndex
CREATE INDEX "dokumen_penelitian_penelitian_id_idx" ON "dokumen_penelitian"("penelitian_id");

-- CreateIndex
CREATE INDEX "tb_publikasi_karya_user_id_is_deleted_idx" ON "tb_publikasi_karya"("user_id", "is_deleted");

-- CreateIndex
CREATE INDEX "tb_publikasi_karya_status_is_deleted_idx" ON "tb_publikasi_karya"("status", "is_deleted");

-- CreateIndex
CREATE INDEX "penulis_publikasi_publikasi_id_idx" ON "penulis_publikasi"("publikasi_id");

-- CreateIndex
CREATE INDEX "penulis_publikasi_user_id_idx" ON "penulis_publikasi"("user_id");

-- CreateIndex
CREATE INDEX "dokumen_publikasi_publikasi_id_idx" ON "dokumen_publikasi"("publikasi_id");

-- CreateIndex
CREATE INDEX "tb_hki_user_id_is_deleted_idx" ON "tb_hki"("user_id", "is_deleted");

-- CreateIndex
CREATE INDEX "tb_hki_status_is_deleted_idx" ON "tb_hki"("status", "is_deleted");

-- CreateIndex
CREATE INDEX "penulis_hki_hki_id_idx" ON "penulis_hki"("hki_id");

-- CreateIndex
CREATE INDEX "penulis_hki_user_id_idx" ON "penulis_hki"("user_id");

-- CreateIndex
CREATE INDEX "dokumen_hki_hki_id_idx" ON "dokumen_hki"("hki_id");

-- CreateIndex
CREATE INDEX "tb_review_logs_penelitian_id_idx" ON "tb_review_logs"("penelitian_id");

-- CreateIndex
CREATE INDEX "tb_review_logs_publikasi_id_idx" ON "tb_review_logs"("publikasi_id");

-- CreateIndex
CREATE INDEX "tb_review_logs_hki_id_idx" ON "tb_review_logs"("hki_id");

-- AddForeignKey
ALTER TABLE "tb_data_pribadi" ADD CONSTRAINT "tb_data_pribadi_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "tb_users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_penelitian" ADD CONSTRAINT "tb_penelitian_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "tb_users"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_penelitian" ADD CONSTRAINT "tb_penelitian_verified_by_id_fkey" FOREIGN KEY ("verified_by_id") REFERENCES "tb_users"("user_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_penelitian" ADD CONSTRAINT "tb_penelitian_kelompok_bidang_id_fkey" FOREIGN KEY ("kelompok_bidang_id") REFERENCES "kelompok_bidang"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_penelitian" ADD CONSTRAINT "tb_penelitian_skim_id_fkey" FOREIGN KEY ("skim_id") REFERENCES "skim_kegiatan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "anggota_penelitian" ADD CONSTRAINT "anggota_penelitian_penelitian_id_fkey" FOREIGN KEY ("penelitian_id") REFERENCES "tb_penelitian"("penelitian_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "anggota_penelitian" ADD CONSTRAINT "anggota_penelitian_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "tb_users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "anggota_penelitian" ADD CONSTRAINT "anggota_penelitian_ext_id_fkey" FOREIGN KEY ("ext_id") REFERENCES "kolab_external"("ext_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dokumen_penelitian" ADD CONSTRAINT "dokumen_penelitian_penelitian_id_fkey" FOREIGN KEY ("penelitian_id") REFERENCES "tb_penelitian"("penelitian_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dokumen_penelitian" ADD CONSTRAINT "dokumen_penelitian_jenis_dokumen_id_fkey" FOREIGN KEY ("jenis_dokumen_id") REFERENCES "jenis_dokumen"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_publikasi_karya" ADD CONSTRAINT "tb_publikasi_karya_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "tb_users"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_publikasi_karya" ADD CONSTRAINT "tb_publikasi_karya_verified_by_id_fkey" FOREIGN KEY ("verified_by_id") REFERENCES "tb_users"("user_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_publikasi_karya" ADD CONSTRAINT "tb_publikasi_karya_kategori_id_fkey" FOREIGN KEY ("kategori_id") REFERENCES "kategori_publikasi"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_publikasi_karya" ADD CONSTRAINT "tb_publikasi_karya_penelitian_id_fkey" FOREIGN KEY ("penelitian_id") REFERENCES "tb_penelitian"("penelitian_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penulis_publikasi" ADD CONSTRAINT "penulis_publikasi_publikasi_id_fkey" FOREIGN KEY ("publikasi_id") REFERENCES "tb_publikasi_karya"("publikasi_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penulis_publikasi" ADD CONSTRAINT "penulis_publikasi_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "tb_users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penulis_publikasi" ADD CONSTRAINT "penulis_publikasi_ext_id_fkey" FOREIGN KEY ("ext_id") REFERENCES "kolab_external"("ext_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dokumen_publikasi" ADD CONSTRAINT "dokumen_publikasi_publikasi_id_fkey" FOREIGN KEY ("publikasi_id") REFERENCES "tb_publikasi_karya"("publikasi_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dokumen_publikasi" ADD CONSTRAINT "dokumen_publikasi_jenis_dokumen_id_fkey" FOREIGN KEY ("jenis_dokumen_id") REFERENCES "jenis_dokumen"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_hki" ADD CONSTRAINT "tb_hki_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "tb_users"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_hki" ADD CONSTRAINT "tb_hki_verified_by_id_fkey" FOREIGN KEY ("verified_by_id") REFERENCES "tb_users"("user_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_hki" ADD CONSTRAINT "tb_hki_kategori_id_fkey" FOREIGN KEY ("kategori_id") REFERENCES "kategori_hki"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_hki" ADD CONSTRAINT "tb_hki_penelitian_id_fkey" FOREIGN KEY ("penelitian_id") REFERENCES "tb_penelitian"("penelitian_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penulis_hki" ADD CONSTRAINT "penulis_hki_hki_id_fkey" FOREIGN KEY ("hki_id") REFERENCES "tb_hki"("hki_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penulis_hki" ADD CONSTRAINT "penulis_hki_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "tb_users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penulis_hki" ADD CONSTRAINT "penulis_hki_ext_id_fkey" FOREIGN KEY ("ext_id") REFERENCES "kolab_external"("ext_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dokumen_hki" ADD CONSTRAINT "dokumen_hki_hki_id_fkey" FOREIGN KEY ("hki_id") REFERENCES "tb_hki"("hki_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dokumen_hki" ADD CONSTRAINT "dokumen_hki_jenis_dokumen_id_fkey" FOREIGN KEY ("jenis_dokumen_id") REFERENCES "jenis_dokumen"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_review_logs" ADD CONSTRAINT "tb_review_logs_penelitian_id_fkey" FOREIGN KEY ("penelitian_id") REFERENCES "tb_penelitian"("penelitian_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_review_logs" ADD CONSTRAINT "tb_review_logs_publikasi_id_fkey" FOREIGN KEY ("publikasi_id") REFERENCES "tb_publikasi_karya"("publikasi_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_review_logs" ADD CONSTRAINT "tb_review_logs_hki_id_fkey" FOREIGN KEY ("hki_id") REFERENCES "tb_hki"("hki_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_review_logs" ADD CONSTRAINT "tb_review_logs_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "tb_users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;
