import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AREAS } from '../src/config/catalog.js';
import { createPortalServer } from '../src/server.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const checks = [];
function pass(label, detail = '') {
  checks.push({ ok: true, label, detail });
}
function fail(label, detail = '') {
  checks.push({ ok: false, label, detail });
}

// 1. Node.js >= 22.13
const [major, minor] = process.versions.node.split('.').map(Number);
if (major > 22 || (major === 22 && minor >= 13)) {
  pass('Versão do Node.js compatível (SQLite nativo)', `v${process.versions.node}`);
} else {
  fail('Versão do Node.js insuficiente (requer >= 22.13)', `v${process.versions.node}`);
}

// 2. Arquivos essenciais de aplicação e deploy
const requiredFiles = [
  'package.json',
  '.env.example',
  '.gitignore',
  '.dockerignore',
  'Dockerfile',
  'render.yaml',
  'Procfile',
  'README.md',
  'src/server.js',
  'src/db/database.js',
  'src/db/seed.js',
  'src/services/ai-scout.js',
  'src/services/scheduler.js',
  'src/views/ssr.js',
  'public/admin.html',
  'public/css/portal.css',
  'public/css/admin.css',
  'public/js/portal.js',
  'public/js/admin.js',
  'public/assets/favicon.svg',
  'public/assets/CREDITS.md',
  'deploy/docker-compose.yml',
  'deploy/docker-entrypoint.sh',
  'deploy/nginx.conf.example',
  'deploy/Caddyfile.example',
  'deploy/editalhoje.service',
  'deploy/setup-ubuntu.sh',
  'docs/GUIA-SUBIR-AO-AR.md',
  'docs/SEGURANCA-E-CUSTO-BAIXO.md',
  'docs/MAPA-DE-ARQUIVOS.md',
  'scripts/backup-banco.mjs',
  'scripts/empacotar-producao.mjs',
];

const missingFiles = requiredFiles.filter((rel) => !fs.existsSync(path.join(ROOT, rel)));
if (missingFiles.length === 0) {
  pass('Estrutura de pastas e arquivos de deploy completa', `${requiredFiles.length} arquivos verificados`);
} else {
  fail('Arquivos ausentes na estrutura', missingFiles.join(', '));
}

// 3. Imagens editoriais e fontes locais
const missingImages = AREAS.map((a) => a.image).filter(
  (img) => !fs.existsSync(path.join(ROOT, 'public', img.replace(/^\//, '')))
);
if (missingImages.length === 0) {
  pass('Todas as 10 fotografias editoriais reais presentes', 'public/assets/images/');
} else {
  fail('Imagens ausentes', missingImages.join(', '));
}

const fontsDir = path.join(ROOT, 'public', 'assets', 'fonts');
const fontCount = fs.existsSync(fontsDir) ? fs.readdirSync(fontsDir).filter((f) => f.endsWith('.woff2')).length : 0;
if (fontCount >= 7) {
  pass('Fontes hospedadas localmente (zero dependência externa)', `${fontCount} arquivos .woff2`);
} else {
  fail('Fontes locais incompletas', `${fontCount} arquivos encontrados`);
}

// 4. Smoke test completo em memória (SSR, ciclos, SEO, /api/health, headers)
const app = await createPortalServer({ dbPath: ':memory:', seed: true, startScheduler: false });
await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
const { port } = app.server.address();
const baseUrl = `http://127.0.0.1:${port}`;

try {
  const healthRes = await fetch(`${baseUrl}/api/health`);
  const health = await healthRes.json();
  if (healthRes.status === 200 && health.status === 'ok' && health.publishedArticles >= 38) {
    pass('Banco e catálogo inicial íntegros', `${health.publishedArticles} concursos publicados`);
  } else {
    fail('Falha no /api/health ou catálogo', JSON.stringify(health));
  }

  const routes = [
    '/',
    '/?cycle=aberto_recente',
    '/?cycle=dezembro_2026',
    '/?cycle=previsto_2027',
    '/concurso/concurso-receita-federal-fgv-146-vagas-dezembro-2026',
    '/estado/sp',
    '/area/fiscal',
    '/sobre',
    '/politica-de-privacidade',
    '/termos-de-uso',
    '/contato',
    '/admin',
    '/sitemap.xml',
    '/robots.txt',
    '/rss.xml',
    '/ads.txt',
    '/favicon.ico',
  ];
  const badRoutes = [];
  for (const r of routes) {
    const resp = await fetch(`${baseUrl}${r}`);
    if (resp.status !== 200) badRoutes.push(`${r} (${resp.status})`);
  }
  if (badRoutes.length === 0) {
    pass('Todas as rotas SSR, SEO, legais e de mídia respondem HTTP 200', `${routes.length} rotas testadas`);
  } else {
    fail('Rotas com status inesperado', badRoutes.join(', '));
  }

  const homeRes = await fetch(`${baseUrl}/`);
  const csp = homeRes.headers.get('content-security-policy') || '';
  if (csp.includes('nonce-') && homeRes.headers.get('x-frame-options') === 'DENY') {
    pass('Cabeçalhos de segurança (CSP nonce + X-Frame-Options) ativos');
  } else {
    fail('Cabeçalhos de segurança incompletos');
  }
} finally {
  await app.close();
}

console.log('\n=== AUDITORIA PRÉ-DEPLOY — EDITAL HOJE ===\n');
let failures = 0;
for (const c of checks) {
  const icon = c.ok ? '[OK]' : '[ERRO]';
  console.log(`${icon} ${c.label}${c.detail ? ` — ${c.detail}` : ''}`);
  if (!c.ok) failures += 1;
}
console.log(`\nResultado: ${failures === 0 ? 'APROVADO (PRONTO PARA SUBIR AO AR)' : `${failures} pendência(s) encontrada(s)`}\n`);
process.exit(failures === 0 ? 0 : 1);
