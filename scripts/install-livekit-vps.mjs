#!/usr/bin/env node
/**
 * Install the open-source LiveKit server on the existing VPS.
 * Signaling stays on localhost behind nginx. Keys are written on the server
 * and are not printed.
 */
import { Client } from "ssh2";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { godaddyEnvPath, ROOT } from "./secrets-path.mjs";

function parseEnvFile(filePath) {
  const out = {};
  if (!existsSync(filePath)) return out;
  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq !== -1) {
      out[t.slice(0, eq).trim().toLowerCase()] = t.slice(eq + 1).trim();
      continue;
    }
    const parts = t.split(/\s+/);
    if (parts.length >= 2) out[parts[0].toLowerCase()] = parts.slice(1).join(" ");
  }
  return out;
}

function loadSsh() {
  const gd = parseEnvFile(godaddyEnvPath());
  const localPath = path.join(ROOT, ".local", "godaddy-vps.json");
  const local = existsSync(localPath) ? JSON.parse(readFileSync(localPath, "utf8")) : {};
  const host = gd.vps_ip || gd.host || gd.ip || local.ip;
  const password = gd.ssh_pass || gd.ssh_password || gd.vps_pass || gd.pass_ssh || gd.pass;
  if (!/^(?:\d{1,3}\.){3}\d{1,3}$/.test(String(host || ""))) throw new Error("Missing VPS IP");
  if (!password || /YOUR_|PLACEHOLDER|HERE/i.test(password)) throw new Error("Missing VPS SSH password");
  return { host, password, user: gd.ssh_user || gd.user_ssh || local.sshUser || "root", port: Number(gd.ssh_port || local.sshPort || 22) };
}

function sshExec(conn, command) {
  return new Promise((resolve, reject) => {
    conn.exec(command, (err, stream) => {
      if (err) return reject(err);
      let stderr = "";
      let stdout = "";
      stream
        .on("close", (code) => {
          if (code === 0) resolve(stdout);
          else reject(new Error(`SSH failed (${code}): ${stderr.slice(0, 2000)}`));
        })
        .on("data", (d) => { stdout += d.toString(); process.stdout.write(d); });
      stream.stderr.on("data", (d) => { stderr += d.toString(); process.stderr.write(d); });
    });
  });
}

const remote = String.raw`set -eu
echo "MEM $(free -m | awk 'NR==2{print $3"/"$2}')"
if [ ! -x /usr/local/bin/livekit-server ]; then
  url=$(curl -fsSL https://api.github.com/repos/livekit/livekit/releases/latest | node -e "let s='';process.stdin.on('data',d=>s+=d);process.stdin.on('end',()=>{const j=JSON.parse(s); const a=(j.assets||[]).find(x=>/linux_amd64/.test(x.name)&&x.name.endsWith('.tar.gz')); if(!a){process.stderr.write('no linux asset'); process.exit(1);} process.stdout.write(a.browser_download_url);})")
  curl -fsSL "$url" -o /tmp/livekit.tgz
  rm -rf /tmp/livekit-unpack && mkdir -p /tmp/livekit-unpack
  tar -xzf /tmp/livekit.tgz -C /tmp/livekit-unpack
  bin=$(find /tmp/livekit-unpack -type f -name livekit-server | head -n 1)
  [ -n "$bin" ]
  sudo install -m 0755 "$bin" /usr/local/bin/livekit-server
  rm -rf /tmp/livekit-unpack /tmp/livekit.tgz
fi
if [ ! -f /etc/livekit.yaml ]; then
  key=$(openssl rand -hex 12)
  secret=$(openssl rand -hex 32)
  umask 077
  tmp=$(mktemp)
  cat > "$tmp" << EOF
port: 7880
rtc:
  tcp_port: 7881
  port_range_start: 50000
  port_range_end: 50100
  use_external_ip: true
keys:
  $key: $secret
EOF
  sudo install -m 600 "$tmp" /etc/livekit.yaml
  rm -f "$tmp"
  envf=/var/www/vndrly/.env.production
  sudo touch "$envf"
  sudo sed -i '/^LIVEKIT_URL=/d; /^LIVEKIT_API_KEY=/d; /^LIVEKIT_API_SECRET=/d' "$envf"
  printf 'LIVEKIT_URL=%s\nLIVEKIT_API_KEY=%s\nLIVEKIT_API_SECRET=%s\n' 'wss://vndrly.ai/livekit' "$key" "$secret" | sudo tee -a "$envf" >/dev/null
  echo CONFIGURED
else
  echo CONFIG_KEPT
fi
sudo tee /etc/systemd/system/livekit.service >/dev/null << 'EOF'
[Unit]
Description=LiveKit
After=network.target

[Service]
ExecStart=/usr/local/bin/livekit-server --config /etc/livekit.yaml
Restart=always
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable livekit
sudo systemctl restart livekit
if command -v ufw >/dev/null && sudo ufw status | grep -q 'Status: active'; then
  sudo ufw allow 50000:50100/udp
  sudo ufw allow 7881/tcp
fi
sudo python3 - << 'PY'
from pathlib import Path
p = Path("/etc/nginx/sites-available/vndrly.ai")
text = p.read_text()
block = """
    location /livekit/ {
        proxy_pass http://127.0.0.1:7880/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 86400s;
        proxy_send_timeout 86400s;
        proxy_buffering off;
    }

"""
if "location /livekit/" not in text:
    needle = "    location /api/ {"
    if needle not in text:
        raise SystemExit("nginx api location missing")
    text = text.replace(needle, block + needle, 1)
text = text.replace(
    "connect-src 'self' https://api.openai.com",
    "connect-src 'self' https://132.148.73.240 wss://132.148.73.240 https://api.openai.com",
)
p.write_text(text)
PY
sudo nginx -t
sudo systemctl reload nginx
sleep 1
sudo systemctl is-active livekit
curl -s -o /dev/null -w "SIGNAL_%{http_code}\n" http://127.0.0.1:7880/
echo LIVEKIT_READY
`;

const cfg = loadSsh();
const conn = await new Promise((resolve, reject) => {
  const client = new Client();
  client.on("ready", () => resolve(client)).on("error", reject).connect({
    host: cfg.host, port: cfg.port, username: cfg.user, password: cfg.password, readyTimeout: 60000,
  });
});
try {
  await sshExec(conn, remote);
} finally {
  conn.end();
}
