import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number(process.env.PORT || 5000),
  DATABASE_URL:
    process.env.DATABASE_URL ||
    'postgresql://postgres:postgres@localhost:5432/db_penelitian?schema=public',
  JWT_SECRET:
    process.env.JWT_SECRET ||
    'rahasia_super_aman_sistem_penelitian_publikasi_hki_2026',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  MAX_FILE_SIZE_MB: Number(process.env.MAX_FILE_SIZE_MB || 20),
  MAX_FILES_COUNT: Number(process.env.MAX_FILES_COUNT || 20),
  PUBLIC_ROOT: path.resolve(process.cwd(), 'public'),
};
