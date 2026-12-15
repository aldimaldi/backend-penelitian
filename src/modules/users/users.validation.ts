import { z } from 'zod';
import { JenisKelamin, Role } from '../../config/prisma';

export const createUserSchema = z.object({
  email: z
    .string({ required_error: 'Email wajib diisi.' })
    .trim()
    .email('Format email tidak valid.')
    .max(150),
  password: z
    .string({ required_error: 'Password wajib diisi.' })
    .min(6, 'Password minimal 6 karakter.')
    .max(100),
  role: z.nativeEnum(Role, {
    errorMap: () => ({
      message: 'Role harus salah satu dari: Admin, LPPM, Reviewer, Dosen, Mahasiswa.',
    }),
  }),
  nidn: z.string().trim().max(30).nullable().optional(),
  npm: z.string().trim().max(30).nullable().optional(),
  is_active: z.boolean().optional().default(true),
  prodi_id: z
    .string()
    .trim()
    .uuid("Format 'prodi_id' harus berupa UUID valid.")
    .nullable()
    .optional(),
  nama_lengkap: z
    .string({ required_error: 'Nama lengkap wajib diisi.' })
    .trim()
    .min(2, 'Nama lengkap minimal 2 karakter.')
    .max(150),
  jenkel: z.nativeEnum(JenisKelamin).nullable().optional(),
  nik: z.string().trim().max(20).nullable().optional(),
  nip: z.string().trim().max(30).nullable().optional(),
  no_hp: z.string().trim().max(25).nullable().optional(),
  instansi: z.string().trim().max(200).nullable().optional(),
  jabatan_fungsional: z.string().trim().max(100).nullable().optional(),
});

export const updateUserSchema = createUserSchema.partial();
