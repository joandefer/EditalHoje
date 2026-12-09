# Edital Hoje — Portal de Concursos Públicos (Abertos, Dezembro/2026 e 2027)

O **Edital Hoje** é um portal editorial tranquilo, rápido, seguro e pronto para produção com **SSR SEO nativo**, **Mapa Interativo do Brasil (27 UFs + Nacional)**, **Robô IA automático 3x ao dia**, **catálogo completo de editais recentes, dezembro/2026 e previstos 2027**, **matérias base**, **imagens editoriais reais**, **links oficiais** e estrutura preparada para **Google AdSense**.

## O que já vem pronto no portal

- **37 concursos verificados já cadastrados** divididos em 3 ciclos filtráveis na capa e no menu:
  - **Abertos (Últimos 2 meses):** editais recentes ativos (CAU-SC, CRC-PE, IF Sudeste MG, Pref. Osasco, Pref. Ibicoara, UFCA, FURG, Câmara de Ibiúna, Pref. Mucurici, Pref. Laranjal, TJ-SP, PM-MG, Pref. Salvador, SEDF, Pref. Recife, Ministério da Saúde).
  - **Previstos Dezembro/2026 (Banca Definida / Iminentes):** Receita Federal (FGV, 146 vagas), FIEB Barueri (INDEC), CRF-SP (Quadrix), IFNMG (Fundatec), IPAJM-ES (Fundatec), IGAM-MG (IBGP), CRO-MT, Sanemar Maricá, SEFAZ-RJ (Cebraspe) e TRT-7 Ceará (FCC).
  - **Previstos 2027 (PLOA 2027 — 53.530 vagas federais + grandes estaduais):** CNU 3 / MGI, INSS (~10 mil vagas solicitadas), Banco do Brasil, Caixa Econômica Federal, Banco Central (BCB), Polícia Federal & PRF, Correios, IBGE, Tribunais Federais (TRTs/TRFs) & MPU, PC-PR, Banrisul e DPE-RN.
- **Ficha completa em cada concurso:** site oficial do órgão, link oficial do edital/banca, lista de **Matérias Base**, foto editorial real por área (armazenada localmente em `public/assets/images/`), texto 100% original e FAQ em `JSON-LD`.
- **Robô IA 3x/dia (`08:00`, `13:00` e `19:00` BRT):** monitora 6 feeds RSS ativos (Concursos no Brasil, Estratégia Concursos, Gran Cursos Blog, Nova Concursos e Google News Abertos/Previstos), filtra apenas notícias dos últimos 60 dias e sintetiza artigos originais sem plágio.
- **Painel Editorial protegido (`/admin`):** login com `scrypt` + cookie `HttpOnly` + CSRF, editor completo de artigos, acionamento manual do robô IA, gestão de fontes RSS e configuração do Google AdSense com `/ads.txt` automático.

## Como rodar localmente (Windows / Linux / macOS)

Requisitos: **Node.js 22.13+** (usa `node:sqlite` nativo, zero dependências externas).

```powershell
cd "c:\Users\Henrique Lopes\Desktop\EditalHoje"

# 1. Iniciar servidor e agendador automático 3x/dia (http://127.0.0.1:3001)
npm.cmd start

# 2. Rodar varredura ao vivo do Robô IA manualmente
npm.cmd run scout

# 3. Rodar bateria de testes automatizados
npm.cmd test
```

- **Site público:** `http://127.0.0.1:3001`
- **Painel editorial:** `http://127.0.0.1:3001/admin`
- **Credenciais locais padrão:** `admin@concursosedital.com.br` / `Edital@2026!` *(altere via variáveis de ambiente antes de publicar)*

## Como subir para produção (Pronto para Deploy)

### Opção 1 — Deploy rápido no Render (Blueprint `render.yaml`)

1. Suba esta pasta para um repositório privado ou público no GitHub.
2. No painel do [Render](https://render.com), clique em **New → Blueprint** e selecione o repositório.
3. O arquivo `render.yaml` configura automaticamente o container `Dockerfile`, o disco persistente `/var/data` para o banco SQLite, o health check `/api/health` e HTTPS.
4. Preencha as variáveis secretas no painel do Render:
   - `ADMIN_PASSWORD` (sua senha forte do `/admin`)
   - `SITE_URL` (ex.: `https://concursosedital.com.br`)
   - `GEMINI_API_KEY` *(opcional, para redação via Google Gemini)*
   - `ADSENSE_PUBLISHER_ID` *(opcional, ex.: `ca-pub-1234567890123456`)*

### Opção 2 — Docker (qualquer servidor / Railway / Fly.io / VPS)

```bash
docker build -t editalhoje .
docker run -d --name editalhoje \
  -p 3001:3001 \
  -v editalhoje_data:/var/data \
  -e SITE_URL=https://seudominio.com.br \
  -e ADMIN_EMAIL=admin@seudominio.com.br \
  -e ADMIN_PASSWORD='TroqueEstaSenhaForte!2027' \
  -e FORCE_HTTPS=true \
  --restart unless-stopped \
  editalhoje
```

### Opção 3 — VPS Ubuntu + Nginx + HTTPS Grátis (Certbot)

1. Copie o projeto para `/opt/editalhoje`, crie `/opt/editalhoje/.env` (a partir de `.env.example`) com `ADMIN_PASSWORD` forte e `SITE_URL=https://seudominio.com.br`.
2. Instale o serviço systemd usando `deploy/editalhoje.service`:
   ```bash
   sudo cp deploy/editalhoje.service /etc/systemd/system/editalhoje.service
   sudo systemctl daemon-reload
   sudo systemctl enable --now editalhoje
   ```
3. Configure o Nginx com `deploy/nginx.conf.example` e emita o certificado SSL gratuito com `sudo certbot --nginx -d seudominio.com.br -d www.seudominio.com.br`.

## Checklist Pós-Deploy (Google Search Console & AdSense)

1. Acesse `https://seudominio.com.br/api/health` e confirme `{ "status": "ok" }`.
2. Cadastre o domínio no **Google Search Console** e envie `https://seudominio.com.br/sitemap.xml`.
3. Revise os textos institucionais em `/sobre`, `/politica-de-privacidade`, `/termos-de-uso` e `/contato`.
4. Solicite aprovação no **Google AdSense** e insira seu `ca-pub-XXXXXXXXXXXXXXXX` em `/admin` → **AdSense & SEO** (gera `/ads.txt` e ativa blocos com altura reservada / CLS zero).
