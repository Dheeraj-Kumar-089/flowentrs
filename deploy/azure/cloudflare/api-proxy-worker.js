// Cloudflare Worker: proxies https://www.projectrs.me/api/* -> https://api.projectrs.me/api/*
// Keeps all cookies (HttpOnly .projectrs.me), SSE streams, and headers intact — $0 (100K req/day free).
//
// Setup in Cloudflare Dashboard:
//   1. Workers & Pages -> Create -> Create Worker (name: flowent-api-proxy)
//   2. Paste this code -> Deploy
//   3. Settings -> Domains & Routes -> + Add -> Route:
//        Route: www.projectrs.me/api/*
//        Zone : projectrs.me

export default {
  async fetch(request) {
    const incomingUrl = new URL(request.url);
    const targetUrl = `https://api.projectrs.me${incomingUrl.pathname}${incomingUrl.search}`;

    const upstreamRequest = new Request(targetUrl, {
      method: request.method,
      headers: request.headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
      redirect: 'manual',
    });

    return fetch(upstreamRequest);
  },
};
