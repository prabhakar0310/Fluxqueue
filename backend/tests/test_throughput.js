/**
 * FluxQueue Verification Script — Test 6: Throughput & Latency Benchmark
 * Submit N jobs and measure throughput with varying worker counts.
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

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function seedJobs(n, queueId) {
  const promises = [];
  for (let i = 0; i < n; i++) {
    promises.push(httpPost('/jobs', {
      tenantId: 'bench-tenant',
      queueId,
      payload: { i },
      priority: 0
    }));
  }
  return Promise.all(promises);
}

async function workerLoop(workerId, queueId, completionTimes) {
  let emptyCount = 0;
  while (emptyCount < 5) {
    const leaseStart = Date.now();
    const res = await httpPost('/jobs/lease', { queueId, workerId });
    if (res.status === 204 || !res.body?.job) {
      emptyCount++;
      await sleep(20);
      continue;
    }
    emptyCount = 0;
    const { job, leaseToken } = res.body;
    await httpPost(`/jobs/${job.id}/resolve`, { leaseToken, success: true, result: {} });
    const end = Date.now();
    completionTimes.push(end - leaseStart);
  }
}

async function runBenchmark(numJobs, numWorkers) {
  const queueId = `bench-${numWorkers}w-placeholder`;
  
  // Seed
  console.log(`  Seeding ${numJobs} jobs into queue "${queueId}"...`);
  const seedStart = Date.now();
  await seedJobs(numJobs, queueId);
  const seedElapsed = Date.now() - seedStart;
  console.log(`  Seeded in ${seedElapsed}ms (${(numJobs / (seedElapsed / 1000)).toFixed(1)} submissions/sec)`);

  // Process
  console.log(`  Processing with ${numWorkers} worker(s)...`);
  const completionTimes = [];
  const processStart = Date.now();
  const workerPromises = [];
  for (let i = 0; i < numWorkers; i++) {
    workerPromises.push(workerLoop(`bench-worker-${i}`, queueId, completionTimes));
  }
  await Promise.all(workerPromises);
  const processElapsed = Date.now() - processStart;

  // Calculate stats
  completionTimes.sort((a, b) => a - b);
  const p50 = completionTimes[Math.floor(completionTimes.length * 0.5)] || 0;
  const p95 = completionTimes[Math.floor(completionTimes.length * 0.95)] || 0;
  const throughput = (completionTimes.length / (processElapsed / 1000)).toFixed(1);

  return { numWorkers, numJobs, processElapsed, throughput, p50, p95, totalProcessed: completionTimes.length };
}

async function main() {
  console.log(`\n=== FluxQueue Throughput & Latency Benchmark ===\n`);

  const NUM_JOBS = 500;
  const results = [];

  for (const numWorkers of [1, 4, 8]) {
    console.log(`\n--- ${numWorkers} Worker(s) ---`);
    const result = await runBenchmark(NUM_JOBS, numWorkers);
    results.push(result);
    console.log(`  Processed: ${result.totalProcessed} jobs in ${result.processElapsed}ms`);
    console.log(`  Throughput: ${result.throughput} jobs/sec`);
    console.log(`  p50 latency: ${result.p50}ms`);
    console.log(`  p95 latency: ${result.p95}ms`);
  }

  console.log(`\n=== Summary Table ===`);
  console.log(`Workers | Jobs | Time(ms) | Throughput(j/s) | p50(ms) | p95(ms)`);
  console.log(`--------|------|----------|-----------------|---------|-------`);
  for (const r of results) {
    console.log(`${String(r.numWorkers).padEnd(8)}| ${String(r.numJobs).padEnd(5)}| ${String(r.processElapsed).padEnd(9)}| ${String(r.throughput).padEnd(16)}| ${String(r.p50).padEnd(8)}| ${r.p95}`);
  }
}

main().catch(e => { console.error('FATAL:', e); process.exit(1); });
