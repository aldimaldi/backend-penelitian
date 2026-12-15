import app from './app';
import { env } from './config/env';
import { prisma } from './config/prisma';

async function bootstrap() {
  try {
    await prisma.$connect();
    console.log('✅ Terhubung ke database PostgreSQL via Prisma ORM.');

    app.listen(env.PORT, () => {
      console.log(`🚀 Server Backend API berjalan di http://localhost:${env.PORT}`);
      console.log(`📂 Berkas dokumen dilayani pada http://localhost:${env.PORT}/public/*`);
    });
  } catch (err) {
    console.error('❌ Gagal menjalankan server:', err);
    process.exit(1);
  }
}

bootstrap();
