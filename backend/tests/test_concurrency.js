/**
 * FluxQueue Verification Script — Test 2: Concurrency Safety
 * Seed N jobs, spin up M concurrent workers all polling /lease simultaneously,
 * then verify no job was double-leased.
 */
const http = require('http');

const API = 'http://localhost:3000';
const NUM_JOBS = 500;
const NUM_WORKERS = 8;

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

async function seed() {
  console.log(`[Seed] Submitting ${NUM_JOBS} jobs...`);
  const start = Date.now();
  const promises = [];
  for (let i = 0; i < NUM_JOBS; i++) {
    promises.push(httpPost('/jobs', {
      tenantId: 'test-tenant',
      queueId: 'test-queue',
      payload: { index: i },
      priority: Math.floor(Math.random() * 10)
    }));
  }
  const results = await Promise.all(promises);
  const created = results.filter(r => r.status === 201).length;
  const elapsed = Date.now() - start;
  console.log(`[Seed] ${created}/${NUM_JOBS} jobs created in ${elapsed}ms`);
  return created;
}

async function workerLoop(workerId) {
  const leased = [];
  let emptyCount = 0;
  while (emptyCount < 3) {
    const res = await httpPost('/jobs/lease', { queueId: 'test-queue', workerId });
    if (res.status === 204 || !res.body?.job) {
      emptyCount++;
      await new Promise(r => setTimeout(r, 50));
      continue;
    }
    emptyCount = 0;
    const { job, leaseToken } = res.body;
    leased.push({ jobId: job.id, workerId, leaseToken });
    // Complete the job immediately
    await httpPost(`/jobs/${job.id}/resolve`, { leaseToken, success: true, result: { done: true } });
  }
  return leased;
}

async function main() {
  console.log(`\n=== FluxQueue Concurrency Test ===`);
  console.log(`Jobs: ${NUM_JOBS}, Workers: ${NUM_WORKERS}\n`);

  // 1. Seed
  const created = await seed();

  // 2. Run workers concurrently
  console.log(`\n[Workers] Starting ${NUM_WORKERS} concurrent workers...`);
  const start = Date.now();
  const workerPromises = [];
  for (let i = 0; i < NUM_WORKERS; i++) {
    workerPromises.push(workerLoop(`worker-${i}`));
  }
  const workerResults = await Promise.all(workerPromises);
  const elapsed = Date.now() - start;

  // 3. Analyze results
  const allLeased = workerResults.flat();
  const totalLeased = allLeased.length;
  const jobIds = allLeased.map(l => l.jobId);
  const uniqueJobIds = new Set(jobIds);
  const duplicates = totalLeased - uniqueJobIds.size;

  console.log(`\n[Results]`);
  console.log(`  Total leased:      ${totalLeased}`);
  console.log(`  Unique job IDs:    ${uniqueJobIds.size}`);
  console.log(`  DUPLICATE LEASES:  ${duplicates}`);
  console.log(`  Elapsed time:      ${elapsed}ms`);
  console.log(`  Throughput:        ${(totalLeased / (elapsed / 1000)).toFixed(1)} jobs/sec`);

  // Per-worker breakdown
  console.log(`\n[Per-worker breakdown]`);
  for (let i = 0; i < NUM_WORKERS; i++) {
    console.log(`  worker-${i}: ${workerResults[i].length} jobs`);
  }

  // Check for jobs that were never leased
  const stats = await httpGet('/admin/stats');
  console.log(`\n[Final DB State]`);
  console.log(`  ${JSON.stringify(stats.body)}`);

  if (duplicates > 0) {
    console.log(`\n❌ FAIL: ${duplicates} duplicate concurrent leases detected!`);
    // Find which jobs were duplicated
    const counts = {};
    for (const id of jobIds) { counts[id] = (counts[id] || 0) + 1; }
    const dupes = Object.entries(counts).filter(([, c]) => c > 1);
    console.log(`  Duplicated job IDs: ${dupes.map(([id, c]) => `${id}(x${c})`).join(', ')}`);
  } else {
    console.log(`\n✅ PASS: No duplicate leases. All ${totalLeased} jobs dispatched uniquely.`);
  }
}

main().catch(e => { console.error('FATAL:', e); process.exit(1); });
