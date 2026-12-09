# Mapa Organizado de Pastas e Arquivos — Edital Hoje

```text
Edital Hoje/
├── src/                                  # Aplicação Node.js 22+ (zero dependências npm)
│   ├── server.js                         # Servidor HTTP, rotas SSR/API, .env automático, shutdown seguro
│   ├── config/
│   │   ├── catalog.js                    # 27 UFs + Nacional, 10 áreas, ciclos, bancas e 6 feeds RSS ativos
│   │   └── brazil-map-data.js            # Geometria SVG calibrada dos 27 estados do Brasil
│   ├── db/
│   │   ├── database.js                   # SQLite nativo (node:sqlite), tabelas e migrações automáticas
│   │   └── seed.js                       # 38 concursos verificados (abertos, Dez/2026 e previstos 2027)
│   ├── security/
│   │   └── crypto.js                     # Senhas scrypt, tokens, CSRF timing-safe, sanitização e rate limiter
│   ├── services/
│   │   ├── ai-scout.js                   # Robô IA: parser RSS (janela 60 dias), extrator e redator original
│   │   ├── scheduler.js                  # Agendador automático 3x/dia (08:00, 13:00 e 19:00 BRT)
│   │   └── run-scout-cli.js              # Execução manual via terminal (npm.cmd run scout)
│   └── views/
│       ├── ssr.js                        # Templates HTML SSR, JSON-LD, /sitemap.xml, /rss.xml, /ads.txt
│       └── markdown.js                   # Conversor Markdown -> HTML com escape XSS obrigatório
│
├── public/                               # Arquivos estáticos públicos
│   ├── admin.html                        # Interface do Painel Editorial (/admin)
│   ├── css/
│   │   ├── portal.css                    # Visual tranquilo editorial, mapa, abas de ciclo e cards com foto
│   │   └── admin.css                     # Layout limpo do painel de edição e robô IA
│   ├── js/
│   │   ├── portal.js                     # Interatividade do mapa 27 UFs, alertas e contato (sem innerHTML)
│   │   ├── admin.js                      # Editor completo de concursos, robô IA e AdSense
│   │   └── brazil-map-data.js            # Dados client-side do mapa do Brasil
│   └── assets/
│       ├── favicon.svg                   # Ícone oficial do site na aba do navegador
│       ├── CREDITS.md                    # Créditos e licenças de todas as fotos e fontes
│       ├── fonts/                        # 7 fontes locais .woff2 (Plus Jakarta Sans + IBM Plex Mono)
│       └── images/                       # 10 fotos editoriais reais por área de concurso
│
├── deploy/                               # Infraestrutura pronta para subir em nuvem ou VPS
│   ├── docker-compose.yml                # Subida em 1 comando com volume SQLite persistente
│   ├── docker-entrypoint.sh              # Ajusta permissão do volume (/var/data) antes de rodar como usuário node
│   ├── Caddyfile.example                 # Proxy reverso com HTTPS automático
│   ├── nginx.conf.example                # Proxy reverso Nginx + Certbot SSL
│   ├── editalhoje.service                # Serviço systemd para VPS Linux
│   └── setup-ubuntu.sh                   # Script de instalação rápida em Ubuntu
│
├── scripts/                              # Scripts de auditoria, backup e empacotamento
│   ├── verificar-pre-deploy.mjs          # Auditoria GO/NO-GO antes de subir (npm.cmd run verify)
│   ├── empacotar-producao.mjs            # Gera pasta limpa + arquivo ZIP em release/ (npm.cmd run package)
│   └── backup-banco.mjs                  # Snapshot seguro do SQLite com rotação de 7 dias (npm.cmd run backup)
│
├── docs/                                 # Manuais em português
│   ├── GUIA-SUBIR-AO-AR.md               # Passo a passo de deploy (Render, Docker, VPS, Search Console, AdSense)
│   ├── SEGURANCA-E-CUSTO-BAIXO.md        # Blindagem anti-DDoS/ataques (4 camadas) + hospedagem e domínio baratos
│   └── MAPA-DE-ARQUIVOS.md               # Este mapa de organização
│
├── tests/                                # Bateria de testes automatizados (npm.cmd test)
│   └── portal.test.js
│
├── release/                              # Pacote final gerado para upload (ignorado no Git/Docker)
│   ├── editalhoje-pronto-para-subir/     # Cópia limpa sem banco local nem arquivos temporários
│   └── EditalHoje-producao.zip           # ZIP pronto para enviar ao servidor ou hospedagem
│
├── data/                                 # Banco SQLite local de desenvolvimento (ignorado no Git)
├── Dockerfile                            # Imagem de produção Node 22 Alpine (usuário não-root)
├── .dockerignore                         # Exclusões para build enxuto do container
├── render.yaml                           # Blueprint 1-clique para Render.com
├── Procfile                              # Compatibilidade com Railway / PaaS
├── .env.example                          # Modelo de variáveis de ambiente
├── .gitignore                            # Protege .env, data/ e release/ contra commits acidentais
├── package.json                          # Scripts start, dev, scout, verify e test
└── README.md                             # Visão geral do projeto
```
