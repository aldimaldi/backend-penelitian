import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import multer from 'multer';
import { Prisma } from '../config/prisma';
import { AppError } from '../utils/errors';
import { cleanupUploadedFiles, extractMulterFiles } from '../utils/file.helper';

export function notFoundHandler(req: Request, res: Response): Response {
  return res.status(404).json({
    success: false,
    status: false,
    message: `Endpoint tidak ditemukan: ${req.method} ${req.originalUrl}`,
  });
}

export async function globalErrorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): Promise<Response> {
  // Bersihkan otomatis semua file baru yang terunggah apabila request gagal
  const uploadedFiles = extractMulterFiles(req.files);
  if (req.file) {
    uploadedFiles.push(req.file);
  }
  if (uploadedFiles.length > 0) {
    await cleanupUploadedFiles(uploadedFiles);
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      status: false,
      message: err.message,
      ...(err.details ? { errors: err.details } : {}),
    });
  }

  if (err instanceof ZodError) {
    const formattedErrors = err.errors.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    return res.status(400).json({
      success: false,
      status: false,
      message: formattedErrors[0]?.message || 'Validasi input gagal.',
      errors: formattedErrors,
    });
  }

  if (err instanceof multer.MulterError) {
    let message = `Kesalahan unggah berkas: ${err.message}`;
    if (err.code === 'LIMIT_FILE_SIZE') {
      message = 'Ukuran berkas melebihi batas maksimal (20MB per file).';
    } else if (err.code === 'LIMIT_FILE_COUNT') {
      message = 'Jumlah berkas melebihi batas maksimal (20 file).';
    }
    return res.status(400).json({
      success: false,
      status: false,
      message,
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      const target = Array.isArray(err.meta?.target)
        ? (err.meta?.target as string[]).join(', ')
        : 'data unik';
      return res.status(409).json({
        success: false,
        status: false,
        message: `Data dengan nilai '${target}' sudah terdaftar di sistem.`,
      });
    }
    if (err.code === 'P2003') {
      return res.status(400).json({
        success: false,
        status: false,
        message: 'Referensi relasi data (foreign key) tidak valid atau sedang digunakan.',
      });
    }
    if (err.code === 'P2025') {
      return res.status(404).json({
        success: false,
        status: false,
        message: 'Data yang diminta tidak ditemukan.',
      });
    }
    if (err.code === 'P2023') {
      return res.status(400).json({
        success: false,
        status: false,
        message: 'Format ID (UUID) yang dikirim tidak valid. Pastikan parameter atau variabel ID sudah terisi dengan benar.',
      });
    }
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    return res.status(400).json({
      success: false,
      status: false,
      message: 'Parameter atau format tipe data request tidak sesuai dengan skema.',
    });
  }

  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({
      success: false,
      status: false,
      message: 'Format JSON pada request body tidak valid.',
    });
  }

  console.error('[Unhandled Error]:', err);
  return res.status(500).json({
    success: false,
    status: false,
    message: err instanceof Error ? err.message : 'Terjadi kesalahan internal pada server.',
  });
}
