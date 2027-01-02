import http from 'k6/http';
import { check, sleep } from 'k6';

// Stepping ladder to find your HIGHEST clean concurrent VU number (<1% error, p95 < 500ms).
export const options = {
  stages: [
    { duration: '20s', target: 500 },
    { duration: '30s', target: 1000 },
    { duration: '40s', target: 1000 },
    { duration: '30s', target: 1500 },
    { duration: '40s', target: 1500 },
    { duration: '30s', target: 2000 },
    { duration: '40s', target: 2000 },
    { duration: '20s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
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

  const authRes = http.get(`${BASE_URL}/api/auth/me`, { headers });
  check(authRes, {
    'auth status 200': (r) => r.status === 200,
    'auth loggedIn true': (r) => {
      if (r.status !== 200 || !r.body) return false;
      try { return r.json('loggedIn') === true; } catch { return false; }
    },
  });

  const projRes = http.get(`${BASE_URL}/api/sandbox/project`, { headers });
  check(projRes, {
    'projects status 200': (r) => r.status === 200,
  });

  const sbHealth = http.get(`${BASE_URL}/api/sandbox/health`);
  check(sbHealth, {
    'sandbox health 200': (r) => r.status === 200,
  });

  sleep(0.5);
}
