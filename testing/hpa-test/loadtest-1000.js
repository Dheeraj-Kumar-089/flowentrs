import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '30s', target: 250 },   // warm up (gives HPA first scrape)
    { duration: '45s', target: 600 },   // ramp up (HPA scales out)
    { duration: '45s', target: 1000 },  // push to 1,000 concurrent VUs
    { duration: '60s', target: 1000 },  // hold 1,000 concurrent virtual users
    { duration: '20s', target: 0 },     // ramp down
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],     // <1% errors
    http_req_duration: ['p(95)<500'],   // 95% of requests under 500ms
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1';
const JWT = __ENV.TEST_JWT;

if (!JWT) {
  throw new Error('TEST_JWT env var is required. Run testing/hpa-test/seed-and-token.mjs first.');
}

export default function () {
  const headers = {
    Authorization: `Bearer ${JWT}`,
    'Content-Type': 'application/json',
  };

  // 1. Auth session check (verifies JWT + real MongoDB User lookup)
  // NOTE: /api/auth/me returns 200 even when invalid, so we MUST check loggedIn === true.
  const authRes = http.get(`${BASE_URL}/api/auth/me`, { headers });
  check(authRes, {
    'auth status 200': (r) => r.status === 200,
    'auth loggedIn true': (r) => {
      if (r.status !== 200 || !r.body) return false;
      try { return r.json('loggedIn') === true; } catch { return false; }
    },
  });

  // 2. Project list (authenticated MongoDB read path)
  const projRes = http.get(`${BASE_URL}/api/sandbox/project`, { headers });
  check(projRes, {
    'projects status 200': (r) => r.status === 200,
  });

  // 3. Sandbox health check
  const sbHealth = http.get(`${BASE_URL}/api/sandbox/health`);
  check(sbHealth, {
    'sandbox health 200': (r) => r.status === 200,
  });

  sleep(0.5);
}
