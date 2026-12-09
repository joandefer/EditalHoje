# Blindagem Anti-Ataque / Anti-Queda & Hospedagem de Baixo Custo

Este guia resume a **arquitetura em 4 camadas** para impedir invasões e ataques de derrubada (DDoS) no **Edital Hoje**, gastando o mínimo possível com domínio e servidor.

---

## Parte 1 — Defesa em 4 Camadas (para ninguém atacar nem derrubar o site)

### Camada 1 — Borda Gratuita: Cloudflare Free (`R$ 0/mês`) — **OBRIGATÓRIO**
Colocar o domínio atrás do **Cloudflare Free** (nuvem laranja ativada no DNS) é o maior ganho de segurança e economia que existe:
1. **Proteção DDoS ilimitada (L3/L4/L7):** absorve ataques volumétricos antes de chegarem ao seu servidor.
2. **IP real do servidor oculto:** o atacante vê apenas o IP do Cloudflare, nunca o IP real da sua VPS.
3. **Firewall WAF gratuito + Modo "Under Attack":** bloqueia bots maliciosos, SQLi/XSS na borda e permite ativar desafio automático em 1 clique caso sofra pico suspeito.
4. **CDN gratuita para imagens, CSS, JS, fontes e XML:** reduz em até 80% o consumo de CPU/banda do seu servidor.
5. **Cloudflare Zero Trust Access (Grátis até 50 usuários) no `/admin`:** trava a rota `/admin` e `/api/admin/*` exigindo um código enviado ao seu e-mail antes mesmo de a tela de login carregar. Assim, **nenhum hacker consegue sequer testar senhas no `/admin`**.
6. **SSL/TLS Strict + Certificado de Origem gratuito:** criptografia de ponta a ponta sem custo.

> **Dica de ouro (VPS):** use **Cloudflare Tunnel (`cloudflared`)** — assim você pode deixar até as portas `80` e `443` da VPS fechadas para a internet! O servidor fica 100% invisível para scanners e ataques diretos por IP.

### Camada 2 — Proxy Reverso & Sistema Operacional (quando usar VPS)
Já configurado em `deploy/nginx.conf.example` e `deploy/setup-ubuntu.sh`:
- **Firewall UFW:** bloqueia todas as portas de entrada exceto SSH (e 80/443 se não usar Cloudflare Tunnel). A porta `3001` do Node nunca fica exposta.
- **SSH apenas por chave (sem senha)** + **Fail2Ban** (bane automaticamente IPs que tentam força bruta no SSH).
- **Nginx `limit_req` e `limit_conn`:** limita 15 req/s por IP no site público, 5 tentativas/min no login e até 30 conexões simultâneas por IP.
- **Bloqueio instantâneo (HTTP 444)** de sondas automáticas (`.env`, `.git`, `wp-login.php`, `*.php`).
- **Atualizações de segurança automáticas** (`unattended-upgrades`) e serviço `systemd` com `Restart=always` e `ProtectSystem=strict`.

### Camada 3 — Blindagem dentro da Aplicação Node.js (JÁ IMPLEMENTADA)
Tudo abaixo já está ativo no código do `Edital Hoje`:
- **Anti-Slowloris e anti-payload gigante:** `headersTimeout` (10s), `requestTimeout` (15s), `keepAliveTimeout` (5s), `maxHeaderSize` (16 KB) e limite de JSON (128 KB).
- **Rate Limiter anti-flood e anti-OOM:** limite global (`120 req/min` por IP), busca (`30 req/min`), alertas/contato e login (`15/10min`), com teto de `20.000` buckets em memória para impedir queda por falta de RAM.
- **Anti-IP Spoofing:** só aceita `CF-Connecting-IP` / `X-Forwarded-For` quando `TRUST_PROXY=true`.
- **Anti-SSRF nos feeds RSS:** `isSafeExternalUrl()` bloqueia `localhost`, `127.*`, redes privadas (`10.*`, `192.168.*`, `172.16-31.*`) e metadados de nuvem (`169.254.169.254`), além de limitar cada feed a `2 MB`.
- **Anti-XSS, Anti-CSRF e Anti-SQLi:** consultas 100% parametrizadas no SQLite, CSP estrito com `nonce` único por requisição, Trusted Types, zero `innerHTML`, `scrypt` para senhas, cookie `HttpOnly` (`__Host-` em HTTPS), Fetch Metadata e token CSRF `timingSafeEqual`.
- **Zero dependências `npm`:** não há risco de ataque de cadeia de suprimentos (pacote malicioso em `node_modules`).

