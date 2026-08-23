/**
 * FluxQueue Verification Script — Test 3: Leasing & Heartbeat behavior
 * Tests crash recovery and heartbeat extension.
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

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function testCrashRecovery() {
  console.log(`\n--- Test 3a: Crash Recovery ---`);

  // Submit a job
  const submitRes = await httpPost('/jobs', {
    tenantId: 'test-tenant',
    queueId: 'crash-queue',
    payload: { crashTest: true }
  });
  const jobId = submitRes.body.id;
  console.log(`  Job created: ${jobId}`);

  // Lease it (simulating a worker picking it up)
  const leaseRes = await httpPost('/jobs/lease', { queueId: 'crash-queue', workerId: 'crash-worker' });
  const leaseToken = leaseRes.body.leaseToken;
  const leasedUntil = new Date(leaseRes.body.job.leasedUntil);
  const crashTime = new Date();
  console.log(`  Leased at: ${crashTime.toISOString()}`);
  console.log(`  Lease expires at: ${leasedUntil.toISOString()}`);
  console.log(`  Lease TTL: ${((leasedUntil - crashTime) / 1000).toFixed(1)}s`);

  // NOW: Simulate crash — we do NOT call heartbeat, do NOT call resolve.
  // Just wait for the lease to expire and the recovery process to pick it up.
  console.log(`  [Simulating crash — no heartbeat, no completion]`);
  console.log(`  Waiting for lease to expire and recovery to run...`);

  let recovered = false;
  const maxWait = 60000; // 60s max
  let waited = 0;
  while (waited < maxWait) {
    await sleep(2000);
    waited += 2000;
    const allJobs = await httpGet(`/admin/jobs?limit=200`);
    const job = allJobs.body.find(j => j.id === jobId);
    if (job && job.state !== 'LEASED') {
      const recoveryTime = new Date();
      const elapsed = (recoveryTime - crashTime) / 1000;
      console.log(`  Job state changed to: ${job.state} at ${recoveryTime.toISOString()}`);
      console.log(`  ✅ Recovery time from crash: ${elapsed.toFixed(1)}s`);
      recovered = true;
      break;
    }
    console.log(`    ... still LEASED after ${(waited / 1000).toFixed(0)}s`);
  }

  if (!recovered) {
    console.log(`  ❌ FAIL: Job still LEASED after ${maxWait / 1000}s`);
  }
}

async function testHeartbeat() {
  console.log(`\n--- Test 3b: Heartbeat Extension ---`);

  // Submit and lease a job
  const submitRes = await httpPost('/jobs', {
    tenantId: 'test-tenant',
    queueId: 'heartbeat-queue',
    payload: { heartbeatTest: true }
  });
  const jobId = submitRes.body.id;
  const leaseRes = await httpPost('/jobs/lease', { queueId: 'heartbeat-queue', workerId: 'heartbeat-worker' });
  const leaseToken = leaseRes.body.leaseToken;
  const originalExpiry = new Date(leaseRes.body.job.leasedUntil);
  console.log(`  Job ${jobId} leased. Original expiry: ${originalExpiry.toISOString()}`);

  // Send heartbeats for 40s (past the original 30s TTL)
  let lastExpiry = originalExpiry;
  for (let i = 0; i < 4; i++) {
    await sleep(8000);
    const hbRes = await httpPost(`/jobs/${jobId}/heartbeat`, { leaseToken });
    console.log(`  Heartbeat ${i + 1} at +${(i + 1) * 8}s: ${hbRes.status === 200 ? 'OK' : 'FAILED'}`);
  }

  // Verify the job is STILL leased (not recovered)
  const allJobs = await httpGet(`/admin/jobs?limit=200`);
  const job = allJobs.body.find(j => j.id === jobId);
  if (job && job.state === 'LEASED') {
    const newExpiry = new Date(job.leasedUntil);
    console.log(`  ✅ PASS: Job still LEASED after 32s (past original 30s TTL).`);
    console.log(`    New expiry: ${newExpiry.toISOString()} (extended by ${((newExpiry - originalExpiry) / 1000).toFixed(0)}s)`);
  } else {
    console.log(`  ❌ FAIL: Job state is ${job?.state} — it should still be LEASED.`);
  }

  // Try to steal the job with a second worker
  console.log(`\n  Attempting to steal job with worker-2...`);
  const stealRes = await httpPost('/jobs/lease', { queueId: 'heartbeat-queue', workerId: 'thief-worker' });
  if (stealRes.status === 204 || !stealRes.body?.job) {
    console.log(`  ✅ PASS: Worker-2 could NOT steal the leased job.`);
  } else if (stealRes.body?.job?.id === jobId) {
    console.log(`  ❌ FAIL: Worker-2 STOLE the leased job!`);
  } else {
    console.log(`  OK: Worker-2 got a different job (${stealRes.body?.job?.id}), not the target.`);
  }

  // Clean up: complete the job
  await httpPost(`/jobs/${jobId}/resolve`, { leaseToken, success: true, result: { heartbeatOk: true } });
}

async function main() {
  console.log(`\n=== FluxQueue Lease & Heartbeat Tests ===`);

  await testHeartbeat();
  await testCrashRecovery();
}

main().catch(e => { console.error('FATAL:', e); process.exit(1); });
