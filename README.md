<div align="center">

# Flowent

Flowent is a browser-based cloud IDE that spins up isolated, per-user React + Vite environments on demand inside a Kubernetes cluster. Each sandbox runs as a dedicated pod pre-loaded with a starter template. Users interact with a VS Code-style UI that includes a live preview pane, a file explorer, an integrated terminal, and an AI chat panel powered by Gemini via LangChain/LangGraph.

![Node.js](https://img.shields.io/badge/Node.js-20-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Kubernetes](https://img.shields.io/badge/Kubernetes-1.28+-326CE5?logo=kubernetes&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-containers-2496ED?logo=docker&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248?logo=mongodb&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-cloud-DC382D?logo=redis&logoColor=white)
![RabbitMQ](https://img.shields.io/badge/RabbitMQ-CloudAMQP-FF6600?logo=rabbitmq&logoColor=white)
![Gemini](https://img.shields.io/badge/Gemini-3.6--flash-4285F4)
![LangChain and LangGraph](https://img.shields.io/badge/LangChain-LangGraph-1C3C3C?logo=langchain&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![AWS](https://img.shields.io/badge/AWS-S3%20%7C%20EC2%20%7C%20ECR%20%7C%20CloudFront%20%7C%20API%20Gateway%20%7C%20Lambda-232F3E?logo=amazonaws&logoColor=white)
![Azure](https://img.shields.io/badge/Azure-VM%20%7C%20k3s%20%7C%20Functions-0078D4?logo=microsoftazure&logoColor=white)
![Cloudflare](https://img.shields.io/badge/Cloudflare-Tunnel%20%7C%20Workers-F38020?logo=cloudflare&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-terminal-010101?logo=socketdotio&logoColor=white)
![Google OAuth](https://img.shields.io/badge/Google-OAuth_2.0-4285F4?logo=google&logoColor=white)
![JWT](https://img.shields.io/badge/JWT-authentication-000000?logo=jsonwebtokens&logoColor=white)
![NGINX](https://img.shields.io/badge/NGINX-Ingress-009639?logo=nginx&logoColor=white)
![Skaffold](https://img.shields.io/badge/build-skaffold-00ADD8)

The AI agent reads, creates, and updates files directly inside the running pod in real time, triggering Vite's HMR so changes appear instantly in the preview without a full reload.

</div>

> **CORE VALUE PROPOSITION**
>
> Spin up a production-quality React sandbox in one click, describe what you want to build in plain English, and watch the AI write and hot-reload the code while you observe it live in the same browser tab.

## The Problem & Solution

**The Problem:** Starting a frontend project usually means installing dependencies, configuring a development environment, and switching between an editor, terminal, browser, and AI chat.

**The Solution:** Flowent brings everything into one browser workspace. Each project runs in its own Kubernetes sandbox with a live preview, file explorer, terminal, and AI assistant that can read, edit, and validate code. Workspace files sync to S3 so projects can be reopened later.

## Target users

- Frontend developers who want a zero-setup coding environment
- Students & learners exploring React without local toolchain pain
- Educators running classes where each student needs a working sandbox in seconds

## Architecture

- **Frontend:** React, Vite, and Tailwind CSS. Provides the workspace UI, live preview, terminal, and AI chat.
- **Backend:** Node.js services handle Google sign-in, projects, sandbox creation, request routing, and AI orchestration through LangChain.
- **Sandbox:** Each pod runs a React/Vite app, a file and terminal agent, and an S3 sync agent sharing the same workspace.
- **Storage:** MongoDB stores users and project metadata, Redis tracks sandbox activity, and S3 stores workspace files.

```mermaid
flowchart TD
    UI["Browser: React frontend"] --> Ingress["NGINX ingress"]

    subgraph Backend["Backend: Kubernetes / k3s"]
        Ingress --> Auth["Auth service"]
        Ingress --> Manager["Sandbox manager"]
        Ingress --> AI["AI orchestration"]
        Ingress --> Router["Sandbox router"]

        Manager -->|Creates| Pod
        Router -->|Preview| App
        Router -->|Files and terminal| Agent
        AI -->|Read, edit, validate| Agent

        subgraph Pod["Sandbox pod: shared workspace"]
            App["React + Vite"]
            Agent["File and terminal agent"]
            Sync["S3 sync agent"]
        end
    end

    Auth --> Mongo[("MongoDB")]
    Manager --> Mongo
    Manager --> Redis[("Redis")]
    Router --> Redis
    Sync <-->|Save and restore| S3[("S3 workspace storage")]
    AI --> Models["Gemini / Groq / OpenRouter"]
    Auth --> Queue["RabbitMQ"]
    Queue -.-> Notify["Optional email notification service"]
```

Two deployment setups are included in the repository:

- **Azure for Students (`deploy/azure/`):** Single `Standard_B2s` VM (`2 vCPU / 4 GB RAM`) running `k3s`, `ingress-nginx`, Redis, RabbitMQ, and Flowent services using GHCR images. Uses **Cloudflare Tunnel** (no public IPv4 cost), a **Cloudflare Worker** API proxy, flat sandbox hostnames (`preview-<id>.projectrs.me` / `agent-<id>.projectrs.me`) for free 1-level SSL, an **Azure Functions** wake API using Managed Identity (`GET /api/status`, `POST /api/start`), and a `systemd` timer (`flowent-idle.timer`) that auto-deallocates the VM after 15 minutes of inactivity.
- **AWS / EKS Kubernetes (`k8s/`):** Existing Kubernetes manifests (HPA, Cluster Autoscaler, RBAC, ingress) are preserved in `k8s/`. The previous S3/CloudFront + EC2 k3s + Lambda wake setup (`portfolio/`) is kept locally and not currently tracked on this branch.

The notification service is included in the repository but is not enabled in these deployments.

## Reliability & Lifecycle Improvements

- **Compensating rollback on sandbox startup:** `POST /api/sandbox/start` uses `Promise.allSettled` to create the pod, service, and Redis TTL key. If any step fails, it automatically rolls back the already-created resources so no orphaned pods, services, or keys are left behind.
- **Orphan sandbox reaper (`sandbox/server/src/kubernetes/reaper.js`):** Periodically scans sandbox pods (default: every `5 min` with a `2 min` grace window; configurable via `ORPHAN_REAPER_ENABLED`, `ORPHAN_REAPER_INTERVAL_MS`, and `ORPHAN_GRACE_MS`) and removes any pod/service whose Redis TTL key is missing—catching cases where expiry events were missed during restarts.
- **Multi-replica-safe Redis expiry cleanup:** The expiry listener filters for `sandbox:*` keys, ignores `404` responses when multiple replicas handle the same expiry event, and logs a warning instead of crashing when `notify-keyspace-events` cannot be set dynamically.

## Scalability & Load Testing Results

Full details and methodology are documented in [`benchmarks/RESULTS.md`](benchmarks/RESULTS.md).

| Benchmark | Workload | Peak Result | Reliability | Key Outcome |
| :--- | :--- | :--- | :--- | :--- |
| **Test A (`k6` + Local K8s HPA)** | Stateless APIs (`/api/auth/me`, `/api/sandbox/project`, `/api/sandbox/health`) | **1,000 concurrent VUs** • **91,866 reqs** • **458.35 req/s** | **0.16% error rate** (`147 / 91,866`) • **99.87% checks passed** | Cut errors **`35.63% → 0.16%`** and `p(95)` **`18.24s → 1.86s`**; HPA scaled **`auth` `1 → 4`** and **`sandbox` `1 → 5`**. |
| **Test B (`KWOK` 10-Node Sim)** | Dynamic 3-container sandbox pods + Services + Redis TTL expiry | **1,000 `3/3 Running` pods + 1,000 Services** (`160 vCPU / 640 GiB`) | **`Failed: 0`** • Burst `p50: 555ms`, `p95: 1,771ms` (`30.09s`) | Verified full lifecycle **`0 → 1,000 → 0`** via Redis expiry (`228` created / `772` reused). |

### Test A: Before vs After Tuning (`1,000` Concurrent VUs)

| Metric | Run 1 (Before Tuning) | Run 2 (After Tuning) |
| :--- | ---: | ---: |
| **Total HTTP Requests** | `20,906` | **`91,866`** (`4.4×`) |
| **Throughput (RPS)** | `141.39 req/s` | **`458.35 req/s`** (`3.2×`) |
| **Checks Succeeded** | `70.82%` | **`99.87%`** (`122,340 / 122,488`) |
| **Auth `/api/auth/me`** | `90%` (`683` failed) | **`99.997%`** (`30,621 / 30,622`) |
| **HTTP Error Rate** | `35.63%` | **`0.16%`** |
| **Median / `p(95)` Latency** | `380.63 ms` / `18.24 s` | **`322.09 ms`** / **`1.86 s`** |
| **HPA Replicas** | `auth` `1 → 4`, `sandbox` `1 → 3` | **`auth` `1 → 4`, `sandbox` `1 → 5`** |

*Key fixes from Run 1 → Run 2:* increased liveness probe timeout (`1s → 10s`, `failureThreshold: 6`) to stop Kubelet kills under load, raised CPU limits (`300m → 1000m`, keeping `100m` request for HPA scaling), and raised `sandbox-hpa` `maxReplicas` from `3 → 5`.

## Setup & Deployment

### 1. Backend

**Option A — Azure (`k3s` + Cloudflare Tunnel + Auto-Wake):**
1. Follow [`deploy/azure/README.md`](deploy/azure/README.md) to set up the `Standard_B2s` VM, `k3s`, Cloudflare Tunnel/Worker, GHCR images (`deploy/azure/build-push-ghcr.ps1`), idle auto-deallocate timer, and Azure Functions wake API.
2. Copy [`deploy/azure/k8s-manifests/secrets.yml.example`](deploy/azure/k8s-manifests/secrets.yml.example) to `secrets.yml` **on the VM only** and fill in real credentials.

**Option B — AWS / Existing Kubernetes Setup:**
1. Prepare a Kubernetes cluster, container registry, MongoDB, Redis, RabbitMQ, and an S3 workspace bucket.
2. Use [`k8s/secrets.yml.example`](k8s/secrets.yml.example) as a reference to configure database connections, Google OAuth, JWT, AI provider keys, and AWS credentials in Kubernetes Secrets.
3. Update the repository's domain, OAuth callback, ingress, image registry, and bucket settings for your own environment and apply the manifests in `k8s/`.

### 2. Frontend

With Node.js and npm installed:

```bash
cd frontend
npm ci
npm run dev
```

Open `http://localhost:5173`. The frontend requires a configured backend; its `/api` proxy points to `http://127.0.0.1:80` in `frontend/vite.config.js`. Auth and sandbox hostnames currently use `projectrs.me` and must match your environment.

## Directory Structure

- `frontend/`: Browser workspace and landing page.
- `auth/`: Google sign-in and JWT authentication.
- `ai-orchestration/`: AI agent, provider fallbacks, and code-editing tools.
- `sandbox/server/`: Project management, sandbox lifecycle, rollback, and orphan pod reaper (`reaper.js`).
- `sandbox/router/`: Preview and agent request routing.
- `sandbox/agent/`: File operations, build validation, and terminal access.
- `sandbox/template/`: React/Vite starter workspace.
- `sandbox/sync-agent/`: Workspace persistence in S3.
- `notification/`: RabbitMQ-based login email notifications.
- `deploy/azure/`: Azure `k3s` manifests, GHCR build script, Cloudflare Tunnel/Worker configs, idle auto-deallocate scripts, and Azure Functions wake API.
- `k8s/`: AWS/EKS Kubernetes manifests (preserved intact).
- `benchmarks/`: Full `k6` HPA and `KWOK` scalability benchmark report (`RESULTS.md`) and raw summary outputs.
- `testing/`: Local `k6` HPA and `KWOK` 1,000-sandbox load-testing scripts and manifests.

## Security Notes

- Keep API keys, database credentials, and JWT secrets on the backend. Never include them in the frontend build or commit local secret files.
- Configure HTTPS, OAuth callbacks, and allowed origins for your own domain before deployment.
