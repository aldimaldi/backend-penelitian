import { PrismaClient } from '../../generated/prisma';

export * from '../../generated/prisma';

export let prisma = new PrismaClient();

export function setPrismaClient(customClient: PrismaClient): void {
  prisma = customClient;
}