### Camada 4 — Continuidade, Backup e Monitoramento (`R$ 0/mês`)
- **Backup automático diário do SQLite:** `npm.cmd run backup` (`scripts/backup-banco.mjs`) cria snapshot consistente via `VACUUM INTO` com retenção automática de 7 dias (já agendado no cron em `deploy/setup-ubuntu.sh`).
- **Monitoramento de queda gratuito:** cadastre `https://seudominio.com.br/api/health` no **UptimeRobot** ou **Better Stack** (planos gratuitos) para receber alerta no e-mail/Telegram em segundos se o site oscilar.

---

## Parte 2 — Domínio e Hospedagem com o Menor Custo Possível

Como o **Edital Hoje** roda em Node.js puro com SQLite embutido (zero Postgres externo, zero Redis, consumo típico de **~60 MB de RAM**), você consegue mantê-lo no ar com custo muito baixo.

### 1. Domínio `.com.br` mais barato e seguro (sem taxa extra)
- **Compre direto no Registro.br (`https://registro.br`):**
  - **1 ano:** **R$ 40,00** (~R$ 3,33/mês)
  - **2 anos:** **R$ 76,00** (~R$ 3,16/mês)
  - **5 anos:** **R$ 184,00** (~R$ 3,06/mês)
  - *Evite revendedores que cobram taxa extra ou renovação cara no 2º ano. Depois de comprar no Registro.br, apenas aponte os 2 servidores DNS para o **Cloudflare Free**.*

### 2. Comparativo de Hospedagem (Sempre Ligada 24/7 para o Robô IA 3x/dia + SEO)

| Opção | Custo Mensal Estimado | Servidor / Recursos | Melhor Para |
|---|---|---|---|
| **1. Oracle Cloud Always Free (ARM)** + Cloudflare Free | **R$ 0/mês** *(só paga o domínio R$ 40/ano)* | Até 4 vCPUs ARM + 24 GB RAM + 200 GB disco (região São Paulo/Vinhedo disponível) | **Custo quase zero absoluto** (exige cartão para verificação e paciência se a região estiver sem estoque de instância ARM na hora) |
| **2. Fly.io (São Paulo — `gru`)** + Cloudflare Free | **~US$ 3,85/mês** *(~R$ 22–25/mês com volume 1–2 GB)* | 1 vCPU compartilhada, 512 MB RAM, volume persistente, **baixa latência no Brasil** | **Melhor equilíbrio entre simplicidade, velocidade no Brasil e preço baixo** |
| **3. Hostinger VPS KVM 1 (Brasil)** + Cloudflare Free | **~R$ 30 a R$ 40/mês** *(plano promocional; renovação ~R$ 60/mês)* | VPS dedicada com datacenter no Brasil, NVMe, acesso root completo | **Quem quer pagar em Reais/Pix** e hospedar tanto o **Edital Hoje** quanto o **ObraLink** na mesma VPS! |
| **4. Hetzner Cloud CAX11 (ARM)** + Cloudflare Free | **€6,49/mês** *(~R$ 40–45/mês)* | 2 vCPUs ARM, 4 GB RAM, 40 GB NVMe, 20 TB de tráfego | **Alta folga de RAM/tráfego** — aguenta tranquilamente vários portais + picos altos de tráfego do Google Discover |
| **5. Render Starter (`render.yaml`)** + Cloudflare Free | **US$ 7/mês + ~US$ 0,50 disco** *(~R$ 45/mês)* | 0.5 vCPU, 512 MB RAM, deploy 1-clique direto do GitHub | **Zero trabalho com Linux** (subir em 5 minutos sem abrir terminal) |

> **Atenção:** evite planos "gratuitos com hibernação" (como Render Free que dorme após 15 min), porque o **Robô IA 3x/dia** precisa do processo ativo e o Googlebot penaliza sites que demoram 30 segundos para acordar.

### Dica Extra de Economia (2 sites no preço de 1!)
Se você também for subir o **ObraLink** depois, uma única VPS de **R$ 30–45/mês** (Hostinger Brasil, Hetzner CAX11 ou Oracle Cloud Always Free) roda **Edital Hoje (porta 3001) + ObraLink (porta 3000)** simultaneamente com sobra de memória, usando o mesmo Caddy/Nginx e o mesmo Cloudflare Free!
