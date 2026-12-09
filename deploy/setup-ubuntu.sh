#!/usr/bin/env bash
# Script de preparação e blindagem inicial em VPS Ubuntu 22.04/24.04 para o Edital Hoje
set -euo pipefail

APP_DIR="/opt/editalhoje"

echo "==> 1. Verificando Node.js 22+..."
if ! command -v node >/dev/null 2>&1 || [ "$(node -p 'Number(process.versions.node.split(".")[0])')" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
node -v

echo "==> 2. Instalando firewall (UFW), Fail2Ban e atualizações de segurança automáticas..."
sudo apt-get update -y
sudo apt-get install -y ufw fail2ban unattended-upgrades
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
# Porta 3001 NUNCA fica exposta para a internet (acessível apenas localmente via Caddy/Nginx)
sudo ufw --force enable
sudo systemctl enable --now fail2ban

echo "==> 3. Preparando diretório ${APP_DIR}..."
sudo mkdir -p "${APP_DIR}/data/backups"
sudo chown -R www-data:www-data "${APP_DIR}"

if [ ! -f "${APP_DIR}/.env" ]; then
  sudo cp "${APP_DIR}/.env.example" "${APP_DIR}/.env"
  sudo chmod 600 "${APP_DIR}/.env"
  echo "ATENÇÃO: Edite ${APP_DIR}/.env e altere ADMIN_PASSWORD, SITE_URL e TRUST_PROXY=true!"
fi

echo "==> 4. Instalando serviço systemd..."
sudo cp "${APP_DIR}/deploy/editalhoje.service" /etc/systemd/system/editalhoje.service
sudo systemctl daemon-reload
sudo systemctl enable editalhoje
sudo systemctl restart editalhoje
sudo systemctl status editalhoje --no-pager

echo "==> 5. Agendando backup diário do SQLite (03:30)..."
(sudo crontab -u www-data -l 2>/dev/null | grep -v 'backup-banco.mjs'; echo "30 3 * * * /usr/bin/node ${APP_DIR}/scripts/backup-banco.mjs >/dev/null 2>&1") | sudo crontab -u www-data -

echo "==> Concluído! Teste local: curl http://127.0.0.1:3001/api/health"
