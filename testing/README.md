# Flowent Local Scalability Testing (`testing/`)

Yeh folder **dono** scalability tests ko existing `k8s/` folder se bilkul alag rakhta hai (`k8s/`, `portfolio/`, aur `skaffold*.yaml` 100% untouched hain — production/AWS EKS proof ke liye).

## Folder Structure

```text
testing/
├── shared/
│   ├── deps.yml                  # Test A ke liye in-cluster Mongo, Redis, RabbitMQ ($0)
│   ├── local-secrets.yml         # Dummy local-only secrets (NO real API keys)
│   └── build-local-images.ps1    # :local Docker images build (+ optional k3d/kind/minikube load)
├── hpa-test/                     # TEST A: Real Local K8s + HPA + k6 (1,000 -> 2,000 VUs)
│   ├── apps.yml                  # Deployments + Services + RBAC + HPA (fast scale-up)
│   ├── ingress.yml               # Localhost Ingress (no *.projectrs.me CORS lock)
│   ├── seed-and-token.mjs        # Mongo me real test user + project seed + valid JWT print
│   ├── loadtest-1000.js          # 1,000 VU k6 benchmark (checks loggedIn === true)
│   └── loadtest-ladder.js        # Stepping ladder (500 -> 1000 -> 1500 -> 2000 VUs)
└── kwok-test/                    # TEST B: KWOK 1,000 Sandbox Pods Lifecycle
    ├── kwok-nodes.yml            # 10 fake worker nodes (160 vCPU / 640 GiB total)
    ├── deps-compose.yml          # Local Mongo + Redis (notify-keyspace-events Ex)
    ├── start-sandbox-server.ps1  # Real sandbox/server locally pointed at KWOK cluster
    ├── burst-1000-sandboxes.mjs  # 1,000 distinct projects + POST /api/sandbox/start burst
    └── expire-all-sandboxes.ps1  # Redis TTL 15s set karke auto-cleanup trigger (no code change)
```

---

## TEST A: Local Kubernetes + HPA + `k6` (1,000+ Virtual Users)

> **Goal:** Prove stateless services (`auth`, `sandbox`, `router`, `ai`) survive `1,000+` concurrent virtual users with `<1%` error rate aur Kubernetes **HPA** replicas automatically scale karta hai.

### Step 1: Local images build karo
`capstone/` root folder se chalao:
```powershell
# Docker Desktop K8s ke liye:
.\testing\shared\build-local-images.ps1

# Agar k3d use kar rahe ho:
.\testing\shared\build-local-images.ps1 -ClusterType k3d -ClusterName flowent-hpa

# Agar minikube use kar rahe ho:
.\testing\shared\build-local-images.ps1 -ClusterType minikube
```

### Step 2: Metrics Server + Ingress-NGINX ensure karo
```powershell
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
kubectl patch deployment metrics-server -n kube-system --type='json' -p='[{"op":"add","path":"/spec/template/spec/containers/0/args/-","value":"--kubelet-insecure-tls"}]'

# Agar ingress-nginx installed nahi hai:
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/cloud/deploy.yaml
```

### Step 3: Dependencies + Secrets + Apps + HPA + Ingress apply karo
```powershell
kubectl apply -f testing/shared/deps.yml
kubectl apply -f testing/shared/local-secrets.yml
kubectl apply -f testing/hpa-test/apps.yml
kubectl apply -f testing/hpa-test/ingress.yml

kubectl get pods -w
```
*(Wait karo jab tak `mongo`, `redis`, `rabbitmq`, `auth`, `sandbox`, `router`, `ai` sab `Running` & `1/1 Ready` na ho jaayein.)*

### Step 4: Test User Seed + JWT Generate karo
Pehle ek baar `auth/` dependencies install kar lena (agar `node_modules` nahi hai):
```powershell
Push-Location auth; npm install; Pop-Location
```
Ek alag terminal mein Mongo port-forward chalao:
```powershell
kubectl port-forward svc/mongo-service 27017:27017
```
Doosre terminal mein:
```powershell
node testing/hpa-test/seed-and-token.mjs
```
Output se `TEST_JWT=...` copy kar lo.

