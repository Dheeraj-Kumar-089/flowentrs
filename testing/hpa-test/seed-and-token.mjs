import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

const { default: mongoose } = await import(
  pathToFileURL(path.join(repoRoot, 'auth/node_modules/mongoose/index.js')).href
);
const { default: jwt } = await import(
  pathToFileURL(path.join(repoRoot, 'auth/node_modules/jsonwebtoken/index.js')).href
);

const AUTH_MONGO_URI = process.env.AUTH_MONGO_URI || 'mongodb://127.0.0.1:27017/auth';
const SANDBOX_MONGO_URI = process.env.SANDBOX_MONGO_URI || 'mongodb://127.0.0.1:27017/sandbox';
const JWT_SECRET = process.env.JWT_SECRET || 'local-flowent-test-jwt-secret';
const TEST_USER_ID = new mongoose.Types.ObjectId('675000000000000000000001');

const authConn = await mongoose.createConnection(AUTH_MONGO_URI).asPromise();
const sandboxConn = await mongoose.createConnection(SANDBOX_MONGO_URI).asPromise();

try {
  await authConn.collection('users').updateOne(
    { _id: TEST_USER_ID },
    {
      $setOnInsert: {
        _id: TEST_USER_ID,
        googleId: 'k6-loadtest-google-id',
        email: 'loadtest@flowent.local',
        name: 'Flowent Load Test User',
        avatar: '',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    },
    { upsert: true }
  );

  const existingCount = await sandboxConn.collection('projects').countDocuments({ user: TEST_USER_ID });
  if (existingCount === 0) {
    await sandboxConn.collection('projects').insertMany([
      { user: TEST_USER_ID, title: 'Load Test Project 1' },
      { user: TEST_USER_ID, title: 'Load Test Project 2' },
    ]);
  }

  const token = jwt.sign({ id: TEST_USER_ID.toString() }, JWT_SECRET, { expiresIn: '4h' });
  console.log('\nTest user seeded successfully!');
  console.log(`USER_ID=${TEST_USER_ID.toString()}`);
  console.log(`TEST_JWT=${token}\n`);
} finally {
  await authConn.close();
  await sandboxConn.close();
}
