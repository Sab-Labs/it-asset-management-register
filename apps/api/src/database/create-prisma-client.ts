import { PrismaPg } from '@prisma/adapter-pg';
import { databasePoolConfig } from './database-pool';
import { PrismaClient } from '../generated/prisma/client';

export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg(databasePoolConfig(connectionString)) });
}
