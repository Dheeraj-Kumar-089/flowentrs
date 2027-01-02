# Flowent — Azure for Students (`$100/yr`, NO Card, ~12 Months!) Deployment Guide

> **Goal:** Render-jaisa **auto-wake on visit + 15-min idle auto-deallocate** architecture on Azure for Students (`$100` free credit, **₹0 out of pocket, NO credit card**).  
> **Protected files:** `k8s/`, `portfolio/`, `skaffold*.yaml`, aur `EKS-deployment.html` bilkul untouched hain!

---

## Architecture (`~$31 / $100` Credit for 1 Full Year @ ~50 demo hrs!)

- **Frontend:** Cloudflare Pages / Netlify / Vercel (`$0`, **24/7 LIVE**).
- **Wake API:** Azure Functions Consumption (`$0`, **Managed Identity** — `GET /api/status`, `POST /api/start`, exact mirror of `portfolio/wake/handler.mjs`).
- **Backend VM:** Single **`Standard_B2s`** (`2 vCPU / 4 GB RAM`, Ubuntu 24.04) running `k3s` + `ingress-nginx` + `redis` + `rabbitmq` + Flowent services (`1–2` replicas HPA).
- **Zero Public IPv4:** **`cloudflared`** (Cloudflare Tunnel) connects outbound to Cloudflare Edge → **saves `$44/yr`!**
- **Flat Sandbox SSL:** `SANDBOX_HOST_STYLE=flat` (`preview-<id>.projectrs.me` / `agent-<id>.projectrs.me`) works automatically under **Cloudflare Free 1-level Universal SSL (`*.projectrs.me`)**.
- **15-min Auto-Deallocate:** `systemd` timer (`flowent-idle.timer`) calls Azure ARM `/deallocate` via the VM's Managed Identity → compute billing drops to **`$0.00/hr`!**

---

## Step 1: Azure `B2s` VM Banao (Central India — low latency!)

1. Azure Portal → **Virtual machines → Create → Azure virtual machine**
2. **Basics:**
   - Resource Group: `flowent-rg`
   - VM Name: `flowent-k3s`
   - Region: **`Central India`** *(or South India)*
   - Image: **Ubuntu Server 24.04 LTS - x64 Gen2**
   - Size: **`Standard_B2s`** (`2 vCPUs, 4 GiB memory`)
   - Authentication: **SSH public key** (save `.pem` safely — NEVER commit!)
   - Inbound ports: **SSH (22)** *(only temporarily during setup!)*
3. **Disks:**
   - OS disk type: **Standard SSD** (`E4`, `30 GB`) — `~$2.40/mo` *(or **Standard HDD `S4`**, `~$1.50/mo`, if you want max credit left!)*
4. **Networking:**
   - Leave Public IP enabled **only for Step 3 setup** — we will **delete it in Step 5** so Public IPv4 = **`$0.00/mo`!**
5. **Management:**
   - Enable **System assigned managed identity** → **ON**!
   - Enable **Auto-shutdown** → **ON** (backup safety net, e.g. `12:00 AM IST`!).
6. Click **Review + create → Create**.

### Least-Privilege Permission (Self-Deallocate ke liye)
- VM page → **Identity → Azure role assignments → Add role assignment**:
  - Scope: **Resource** (this VM only — `flowent-k3s`!)
  - Role: **`Virtual Machine Contributor`** *(or custom role with only `read`, `instanceView/read`, `deallocate/action`)*

---

## Step 2: Laptop se 7 `amd64` Images `ghcr.io` pe Push Karo (`$0`!)

```powershell
$env:GHCR_TOKEN = "<your-github-classic-PAT-with-write:packages>"
$env:GHCR_TOKEN | docker login ghcr.io -u <YOUR_GITHUB_USERNAME> --password-stdin
.\deploy\azure\build-push-ghcr.ps1 -GitHubUser "<YOUR_GITHUB_USERNAME>" -Tag "v1"
```
GitHub → **Profile → Packages** → sabhi 7 packages ko **Public** kar do (ya `k3s` mein `imagePullSecret` add karo).

---

## Step 3: VM pe `k3s` + `ingress-nginx` + `cloudflared` Install Karo

Laptop se scripts copy + run karo:
```powershell
$PEM = "$env:USERPROFILE\Downloads\flowent-k_key.pem"
$IP  = "<YOUR_VM_PUBLIC_IP>"

# (Windows SSH key permission fix — run once if SSH complains about permissions)
icacls $PEM /inheritance:r /grant:r "$($env:USERNAME):(R)"

# Copy deploy/azure to VM
scp -i $PEM -r deploy/azure "azureuser@${IP}:~/flowent-azure"

# SSH into VM
ssh -i $PEM "azureuser@${IP}"
```
VM ke andar:
```bash
chmod +x ~/flowent-azure/vm/*.sh
bash ~/flowent-azure/vm/setup-k3s.sh
```

