import { defineConfig } from '@prisma/config';

export default defineConfig({
  datasource: {
    url: process.env.DATABASE_URL || 'postgresql://flux:password@localhost:5432/fluxqueue?schema=public',
  },
});