### Step 5: HPA Watch Start + `k6` Run karo
Terminal A (screenshot ke liye khula rakho):
```powershell
kubectl get hpa -w
```
Terminal B (`1,000 VUs` test):
```powershell
$env:TEST_JWT = "<paste-jwt-here>"
$env:BASE_URL = "http://127.0.0.1"
k6 run --summary-export=testing/hpa-test/k6-summary-1000.json testing/hpa-test/loadtest-1000.js
```
> Agar `http://127.0.0.1` ingress pe nahi khul raha ho (e.g. `k3d`/`minikube`), to ingress service port-forward karke `$env:BASE_URL="http://127.0.0.1:8080"` use kar lena:
> `kubectl port-forward -n ingress-nginx svc/ingress-nginx-controller 8080:80`

### Step 6 (Optional — Highest Resume Number): Stepping Ladder Run karo
```powershell
k6 run --summary-export=testing/hpa-test/k6-summary-ladder.json testing/hpa-test/loadtest-ladder.js
```
Yeh `500 → 1000 → 1500 → 2000 VUs` test karega. Jis highest VU pe `http_req_failed < 1%` aur `p(95) < 500ms` aaye, wahi apna best resume number likhna!

### Screenshots to Save (Test A)
1. `k6` final summary (`VUs`, `http_reqs`, `p(95)`, `http_req_failed`).
2. `kubectl get hpa -w` showing replicas climbing (`1 -> 4` etc.).

---

## TEST B: KWOK — 1,000 Dynamic Sandbox Pods Lifecycle

> **Important:** `kwokctl` sirf control plane simulate karta hai (no real kubelet/Docker runtime). Isliye **Mongo + Redis Docker Compose pe** aur **real `sandbox/server` local Node pe** chalega — `KUBECONFIG` ke through seedha `kwok-flowent-scale` API server pe **1,000 real Pod + 1,000 Service** objects banega aur Redis expiry pe wapas **0** ho jaayega!

### Step 1: KWOK Cluster + 10 Fake Nodes (160 vCPU / 640 GiB) banao
```powershell
kwokctl create cluster --name flowent-scale
kubectl config current-context   # should show: kwok-flowent-scale
kubectl apply -f testing/kwok-test/kwok-nodes.yml
kubectl get nodes
```
*(10 `kwok-node-*` nodes `Ready` dikhne chahiye.)*

### Step 2: Local Mongo + Redis Start karo
```powershell
docker compose -f testing/kwok-test/deps-compose.yml up -d
```
*(Agar Test A ka `kubectl port-forward svc/mongo-service 27017:27017` chal raha hai toh usko pehle `Ctrl+C` se band kar dena warna port 27017 conflict hoga.)*

### Step 3: Real `sandbox/server` Start karo (Terminal A)
Pehle ek baar `sandbox/server/` dependencies install kar lena (agar `node_modules` nahi hai):
```powershell
Push-Location sandbox/server; npm install; Pop-Location
```
Phir server start karo:
```powershell
.\testing\kwok-test\start-sandbox-server.ps1
```

### Step 4: 1,000 Distinct Projects + Burst Start karo (Terminal B)
```powershell
node testing/kwok-test/burst-1000-sandboxes.mjs
```
*(Chhote sanity check ke liye pehle `$env:COUNT=50; node testing/kwok-test/burst-1000-sandboxes.mjs` chala ke dekh sakte ho, phir `$env:COUNT=1000`!)*

Verify karo (aur **screenshot** lo!):
```powershell
(kubectl get pods --no-headers | Select-String "sandbox-pod").Count
(kubectl get svc --no-headers | Select-String "sandbox-service-").Count
kubectl get pods -o wide | Select-Object -First 20
```

### Step 5: Redis TTL Auto-Cleanup Verify karo (No App Code Change!)
```powershell
.\testing\kwok-test\expire-all-sandboxes.ps1
```
~25 seconds wait karke verify karo (aur **cleanup screenshot** lo!):
```powershell
(kubectl get pods --no-headers | Select-String "sandbox-pod").Count
(kubectl get svc --no-headers | Select-String "sandbox-service-").Count
```
Dono **`0`** aane chahiye!

### Cleanup (Tests khatam hone ke baad)
```powershell
# Test B cleanup:
kwokctl delete cluster --name flowent-scale
docker compose -f testing/kwok-test/deps-compose.yml down

# Test A cleanup (optional):
kubectl delete -f testing/hpa-test/ingress.yml
kubectl delete -f testing/hpa-test/apps.yml
kubectl delete -f testing/shared/local-secrets.yml
kubectl delete -f testing/shared/deps.yml
```
