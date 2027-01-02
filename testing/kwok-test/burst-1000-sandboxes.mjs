import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

const { default: mongoose } = await import(
  pathToFileURL(path.join(repoRoot, 'sandbox/server/node_modules/mongoose/index.js')).href
);
const { default: jwt } = await import(
  pathToFileURL(path.join(repoRoot, 'sandbox/server/node_modules/jsonwebtoken/index.js')).href
);

const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/sandbox';
const JWT_SECRET = process.env.JWT_SECRET || 'local-flowent-test-jwt-secret';
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:3000';
const COUNT = Number(process.env.COUNT || 1000);
const CONCURRENCY = Number(process.env.CONCURRENCY || 25);

const TEST_USER_ID = new mongoose.Types.ObjectId('675000000000000000000001');
const token = jwt.sign({ id: TEST_USER_ID.toString() }, JWT_SECRET, { expiresIn: '2h' });

console.log(`==> Connecting to ${MONGO_URI} and seeding ${COUNT} distinct projects...`);
const conn = await mongoose.createConnection(MONGO_URI).asPromise();
let projectIds = [];
try {
  const existing = await conn
    .collection('projects')
    .find({ user: TEST_USER_ID, title: /^kwok-scale-/ })
    .limit(COUNT)
    .project({ _id: 1 })
    .toArray();

  if (existing.length < COUNT) {
    const needed = COUNT - existing.length;
    const docs = Array.from({ length: needed }, (_, i) => ({
      user: TEST_USER_ID,
      title: `kwok-scale-${existing.length + i + 1}`,
    }));
    const inserted = await conn.collection('projects').insertMany(docs);
    projectIds = [
      ...existing.map((d) => d._id.toString()),
      ...Object.values(inserted.insertedIds).map((id) => id.toString()),
    ];
  } else {
    projectIds = existing.map((d) => d._id.toString());
  }
} finally {
  await conn.close();
}

console.log(`==> Firing ${projectIds.length} POST /api/sandbox/start requests (concurrency=${CONCURRENCY})...`);
const startedAt = Date.now();
let ok = 0;
let reused = 0;
let failed = 0;
const latencies = [];
let cursor = 0;

async function worker() {
  while (true) {
    const idx = cursor++;
    if (idx >= projectIds.length) return;
    const projectId = projectIds[idx];
    const t0 = Date.now();
    try {
      const res = await fetch(`${BASE_URL}/api/sandbox/start`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ projectId }),
      });
      const dt = Date.now() - t0;
      latencies.push(dt);
      if (res.status === 201) ok++;
      else if (res.status === 200) reused++;
      else {
        failed++;
        if (failed <= 5) {
          console.error(`Request #${idx} failed with HTTP ${res.status}: ${await res.text()}`);
        }
      }
    } catch (err) {
      failed++;
      if (failed <= 5) {
        console.error(`Request #${idx} error:`, err.message);
      }
    }

    const done = ok + reused + failed;
    if (done % 100 === 0 || done === projectIds.length) {
      console.log(`   progress: ${done}/${projectIds.length} (created=${ok}, reused=${reused}, failed=${failed})`);
    }
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(2);
latencies.sort((a, b) => a - b);
const p50 = latencies[Math.floor(latencies.length * 0.5)] ?? 0;
const p95 = latencies[Math.floor(latencies.length * 0.95)] ?? 0;

console.log('\n=== KWOK Burst Summary ===');
console.log(`Total projects : ${projectIds.length}`);
console.log(`Created (201)  : ${ok}`);
console.log(`Reused  (200)  : ${reused}`);
console.log(`Failed         : ${failed}`);
console.log(`Total time     : ${elapsedSec}s`);
console.log(`Latency p50    : ${p50}ms`);
console.log(`Latency p95    : ${p95}ms`);
console.log('\nNext: run `kubectl get pods --no-headers | findstr sandbox-pod | measure` and take a screenshot!');
