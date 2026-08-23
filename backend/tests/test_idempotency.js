/**
 * FluxQueue Verification Script — Test 4: Idempotency
 * Submit the same job N times concurrently, verify only 1 row is created.
 * Then verify cross-tenant idempotency keys are treated as separate jobs.
 */
const http = require('http');

const API = 'http://localhost:3000';

function httpPost(path, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const url = new URL(path, API);
    const req = http.request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }
    }, (res) => {
      let chunks = '';
      res.on('data', c => chunks += c);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(chunks || '{}') }); }
        catch { resolve({ status: res.statusCode, body: chunks }); }
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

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
  console.log(`\n=== FluxQueue Idempotency Test ===\n`);

  const CONCURRENT_SUBMISSIONS = 20;
  const IDEM_KEY = `idem-test-${Date.now()}`;

  // Test 1: Same tenant, same idempotency key, 20 concurrent submissions
  console.log(`[Test 1] Submitting ${CONCURRENT_SUBMISSIONS}x with same idempotencyKey for tenant-A...`);
  const promises = [];
  for (let i = 0; i < CONCURRENT_SUBMISSIONS; i++) {
    promises.push(httpPost('/jobs', {
      tenantId: 'tenant-A',
      queueId: 'idem-queue',
      payload: { attempt: i },
      idempotencyKey: IDEM_KEY
    }));
  }
  const results = await Promise.all(promises);
  const createdIds = new Set(results.map(r => r.body?.id).filter(Boolean));

  console.log(`  Submissions sent: ${CONCURRENT_SUBMISSIONS}`);
  console.log(`  Unique job IDs returned: ${createdIds.size}`);

  if (createdIds.size === 1) {
    console.log(`  ✅ PASS: Only 1 job created, idempotency key deduplicated correctly.`);
  } else {
    console.log(`  ❌ FAIL: ${createdIds.size} distinct jobs created — deduplication broken!`);
    console.log(`  IDs: ${[...createdIds].join(', ')}`);
  }

  // Test 2: Different tenant, same idempotency key
  console.log(`\n[Test 2] Same idempotencyKey but different tenant (tenant-B)...`);
  const res2 = await httpPost('/jobs', {
    tenantId: 'tenant-B',
    queueId: 'idem-queue',
    payload: { crossTenant: true },
    idempotencyKey: IDEM_KEY
  });
  
  const tenantBId = res2.body?.id;
  const tenantAId = [...createdIds][0];
  
  if (tenantBId && tenantBId !== tenantAId) {
    console.log(`  ✅ PASS: Tenant-B got its own job (${tenantBId}), different from Tenant-A (${tenantAId}).`);
  } else if (tenantBId === tenantAId) {
    console.log(`  ❌ FAIL: Tenant-B got the SAME job as Tenant-A — cross-tenant dedup is wrong!`);
  } else {
    console.log(`  ❌ FAIL: Could not create job for Tenant-B. Response: ${JSON.stringify(res2.body)}`);
  }
}

main().catch(e => { console.error('FATAL:', e); process.exit(1); });