---

## Step 4: Flowent Deploy Karo (`deploy/azure/k8s-manifests/`)

VM ke andar:
```bash
# Replace <GITHUB_USER> with your lowercase GitHub username
sed -i 's/<GITHUB_USER>/your-github-username/g' ~/flowent-azure/k8s-manifests/apps.yml

# Create real secrets.yml (NEVER commit this file!)
cp ~/flowent-azure/k8s-manifests/secrets.yml.example ~/flowent-azure/k8s-manifests/secrets.yml
nano ~/flowent-azure/k8s-manifests/secrets.yml

# Apply stack
sudo k3s kubectl apply -f ~/flowent-azure/k8s-manifests/deps.yml
sudo k3s kubectl apply -f ~/flowent-azure/k8s-manifests/secrets.yml
sudo k3s kubectl apply -f ~/flowent-azure/k8s-manifests/apps.yml
sudo k3s kubectl apply -f ~/flowent-azure/k8s-manifests/ingress.yml

sudo k3s kubectl get pods,hpa
```

---

## Step 5: Cloudflare Tunnel Setup + Public IP Delete (`$0/mo`!)

VM ke andar:
```bash
cloudflared tunnel login
cloudflared tunnel create flowent-azure

# Route DNS records to the tunnel (auto-creates proxied CNAMEs in Cloudflare!)
cloudflared tunnel route dns flowent-azure api.projectrs.me
cloudflared tunnel route dns flowent-azure "*.projectrs.me"

sudo mkdir -p /etc/cloudflared
sudo cp ~/.cloudflared/*.json /etc/cloudflared/
sudo cp ~/flowent-azure/cloudflare/config.yml.example /etc/cloudflared/config.yml
sudo nano /etc/cloudflared/config.yml   # paste your <TUNNEL_ID>

sudo cloudflared service install
sudo systemctl enable --now cloudflared
```
Verify from your browser: `https://api.projectrs.me/api/sandbox/health` → **`200 OK`!**

**Ab Public IP DELETE karo (saves `$44/yr`!):**
- Azure Portal → **`flowent-k3s` → Networking → Network interface → IP configurations → `ipconfig1` → Public IP address: Disassociate → Save**, phir Public IP resource ko **Delete** kar do!

---

## Step 6: 15-Min Idle Auto-Deallocate Enable Karo

VM ke andar:
```bash
sudo cp ~/flowent-azure/vm/idle-deallocate.sh /usr/local/bin/flowent-idle-deallocate.sh
sudo chmod +x /usr/local/bin/flowent-idle-deallocate.sh
sudo cp ~/flowent-azure/vm/flowent-idle.service /etc/systemd/system/
sudo cp ~/flowent-azure/vm/flowent-idle.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now flowent-idle.timer

# Verify timer is active:
sudo systemctl list-timers flowent-idle.timer
```

---

## Step 7: Azure Function Wake API Deploy Karo (`$0` Consumption Plan!)

1. Azure Portal → **Function App → Create**:
   - Hosting plan: **Consumption (Serverless)** (`1M free executions/mo`!)
   - Runtime: **Node.js 20 LTS**, Region: **`Central India`**
2. **Identity → System assigned → ON** → **Azure role assignments → Add**:
   - Scope: **Resource (`flowent-k3s` VM only!)**
   - Role: **`Virtual Machine Contributor`**
3. **Configuration → Application settings** add karo:
   - `SUBSCRIPTION_ID`
   - `RESOURCE_GROUP` (`flowent-rg`)
   - `VM_NAME` (`flowent-k3s`)
   - `SITE_ORIGIN` (`https://www.projectrs.me`)
4. Deploy code from `deploy/azure/wake-function/` (via VS Code Azure Functions extension or `func azure functionapp publish <APP_NAME>`).
5. Point frontend wake URL env to **`https://<APP_NAME>.azurewebsites.net/api`**!
   - `GET /api/status` → `{ "state": "stopped" | "pending" | "running" | "stopping" }`
   - `POST /api/start` → starts `flowent-k3s` and returns `202 { "state": "pending" }`!

---

## Quick Verification Checklist
- [ ] `https://api.projectrs.me/api/sandbox/health` returns `200 OK`
- [ ] Google OAuth login & sandbox preview (`preview-<id>.projectrs.me`) load over HTTPS
- [ ] Azure Public IPv4 resource is **deleted** (`$0`)
- [ ] `flowent-idle.timer` deallocates VM after 15 min idle (Portal shows **`Stopped (deallocated)`**)
- [ ] Azure Function `POST /api/start` boots VM back up and serves `200 OK` in ~60–90s!
