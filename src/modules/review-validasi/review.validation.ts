import { z } from 'zod';

export const commentReviewSchema = z.object({
  catatan: z
    .string({ required_error: 'Catatan review wajib diisi.' })
    .trim()
    .min(1, 'Catatan review tidak boleh kosong.'),
  skor: z.coerce.number().int().min(0).max(100).nullable().optional(),
});

export const approveReviewSchema = z.object({
  catatan: z.string().trim().nullable().optional(),
  skor: z.coerce.number().int().min(0).max(100).nullable().optional(),
  point: z.coerce.number().int().min(0).optional(),
});

export const rejectReviewSchema = z.object({
  catatan: z
    .string({ required_error: 'Catatan penolakan/revisi wajib diisi.' })
    .trim()
    .min(1, 'Catatan penolakan/revisi wajib diisi.'),
  skor: z.coerce.number().int().min(0).max(100).nullable().optional(),
});
