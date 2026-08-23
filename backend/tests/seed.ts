/**
 * FluxQueue — Database seed script
 * Creates the test tenants and queues required by all verification scripts.
 * Run: npx ts-node tests/seed.ts
 */
import { prisma } from '../src/db';

async function seed() {
  console.log('[Seed] Creating test tenants and queues...');

  // Tenants
  const tenants = [
    { id: 'test-tenant', name: 'Test Tenant', apiKey: 'test-key-001' },
    { id: 'tenant-A', name: 'Tenant A', apiKey: 'key-a' },
    { id: 'tenant-B', name: 'Tenant B', apiKey: 'key-b' },
    { id: 'bench-tenant', name: 'Bench Tenant', apiKey: 'key-bench' },
  ];

  for (const t of tenants) {
    await prisma.tenant.upsert({
      where: { id: t.id },
      update: {},
      create: t
    });
    console.log(`  Tenant: ${t.id}`);
  }

  // Queues
  const queues = [
    { id: 'test-queue', name: 'Test Queue' },
    { id: 'idem-queue', name: 'Idempotency Queue' },
    { id: 'crash-queue', name: 'Crash Queue' },
    { id: 'heartbeat-queue', name: 'Heartbeat Queue' },
    { id: 'retry-queue', name: 'Retry Queue' },
    { id: 'starvation-queue', name: 'Starvation Queue' },
  ];

  // Also create benchmark queues
  for (let w of [1, 4, 8]) {
    queues.push({ id: `bench-${w}w-placeholder`, name: `Bench ${w}w` });
  }

  for (const q of queues) {
    await prisma.queue.upsert({
      where: { id: q.id },
      update: {},
      create: q
    });
    console.log(`  Queue: ${q.id}`);
  }

  console.log('[Seed] Done.\n');
  await prisma.$disconnect();
}

seed().catch(e => { console.error(e); process.exit(1); });
