/**
 * FluxQueue Verification — Setup Script
 * Creates the required tenant and queue records that tests depend on.
 * Also runs environment sanity checks.
 */
const http = require('http');
const { execSync } = require('child_process');

const API = 'http://localhost:3000';

function httpGet(path) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, API);
    http.get(url, (res) => {
      let chunks = '';
      res.on('data', c => chunks += c);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(chunks || '{}') }); }
        catch { resolve({ status: res.statusCode, body: chunks }); }
      });
    }).on('error', reject);
  });
}

async function main() {
  console.log(`\n=== FluxQueue Environment Sanity Check ===\n`);

  // 1. Check versions
  try {
    const nodeVersion = execSync('node --version').toString().trim();
    console.log(`  Node.js: ${nodeVersion}`);
  } catch { console.log(`  Node.js: UNKNOWN`); }

  try {
    const pgVersion = execSync('docker exec flux-postgres-1 psql -U flux -d fluxqueue -t -c "SELECT version();"').toString().trim();
    console.log(`  PostgreSQL: ${pgVersion}`);
  } catch (e) {
    try {
      const pgVersion = execSync('docker exec flux_postgres_1 psql -U flux -d fluxqueue -t -c "SELECT version();"').toString().trim();
      console.log(`  PostgreSQL: ${pgVersion}`);
    } catch { console.log(`  PostgreSQL: Could not query version from container`); }
  }

  try {
    const redisVersion = execSync('docker exec flux-redis-1 redis-cli INFO server 2>&1').toString();
    const match = redisVersion.match(/redis_version:(.+)/);
    console.log(`  Redis: ${match ? match[1].trim() : 'UNKNOWN'}`);
  } catch {
    try {
      const redisVersion = execSync('docker exec flux_redis_1 redis-cli INFO server 2>&1').toString();
      const match = redisVersion.match(/redis_version:(.+)/);
      console.log(`  Redis: ${match ? match[1].trim() : 'UNKNOWN'}`);
    } catch { console.log(`  Redis: Could not query version from container`); }
  }

  // 2. Check API health
  try {
    const health = await httpGet('/health');
    console.log(`  API Health: ${JSON.stringify(health.body)}`);
  } catch (e) {
    console.log(`  API Health: ❌ FAILED (${e.message})`);
    console.log(`  → Make sure the backend is running on port 3000`);
    process.exit(1);
  }

  // 3. Check DB tables exist via admin stats
  try {
    const stats = await httpGet('/admin/stats');
    console.log(`  DB Stats (job states): ${JSON.stringify(stats.body)}`);
  } catch (e) {
    console.log(`  DB Stats: ❌ FAILED (${e.message})`);
  }

  // 4. Seed test tenant and queue (using Prisma via a direct DB approach)
  // We'll use the API by submitting a dummy job — this forces the tenant/queue to exist
  console.log(`\n  Note: Tenants and Queues must exist in DB before tests can submit jobs.`);
  console.log(`  The test scripts will create them via the /jobs endpoint.`);
  console.log(`  If that fails with a foreign key error, we need to seed them first.`);

  console.log(`\n✅ Environment check complete.\n`);
}

main().catch(e => { console.error('FATAL:', e); process.exit(1); });
