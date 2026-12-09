# Guia Prático — Como Subir o Edital Hoje ao Ar

Este guia mostra os **3 caminhos mais simples** para publicar o **Edital Hoje** com domínio próprio, HTTPS grátis, Robô IA rodando 3x ao dia e Google AdSense.

> **Importante antes de subir:** sempre altere a senha padrão do `/admin` (`ADMIN_PASSWORD`) para uma senha forte exclusiva.

---

## Caminho 1 — Mais Rápido: Render (Deploy 1-clique com `render.yaml`)

1. Crie uma conta gratuita no **GitHub** e envie a pasta limpa `release/editalhoje-pronto-para-subir/` (ou a raiz do projeto) para um repositório privado.
2. Crie uma conta no **Render** (`https://render.com`), clique em **New → Blueprint** e escolha seu repositório.
3. O Render lerá o arquivo `render.yaml` automaticamente e configurará:
   - Container `Dockerfile` (Node.js 22 Alpine, zero `npm install`);
   - Disco persistente em `/var/data` para salvar o banco SQLite sem perder artigos ao reiniciar;
   - Monitoramento em `/api/health` e HTTPS grátis automático.
4. No painel de variáveis do Render, preencha:
   - `SITE_URL` = `https://seudominio.com.br`
   - `ADMIN_EMAIL` = seu e-mail
   - `ADMIN_PASSWORD` = senha forte (ex.: 14+ caracteres)
   - `GEMINI_API_KEY` *(opcional — para redação longa com Google Gemini)*
   - `ADSENSE_PUBLISHER_ID` *(opcional — ex.: `ca-pub-1234567890123456`)*
5. Em **Settings → Custom Domains**, conecte seu domínio (Registro.br / Cloudflare).

---

## Caminho 2 — Docker Compose (VPS / Servidor Próprio / Cloud)

1. Envie o arquivo `release/EditalHoje-producao.zip` para o servidor e descompacte:
   ```bash
   unzip EditalHoje-producao.zip -d /opt/editalhoje
   cd /opt/editalhoje
   cp .env.example .env
   nano .env   # troque SITE_URL, ADMIN_EMAIL e ADMIN_PASSWORD
   ```
2. Suba com um único comando:
   ```bash
   docker compose -f deploy/docker-compose.yml up -d --build
   ```
3. Aponte seu domínio com `deploy/Caddyfile.example` (HTTPS automático) ou `deploy/nginx.conf.example`.

---

## Caminho 3 — VPS Ubuntu Direto (sem Docker)

1. Envie `release/EditalHoje-producao.zip` para `/opt/editalhoje` e descompacte.
2. Copie `.env.example` para `.env` e configure `SITE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` e `FORCE_HTTPS=true`.
3. Execute o script pronto de instalação:
   ```bash
   chmod +x /opt/editalhoje/deploy/setup-ubuntu.sh
   sudo /opt/editalhoje/deploy/setup-ubuntu.sh
   ```
4. Ative o proxy reverso com HTTPS usando `deploy/Caddyfile.example` ou `deploy/nginx.conf.example`.

---

## Checklist Pós-Publicação (Google + Monetização)

1. **Saúde do servidor:** abra `https://seudominio.com.br/api/health` — deve retornar `{"status":"ok","service":"Edital Hoje","publishedArticles":38}`.
2. **Painel Editorial:** acesse `https://seudominio.com.br/admin`, entre com sua nova senha e verifique a aba **Robô IA (3x/dia)** (`08:00 · 13:00 · 19:00` BRT).
3. **Google Search Console:** cadastre seu domínio e envie o mapa automático `https://seudominio.com.br/sitemap.xml`.
4. **Google AdSense:**
   - Revise `/sobre`, `/politica-de-privacidade`, `/termos-de-uso` e `/contato`.
   - Quando aprovado, cole seu `ca-pub-XXXXXXXXXXXXXXXX` em `/admin` → **AdSense & SEO**.
   - Confirme em `https://seudominio.com.br/ads.txt` que sua linha oficial foi gerada automaticamente.
