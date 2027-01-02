#!/usr/bin/env bash
set -euo pipefail

# One-time setup on the Azure B2s (2 vCPU / 4 GB RAM, Ubuntu 24.04) VM.
# Installs: 2 GB swap, k3s (without bundled Traefik), ingress-nginx, and cloudflared.

echo "==> 1) Adding 2 GB swap safety net..."
if ! swapon --show | grep -q '/swapfile'; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

echo "==> 2) Installing k3s (disable traefik — we use ingress-nginx)..."
curl -sfL https://get.k3s.io | INSTALL_K3S_EXEC="--disable traefik --write-kubeconfig-mode 644" sh -
sudo k3s kubectl wait --for=condition=Ready node --all --timeout=120s

echo "==> 3) Installing ingress-nginx (bound locally for cloudflared on 127.0.0.1:80)..."
sudo k3s kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/baremetal/deploy.yaml
sudo k3s kubectl patch svc ingress-nginx-controller -n ingress-nginx \
  -p '{"spec":{"ports":[{"name":"http","port":80,"targetPort":"http","nodePort":30080},{"name":"https","port":443,"targetPort":"https","nodePort":30443}]}}'
sudo k3s kubectl rollout status deployment/ingress-nginx-controller -n ingress-nginx --timeout=180s

echo "==> 4) Installing cloudflared (Cloudflare Tunnel — eliminates paid Azure Public IPv4!)..."
curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb -o /tmp/cloudflared.deb
sudo dpkg -i /tmp/cloudflared.deb
rm -f /tmp/cloudflared.deb

echo "==> 5) Creating /etc/flowent directory for idle-deallocate config..."
sudo mkdir -p /etc/flowent

echo "Done! Next steps:"
echo "  1. Authenticate & configure cloudflared tunnel (see deploy/azure/README.md)"
echo "  2. Apply deploy/azure/k8s-manifests/ (deps, secrets, apps, ingress)"
echo "  3. Enable flowent-idle.timer for 15-min auto-deallocate ($0/hr compute!)"
