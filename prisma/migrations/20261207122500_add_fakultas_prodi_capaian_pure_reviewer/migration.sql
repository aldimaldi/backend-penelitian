-- CreateEnum
CREATE TYPE "ModulCapaian" AS ENUM ('PUBLIKASI', 'HKI', 'SEMUA');

-- DropIndex
DROP INDEX "tb_users_role_is_reviewer_idx";

-- AlterTable
ALTER TABLE "tb_data_pribadi" DROP COLUMN "prodi",
ADD COLUMN     "prodi_id" UUID;

-- AlterTable
ALTER TABLE "tb_hki" DROP COLUMN "kategori_capain",
ADD COLUMN     "kategori_capaian_id" UUID;

-- AlterTable
ALTER TABLE "tb_publikasi_karya" DROP COLUMN "kategori_capain",
ADD COLUMN     "kategori_capaian_id" UUID;

-- AlterTable
ALTER TABLE "tb_users" DROP COLUMN "is_reviewer";

-- CreateTable
CREATE TABLE "master_fakultas" (
    "fakultas_id" UUID NOT NULL,
    "kode_fakultas" VARCHAR(20) NOT NULL,
    "nama_fakultas" VARCHAR(150) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "master_fakultas_pkey" PRIMARY KEY ("fakultas_id")
);

-- CreateTable
CREATE TABLE "master_prodi" (
    "prodi_id" UUID NOT NULL,
    "fakultas_id" UUID NOT NULL,
    "kode_prodi" VARCHAR(20) NOT NULL,
    "nama_prodi" VARCHAR(150) NOT NULL,
    "jenjang" VARCHAR(20),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "master_prodi_pkey" PRIMARY KEY ("prodi_id")
);

-- CreateTable
CREATE TABLE "master_kategori_capaian" (
    "capaian_id" UUID NOT NULL,
    "kode" VARCHAR(30) NOT NULL,
    "nama_capaian" VARCHAR(150) NOT NULL,
    "modul" "ModulCapaian" NOT NULL DEFAULT 'SEMUA',
    "keterangan" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "master_kategori_capaian_pkey" PRIMARY KEY ("capaian_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "master_fakultas_kode_fakultas_key" ON "master_fakultas"("kode_fakultas");

-- CreateIndex
CREATE UNIQUE INDEX "master_fakultas_nama_fakultas_key" ON "master_fakultas"("nama_fakultas");

-- CreateIndex
CREATE UNIQUE INDEX "master_prodi_kode_prodi_key" ON "master_prodi"("kode_prodi");

-- CreateIndex
CREATE INDEX "master_prodi_fakultas_id_idx" ON "master_prodi"("fakultas_id");

-- CreateIndex
CREATE UNIQUE INDEX "master_prodi_fakultas_id_nama_prodi_jenjang_key" ON "master_prodi"("fakultas_id", "nama_prodi", "jenjang");

-- CreateIndex
CREATE UNIQUE INDEX "master_kategori_capaian_kode_key" ON "master_kategori_capaian"("kode");

-- CreateIndex
CREATE INDEX "master_kategori_capaian_modul_is_active_idx" ON "master_kategori_capaian"("modul", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "master_kategori_capaian_nama_capaian_modul_key" ON "master_kategori_capaian"("nama_capaian", "modul");

-- CreateIndex
CREATE INDEX "tb_data_pribadi_prodi_id_idx" ON "tb_data_pribadi"("prodi_id");

-- CreateIndex
CREATE INDEX "tb_hki_kategori_capaian_id_idx" ON "tb_hki"("kategori_capaian_id");

-- CreateIndex
CREATE INDEX "tb_publikasi_karya_kategori_capaian_id_idx" ON "tb_publikasi_karya"("kategori_capaian_id");

-- CreateIndex
CREATE INDEX "tb_users_role_idx" ON "tb_users"("role");

-- AddForeignKey
ALTER TABLE "master_prodi" ADD CONSTRAINT "master_prodi_fakultas_id_fkey" FOREIGN KEY ("fakultas_id") REFERENCES "master_fakultas"("fakultas_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_data_pribadi" ADD CONSTRAINT "tb_data_pribadi_prodi_id_fkey" FOREIGN KEY ("prodi_id") REFERENCES "master_prodi"("prodi_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_publikasi_karya" ADD CONSTRAINT "tb_publikasi_karya_kategori_capaian_id_fkey" FOREIGN KEY ("kategori_capaian_id") REFERENCES "master_kategori_capaian"("capaian_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_hki" ADD CONSTRAINT "tb_hki_kategori_capaian_id_fkey" FOREIGN KEY ("kategori_capaian_id") REFERENCES "master_kategori_capaian"("capaian_id") ON DELETE SET NULL ON UPDATE CASCADE;

