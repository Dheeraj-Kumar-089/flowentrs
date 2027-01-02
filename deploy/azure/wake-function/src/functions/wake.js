const { app } = require('@azure/functions');

// Azure mirror of portfolio/wake/handler.mjs:
//   GET  /api/status -> { state: 'running' | 'pending' | 'stopping' | 'stopped' | 'unknown' }
//   POST /api/start  -> starts the single Flowent Azure VM via Managed Identity (NO secrets!)
//
// Required Function App Settings:
//   SUBSCRIPTION_ID  - Azure subscription ID
//   RESOURCE_GROUP   - Resource group holding the VM
//   VM_NAME          - e.g. flowent-k3s
//   SITE_ORIGIN      - e.g. https://www.projectrs.me

function reply(status, data, extraHeaders = {}) {
  const origin = process.env.SITE_ORIGIN || '';
  return {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      ...(origin ? { 'access-control-allow-origin': origin } : {}),
      ...extraHeaders,
    },
    body: JSON.stringify(data),
  };
}

function checkOrigin(request) {
  const allowed = process.env.SITE_ORIGIN;
  if (!allowed) return true;
  const origin = request.headers.get('origin');
  return !origin || origin === allowed;
}

async function getArmToken() {
  const endpoint = process.env.IDENTITY_ENDPOINT;
  const header = process.env.IDENTITY_HEADER;
  if (!endpoint || !header) {
    throw new Error('Managed Identity not enabled on this Function App');
  }

  const url = `${endpoint}?api-version=2019-08-01&resource=https://management.azure.com/`;
  const res = await fetch(url, { headers: { 'X-IDENTITY-HEADER': header } });
  if (!res.ok) throw new Error(`Failed to fetch Managed Identity token: ${res.status}`);
  const data = await res.json();
  return data.access_token;
}

function vmBaseUrl() {
  const sub = process.env.SUBSCRIPTION_ID;
  const rg = process.env.RESOURCE_GROUP;
  const vm = process.env.VM_NAME;
  return `https://management.azure.com/subscriptions/${sub}/resourceGroups/${rg}/providers/Microsoft.Compute/virtualMachines/${vm}`;
}

function normalizePowerState(statuses = []) {
  const ps = statuses.find((s) => s.code && s.code.startsWith('PowerState/'));
  const code = ps ? ps.code.replace('PowerState/', '') : 'unknown';
  if (code === 'running') return 'running';
  if (code === 'starting') return 'pending';
  if (code === 'stopping' || code === 'deallocating') return 'stopping';
  if (code === 'deallocated' || code === 'stopped') return 'stopped';
  return 'unknown';
}

async function getVmState(token) {
  const res = await fetch(`${vmBaseUrl()}/instanceView?api-version=2024-03-01`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`instanceView failed: ${res.status}`);
  const data = await res.json();
  return normalizePowerState(data.statuses);
}

app.http('status', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'status',
  handler: async (request) => {
    if (!checkOrigin(request)) return reply(403, { message: 'Origin not allowed' });
    try {
      const token = await getArmToken();
      const state = await getVmState(token);
      return reply(200, { state });
    } catch (err) {
      console.error('Wake status failed:', err.message);
      return reply(503, { message: 'Server status is unavailable. Try again shortly.' });
    }
  },
});

app.http('start', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'start',
  handler: async (request) => {
    if (!checkOrigin(request)) return reply(403, { message: 'Origin not allowed' });
    try {
      const token = await getArmToken();
      const state = await getVmState(token);

      if (state === 'running' || state === 'pending') return reply(200, { state });
      if (state === 'stopping') {
        return reply(409, { message: 'Server is stopping. Try again shortly.' }, { 'retry-after': '15' });
      }
      if (state !== 'stopped') return reply(503, { message: 'Server is unavailable' });

      const startRes = await fetch(`${vmBaseUrl()}/start?api-version=2024-03-01`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Length': '0' },
      });
      if (!startRes.ok && startRes.status !== 202) {
        throw new Error(`VM start failed: ${startRes.status}`);
      }
      return reply(202, { state: 'pending' });
    } catch (err) {
      console.error('Wake start failed:', err.message);
      return reply(503, { message: 'Server status is unavailable. Try again shortly.' });
    }
  },
});
