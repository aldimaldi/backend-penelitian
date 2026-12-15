import { Prisma } from '../config/prisma';

/**
 * Menambahkan `point` ke `tb_data_pribadi.point_penelitian` untuk seluruh `user_id` internal unik.
 */
export async function distributePointsTx(
  tx: Prisma.TransactionClient,
  internalUserIds: Array<string | null | undefined>,
  point: number
): Promise<string[]> {
  const uniqueIds = Array.from(
    new Set(internalUserIds.filter((id): id is string => Boolean(id && id.trim())))
  );
  if (uniqueIds.length === 0 || point <= 0) {
    return uniqueIds;
  }

  await tx.userProfile.updateMany({
    where: { user_id: { in: uniqueIds } },
    data: {
      point_penelitian: {
        increment: point,
      },
    },
  });

  return uniqueIds;
}

/**
 * Menarik kembali `point` dari `tb_data_pribadi.point_penelitian` untuk seluruh `user_id` internal unik
 * dengan batas minimal 0 (tidak pernah negatif).
 */
export async function withdrawPointsTx(
  tx: Prisma.TransactionClient,
  internalUserIds: Array<string | null | undefined>,
  point: number
): Promise<string[]> {
  const uniqueIds = Array.from(
    new Set(internalUserIds.filter((id): id is string => Boolean(id && id.trim())))
  );
  if (uniqueIds.length === 0 || point <= 0) {
    return uniqueIds;
  }

  const profiles = await tx.userProfile.findMany({
    where: { user_id: { in: uniqueIds } },
    select: { user_id: true, point_penelitian: true },
  });

  for (const profile of profiles) {
    const nextPoint = Math.max(0, profile.point_penelitian - point);
    await tx.userProfile.update({
      where: { user_id: profile.user_id },
      data: { point_penelitian: nextPoint },
    });
  }

  return uniqueIds;
}
