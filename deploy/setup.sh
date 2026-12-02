#!/usr/bin/env bash
# One-shot deploy for a fresh Ubuntu 22.04/24.04 VM (Oracle Cloud Always Free, AWS, GCP, ...).
# Usage (on the VM):
#   curl -fsSL https://raw.githubusercontent.com/triptiskillz/hotel-offer-orchestrator/main/deploy/setup.sh | bash
# Re-running it pulls the latest code and redeploys.
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/triptiskillz/hotel-offer-orchestrator.git}"
APP_DIR="${APP_DIR:-$HOME/hotel-offer-orchestrator}"
API_PORT="${API_PORT:-3000}"

log() { echo -e "\n\033[1;34m==> $*\033[0m"; }

# 1. Docker
if ! command -v docker >/dev/null 2>&1; then
  log "Installing Docker"
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi
DOCKER="docker"
docker info >/dev/null 2>&1 || DOCKER="sudo docker"

# 2. Swap (helps small 1 GB VMs; harmless on bigger ones)
if [ "$(swapon --show | wc -l)" -eq 0 ]; then
  log "Adding 2 GB swap"
  sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
  sudo mkswap /swapfile >/dev/null && sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

# 3. OS firewall: Oracle's Ubuntu images block everything except SSH via iptables
if sudo iptables -L INPUT -n 2>/dev/null | grep -q "REJECT"; then
  if ! sudo iptables -C INPUT -p tcp --dport "$API_PORT" -j ACCEPT 2>/dev/null; then
    log "Opening port $API_PORT in iptables"
    sudo iptables -I INPUT 1 -p tcp --dport "$API_PORT" -j ACCEPT
    if command -v netfilter-persistent >/dev/null 2>&1; then sudo netfilter-persistent save; fi
  fi
fi

# 4. Code
if [ -d "$APP_DIR/.git" ]; then
  log "Updating code"
  git -C "$APP_DIR" pull --ff-only
else
  log "Cloning $REPO_URL"
  sudo apt-get install -y git >/dev/null 2>&1 || true
  git clone "$REPO_URL" "$APP_DIR"
fi

# 5. Start the stack
log "Building and starting containers (first run takes a few minutes)"
cd "$APP_DIR"
API_PORT="$API_PORT" $DOCKER compose up -d --build

# 6. Wait for the API
log "Waiting for the API to become healthy"
for _ in $(seq 1 60); do
  if curl -fsS "http://localhost:$API_PORT/health" >/dev/null 2>&1; then
    PUBLIC_IP="$(curl -fsS https://api.ipify.org 2>/dev/null || echo '<server-ip>')"
    log "Deployed!"
    echo "  Hotels:  http://$PUBLIC_IP:$API_PORT/api/hotels?city=delhi"
    echo "  Health:  http://$PUBLIC_IP:$API_PORT/health"
    echo "  (If it doesn't open from your browser, allow TCP $API_PORT in the cloud firewall / security list.)"
    exit 0
  fi
  sleep 5
done
echo "API did not become healthy in time. Check logs with: $DOCKER compose logs api worker" >&2
exit 1
