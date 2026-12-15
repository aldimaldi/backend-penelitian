import { z } from 'zod';
import { JenisKelamin, ModulCapaian } from '../../config/prisma';

export const fakultasSchema = z.object({
  kode_fakultas: z
    .string({ required_error: 'Kode fakultas wajib diisi.' })
    .trim()
    .min(1)
    .max(20)
    .transform((v) => v.toUpperCase()),
  nama_fakultas: z
    .string({ required_error: 'Nama fakultas wajib diisi.' })
    .trim()
    .min(2)
    .max(150),
});

export const prodiSchema = z.object({
  fakultas_id: z
    .string({ required_error: 'fakultas_id wajib diisi.' })
    .trim()
    .uuid("Format 'fakultas_id' harus berupa UUID valid."),
  kode_prodi: z
    .string({ required_error: 'Kode program studi wajib diisi.' })
    .trim()
    .min(1)
    .max(20)
    .transform((v) => v.toUpperCase()),
  nama_prodi: z
    .string({ required_error: 'Nama program studi wajib diisi.' })
    .trim()
    .min(2)
    .max(150),
  jenjang: z
    .string()
    .trim()
    .max(20)
    .transform((v) => (v ? v.toUpperCase() : v))
    .nullable()
    .optional(),
});

export const kategoriCapaianSchema = z.object({
  kode: z
    .string({ required_error: 'Kode kategori capaian wajib diisi.' })
    .trim()
    .min(2)
    .max(30)
    .transform((v) => v.toUpperCase()),
  nama_capaian: z
    .string({ required_error: 'Nama kategori capaian wajib diisi.' })
    .trim()
    .min(2)
    .max(150),
  modul: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => ['PUBLIKASI', 'HKI', 'SEMUA'].includes(v), {
      message: "modul harus salah satu dari: 'PUBLIKASI', 'HKI', atau 'SEMUA'.",
    })
    .transform((v) => v as ModulCapaian)
    .optional()
    .default('SEMUA'),
  keterangan: z.string().trim().nullable().optional(),
  is_active: z.boolean().optional().default(true),
});

export const kelompokBidangSchema = z.object({
  nama: z.string({ required_error: 'Nama kelompok bidang wajib diisi.' }).trim().min(2).max(150),
  is_iptek: z.boolean().optional().default(true),
});

export const skimKegiatanSchema = z.object({
  nama: z.string({ required_error: 'Nama skim kegiatan wajib diisi.' }).trim().min(2).max(150),
  keterangan: z.string().trim().nullable().optional(),
});

export const jenisDokumenSchema = z.object({
  nama: z.string({ required_error: 'Nama jenis dokumen wajib diisi.' }).trim().min(2).max(150),
  keterangan: z.string().trim().nullable().optional(),
});

export const kategoriPublikasiSchema = z.object({
  kode: z.string({ required_error: 'Kode kategori wajib diisi.' }).trim().min(2).max(30),
  nama_kategori: z
    .string({ required_error: 'Nama kategori wajib diisi.' })
    .trim()
    .transform((val) => val.toUpperCase())
    .refine((val) => ['JURNAL', 'BUKU', 'PROSIDING'].includes(val), {
      message: "nama_kategori harus salah satu dari: 'JURNAL', 'BUKU', atau 'PROSIDING'.",
    }),
  tingkatan: z.string({ required_error: 'Tingkatan wajib diisi.' }).trim().min(1).max(100),
  point: z.coerce.number().int().min(0, 'Point minimal 0.'),
});

export const kategoriHkiSchema = z.object({
  kode: z.string({ required_error: 'Kode kategori HKI wajib diisi.' }).trim().min(2).max(30),
  nama_kategori: z
    .string({ required_error: 'Nama kategori HKI wajib diisi.' })
    .trim()
    .transform((val) => val.toUpperCase())
    .refine((val) => ['LOKAL', 'NASIONAL', 'INTERNASIONAL'].includes(val), {
      message: "nama_kategori harus salah satu dari: 'LOKAL', 'NASIONAL', atau 'INTERNASIONAL'.",
    }),
  point: z.coerce.number().int().min(0, 'Point minimal 0.'),
});

export const kolaboratorExternalSchema = z.object({
  nama: z.string({ required_error: 'Nama kolaborator wajib diisi.' }).trim().min(2).max(150),
  negara: z.string({ required_error: 'Negara asal wajib diisi.' }).trim().min(2).max(100),
  instansi: z.string().trim().max(200).nullable().optional(),
  jenkel: z.nativeEnum(JenisKelamin).nullable().optional(),
  nik: z.string().trim().max(30).nullable().optional(),
  email: z.string().trim().email('Format email tidak valid.').max(150).nullable().optional(),
  no_hp: z.string().trim().max(30).nullable().optional(),
  alamat: z.string().trim().nullable().optional(),
});
