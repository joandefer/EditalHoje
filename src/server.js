import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AREA_BY_SLUG,
  AREA_IMAGES,
  AREAS,
  BR_STATES,
  CONTEST_STATUSES,
  CYCLES,
  DEFAULT_BASE_SUBJECTS_BY_AREA,
  STATE_BY_CODE,
} from './config/catalog.js';
import { getSettingsMap, openDatabase, setSetting } from './db/database.js';
import { seedDatabaseIfEmpty } from './db/seed.js';
import {
  cleanSingleLine,
  cleanText,
  generateNonce,
  generateToken,
  isSafeExternalUrl,
  isValidEmail,
  RateLimiter,
  safeEqual,
  sanitizeHttpUrl,
  sha256,
  slugify,
  verifyPassword,
} from './security/crypto.js';
import { createScoutScheduler } from './services/scheduler.js';
import {
  renderAdsTxt,
  renderArticlePage,
  renderCollectionPage,
  renderHomePage,
  renderPolicyPage,
  renderRobotsTxt,
  renderRssXml,
  renderSitemapXml,
} from './views/ssr.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

const SCANNER_PROBE_RE =
  /(?:^\/(?:\.env|\.git|wp-login|wp-admin|wp-content|xmlrpc\.php|phpmyadmin|cgi-bin|admin\.php)|(?:\.php|\.asp|\.aspx|\.jsp|\.sql|\.bak|\.zip)$)/i;

function getClientIp(req, trustProxy = false) {
  if (trustProxy) {
    const cfIp = req.headers['cf-connecting-ip'];
    if (typeof cfIp === 'string' && cfIp.trim()) return cfIp.trim().slice(0, 64);
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim().slice(0, 64);
  }
  return (req.socket?.remoteAddress || '127.0.0.1').slice(0, 64);
}

function parseCookies(req) {
  const out = Object.create(null);
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function applySecurityHeaders(
  req,
  res,
  { isHtml = false, allowAdsense = false, forceHttps = false, corp = 'same-origin' } = {}
) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', corp);
  res.setHeader('Vary', 'Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site');
  if (forceHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  if (isHtml) {
    const nonce = generateNonce();
    const scriptDirective = allowAdsense
      ? `script-src 'nonce-${nonce}' 'strict-dynamic' https://pagead2.googlesyndication.com https://googleads.g.doubleclick.net`
      : `script-src 'nonce-${nonce}' 'strict-dynamic' 'report-sample'`;
    const frameSrc = allowAdsense ? 'https://googleads.g.doubleclick.net https://tpc.googlesyndication.com' : "'none'";
    const csp = [
      "default-src 'self'",
      scriptDirective,
      "style-src 'self'",
      "img-src 'self' data: https:",
      "font-src 'self'",
      `connect-src 'self'${allowAdsense ? ' https://pagead2.googlesyndication.com' : ''}`,
      `frame-src ${frameSrc}`,
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
      allowAdsense ? '' : "require-trusted-types-for 'script'",
    ]
      .filter(Boolean)
      .join('; ');
    res.setHeader('Content-Security-Policy', csp);
    return nonce;
  }

  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  return null;
}

const PUBLIC_SEO_ROUTES = new Set(['/sitemap.xml', '/rss.xml', '/robots.txt', '/ads.txt', '/favicon.ico']);

function isPublicStaticPath(pathname) {
  return (
    pathname === '/favicon.ico' ||
    pathname.startsWith('/css/') ||
    pathname.startsWith('/js/') ||
    pathname.startsWith('/assets/')
  );
}

function enforceFetchMetadata(req, res, pathname) {
  const site = req.headers['sec-fetch-site'];
  const mode = req.headers['sec-fetch-mode'];
  const dest = req.headers['sec-fetch-dest'];
  if (!site || site === 'same-origin' || site === 'none') return true;

  // Permite navegação entre subdomínios do mesmo domínio (ex.: www -> raiz) e links externos GET
  if (
    (site === 'same-site' || site === 'cross-site') &&
    mode === 'navigate' &&
    req.method === 'GET' &&
    dest !== 'object' &&
    dest !== 'embed'
  ) {
    return true;
  }

  // Permite pré-visualizações sociais (og:image) e recursos estáticos/feeds públicos em GET/HEAD
  if (
    (req.method === 'GET' || req.method === 'HEAD') &&
    (isPublicStaticPath(pathname) || PUBLIC_SEO_ROUTES.has(pathname)) &&
    dest !== 'object' &&
    dest !== 'embed'
  ) {
    return true;
  }

  sendJson(res, 403, { error: 'Requisição cross-site bloqueada.' });
  return false;
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function sendHtml(res, status, html) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.end(html);
}

async function readJsonBody(req, maxBytes = 128 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let done = false;
    req.on('data', (ch) => {
      if (done) return;
      total += ch.length;
      if (total > maxBytes) {
        done = true;
        reject(Object.assign(new Error('Payload excede o limite permitido.'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(ch);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return reject(Object.assign(new Error('JSON inválido.'), { statusCode: 400 }));
        }
        resolve(parsed);
      } catch {
        reject(Object.assign(new Error('JSON malformado.'), { statusCode: 400 }));
      }
    });
    req.on('error', (err) => {
      if (!done) {
        done = true;
        reject(err);
      }
    });
  });
}

function getAdminAuth(db, req) {
  const cookies = parseCookies(req);
  const raw = cookies['__Host-editalhoje_adm'] || cookies.editalhoje_adm;
  if (!raw || raw.length < 32) return null;
  const row = db
    .prepare(`
      SELECT s.id AS session_id, s.csrf_token, a.id AS admin_id, a.email, a.full_name
      FROM sessions s
      JOIN admins a ON a.id = s.admin_id
      WHERE s.token_hash = ? AND s.expires_at > datetime('now')
      LIMIT 1
    `)
    .get(sha256(raw));
  return row || null;
}

const VALID_CYCLES = new Set(CYCLES.map((c) => c.id));
const VALID_IMAGES = new Set(Object.values(AREA_IMAGES));

function normalizeCycleTag(val, fallbackStatus = 'aberto') {
  if (VALID_CYCLES.has(val)) return val;
  if (fallbackStatus === 'banca_definida') return 'dezembro_2026';
  if (fallbackStatus === 'previsto') return 'previsto_2027';
  return 'aberto_recente';
}

function normalizeImageUrl(val, area) {
  const s = typeof val === 'string' ? val.trim() : '';
  if (VALID_IMAGES.has(s)) return s;
  return AREA_IMAGES[area] || '/assets/images/area-administrativa.jpg';
}

function normalizeSubjectsJson(input, area) {
  let arr = [];
  if (Array.isArray(input)) {
    arr = input.map((item) => cleanSingleLine(String(item || ''), 90)).filter(Boolean);
  } else if (typeof input === 'string' && input.trim()) {
    arr = input
      .split(/[,;\n]+/)
      .map((item) => cleanSingleLine(item, 90))
      .filter(Boolean);
  }
  if (!arr.length) {
    arr = DEFAULT_BASE_SUBJECTS_BY_AREA[area] || DEFAULT_BASE_SUBJECTS_BY_AREA.administrativa;
  }
  return JSON.stringify(arr.slice(0, 12));
}

function queryPublishedArticles(db, filters = {}) {
  const conds = ["publish_status = 'published'"];
  const params = [];

  if (filters.cycle && VALID_CYCLES.has(filters.cycle)) {
    conds.push('cycle_tag = ?');
    params.push(filters.cycle);
  }
  if (filters.status) {
    if (filters.status === 'previsto') {
      conds.push("status IN ('previsto', 'banca_definida')");
    } else {
      conds.push('status = ?');
      params.push(filters.status);
    }
  }
  if (filters.uf) {
    conds.push('UPPER(state_code) = UPPER(?)');
    params.push(filters.uf);
  }
  if (filters.area) {
    conds.push('area = ?');
    params.push(filters.area);
  }
  if (filters.education) {
    conds.push('education_level = ?');
    params.push(filters.education);
  }
  if (filters.q) {
    const like = `%${filters.q}%`;
    conds.push(
      '(LOWER(title) LIKE LOWER(?) OR LOWER(organ) LIKE LOWER(?) OR LOWER(board) LIKE LOWER(?) OR LOWER(city) LIKE LOWER(?) OR LOWER(excerpt) LIKE LOWER(?) OR LOWER(base_subjects_json) LIKE LOWER(?))'
    );
    params.push(like, like, like, like, like, like);
  }

  return db
    .prepare(`SELECT * FROM articles WHERE ${conds.join(' AND ')} ORDER BY published_at DESC, id DESC LIMIT 100`)
    .all(...params);
}

function getStateCounts(db) {
  const rows = db
    .prepare(`
      SELECT
        state_code,
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'aberto' THEN 1 ELSE 0 END) AS open_count,
        SUM(CASE WHEN status IN ('previsto', 'banca_definida') THEN 1 ELSE 0 END) AS planned_count,
        COALESCE(SUM(vacancies_count), 0) AS vacancies
      FROM articles
      WHERE publish_status = 'published'
      GROUP BY state_code
    `)
    .all();

  const map = new Map();
  let openCount = 0;
  let plannedCount = 0;
  let totalVacancies = 0;
  let activeStatesCount = 0;

  for (const r of rows) {
    map.set(r.state_code, {
      state_code: r.state_code,
      total: r.total,
      open: r.open_count,
      planned: r.planned_count,
      vacancies: r.vacancies,
    });
    openCount += r.open_count;
    plannedCount += r.planned_count;
    totalVacancies += r.vacancies;
    if (r.state_code !== 'NAC' && r.total > 0) activeStatesCount += 1;
  }

  return {
    map,
    list: Array.from(map.values()),
    summary: { openCount, plannedCount, totalVacancies, activeStatesCount },
  };
}

function servePublicAsset(req, res, pathname, forceHttps) {
  const resolved = path.resolve(PUBLIC_DIR, `.${pathname}`);
  if (!resolved.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    applySecurityHeaders(req, res, { forceHttps });
    res.statusCode = 404;
    res.end('Not Found');
    return;
  }
  const ext = path.extname(resolved).toLowerCase();
  const isImageAsset = pathname.startsWith('/assets/images/') || pathname === '/assets/favicon.svg';
  applySecurityHeaders(req, res, {
    isHtml: false,
    forceHttps,
    corp: isImageAsset ? 'cross-origin' : 'same-origin',
  });
  res.statusCode = 200;
  res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
  const isImmutableMedia = ext === '.woff2' || ext === '.jpg' || ext === '.webp' || ext === '.png' || ext === '.svg';
  res.setHeader('Cache-Control', isImmutableMedia ? 'public, max-age=604800' : 'no-cache');
  fs.createReadStream(resolved).pipe(res);
}

export async function createPortalServer({
  dbPath = process.env.DB_PATH || path.join(ROOT_DIR, 'data', 'editalhoje.db'),
  seed = true,
  startScheduler = true,
  forceHttps = process.env.FORCE_HTTPS === 'true',
  trustProxy = process.env.TRUST_PROXY === 'true' || process.env.FORCE_HTTPS === 'true',
} = {}) {
  const db = openDatabase(dbPath);
  if (seed) await seedDatabaseIfEmpty(db);
  const rateLimiter = new RateLimiter({ maxBuckets: 20_000 });
  const scheduler = createScoutScheduler(db);
  if (startScheduler) scheduler.start();

  const server = http.createServer({ maxHeaderSize: 16 * 1024 }, async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const { pathname, searchParams } = url;
    const method = req.method;
    const clientIp = getClientIp(req, trustProxy);

    try {
      // Bloqueia sondas automáticas (.env, .git, wp-login, *.php) antes de tocar no SQLite
      if (SCANNER_PROBE_RE.test(pathname)) {
        applySecurityHeaders(req, res, { forceHttps });
        res.statusCode = 404;
        res.end('Not Found');
        return;
      }

      if (method === 'GET' && pathname === '/api/health') {
        applySecurityHeaders(req, res, { forceHttps });
        const publishedCount = db
          .prepare("SELECT COUNT(*) AS c FROM articles WHERE publish_status = 'published'")
          .get().c;
        return sendJson(res, 200, { status: 'ok', service: 'Edital Hoje', publishedArticles: publishedCount });
      }

      if (!enforceFetchMetadata(req, res, pathname)) return;

      // ==================== ASSETS ESTÁTICOS (antes do rate limit de rotas dinâmicas) ====================
      if (method === 'GET' && pathname === '/favicon.ico') {
        servePublicAsset(req, res, '/assets/favicon.svg', forceHttps);
        return;
      }
      if (
        method === 'GET' &&
        (pathname.startsWith('/css/') || pathname.startsWith('/js/') || pathname.startsWith('/assets/'))
      ) {
        servePublicAsset(req, res, pathname, forceHttps);
        return;
      }

      // Rate limit global anti-flood / anti-scraping abusivo (rotas dinâmicas)
      const globalLim = rateLimiter.check(`global:${clientIp}`, { limit: 120, windowMs: 60_000 });
      if (!globalLim.allowed) {
        applySecurityHeaders(req, res, { forceHttps });
        res.setHeader('Retry-After', String(globalLim.retryAfterSec));
        return sendJson(res, 429, { error: 'Muitas requisições em sequência. Aguarde alguns segundos.' });
      }

      if (method === 'GET' && pathname === '/' && searchParams.get('q')) {
        const searchLim = rateLimiter.check(`search:${clientIp}`, { limit: 30, windowMs: 60_000 });
        if (!searchLim.allowed) {
          applySecurityHeaders(req, res, { forceHttps });
          res.setHeader('Retry-After', String(searchLim.retryAfterSec));
          return sendJson(res, 429, { error: 'Limite de buscas atingido temporariamente. Tente em instantes.' });
        }
      }

      const settings = getSettingsMap(db);
      const allowAdsense =
        settings.adsense_enabled === 'true' && /^ca-pub-\d{10,20}$/.test((settings.adsense_publisher_id || '').trim());

      // ==================== SEO TÉCNICO & ADS.TXT ====================
      if (method === 'GET' && pathname === '/sitemap.xml') {
        applySecurityHeaders(req, res, { forceHttps });
        const arts = db
          .prepare("SELECT slug, published_at, updated_at FROM articles WHERE publish_status = 'published' ORDER BY published_at DESC")
          .all();
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/xml; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600');
        res.end(renderSitemapXml(arts, settings));
        return;
      }

      if (method === 'GET' && pathname === '/rss.xml') {
        applySecurityHeaders(req, res, { forceHttps });
        const arts = db
          .prepare("SELECT slug, title, excerpt, published_at FROM articles WHERE publish_status = 'published' ORDER BY published_at DESC LIMIT 40")
          .all();
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600');
        res.end(renderRssXml(arts, settings));
        return;
      }

      if (method === 'GET' && pathname === '/robots.txt') {
        applySecurityHeaders(req, res, { forceHttps });
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600');
        res.end(renderRobotsTxt(settings));
        return;
      }

      if (method === 'GET' && pathname === '/ads.txt') {
        applySecurityHeaders(req, res, { forceHttps });
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600');
        res.end(renderAdsTxt(settings));
        return;
      }

      // ==================== PAINEL EDITORIAL (/admin) ====================
      if (method === 'GET' && (pathname === '/admin' || pathname === '/admin/')) {
        const nonce = applySecurityHeaders(req, res, { isHtml: true, allowAdsense: false, forceHttps });
        const template = fs.readFileSync(path.join(PUBLIC_DIR, 'admin.html'), 'utf8');
        return sendHtml(res, 200, template.replaceAll('{{CSP_NONCE}}', nonce));
      }

      // ==================== API PÚBLICA ====================
      if (method === 'GET' && pathname === '/api/map') {
        applySecurityHeaders(req, res, { forceHttps });
        const mode = cleanSingleLine(searchParams.get('mode') || 'all', 20);
        const stateCounts = getStateCounts(db);
        const articles = queryPublishedArticles(db, { status: mode === 'all' ? '' : mode });
        return sendJson(res, 200, {
          mode,
          summary: stateCounts.summary,
          states: stateCounts.list,
          articles: articles.map((a) => ({
            id: a.id,
            slug: a.slug,
            title: a.title,
            organ: a.organ,
            state_code: a.state_code,
            status: a.status,
            salary_text: a.salary_text,
            education_level: a.education_level,
          })),
        });
      }

      if (method === 'POST' && pathname === '/api/alerts') {
        applySecurityHeaders(req, res, { forceHttps });
        const lim = rateLimiter.check(`alert:${clientIp}`, { limit: 15, windowMs: 15 * 60 * 1000 });
        if (!lim.allowed) return sendJson(res, 429, { error: 'Aguarde alguns minutos antes de cadastrar novamente.' });

        const body = await readJsonBody(req);
        const email = cleanSingleLine(body.email || '', 254).toLowerCase();
        if (!isValidEmail(email)) return sendJson(res, 400, { error: 'Informe um endereço de e-mail válido.' });
        const uf = STATE_BY_CODE.has(String(body.state_code || '').toUpperCase())
          ? String(body.state_code).toUpperCase()
          : '';
        const area = AREA_BY_SLUG.has(String(body.area || '')) ? String(body.area) : '';

        db.prepare(`
          INSERT INTO alert_subscribers (email, state_code, area)
          VALUES (?, ?, ?)
          ON CONFLICT(email) DO UPDATE SET state_code = excluded.state_code, area = excluded.area
        `).run(email, uf, area);

        return sendJson(res, 201, {
          ok: true,
          message: 'Alerta gratuito ativado! Você receberá novidades dos editais selecionados.',
        });
      }

      if (method === 'POST' && pathname === '/api/contact') {
        applySecurityHeaders(req, res, { forceHttps });
        const lim = rateLimiter.check(`contact:${clientIp}`, { limit: 10, windowMs: 15 * 60 * 1000 });
        if (!lim.allowed) return sendJson(res, 429, { error: 'Muitas mensagens em sequência. Tente mais tarde.' });

        const body = await readJsonBody(req);
        const name = cleanSingleLine(body.name || '', 100);
        const email = cleanSingleLine(body.email || '', 254).toLowerCase();
        const subject = cleanSingleLine(body.subject || '', 140);
        const message = cleanText(body.message || '', 2000);
        if (name.length < 2 || !isValidEmail(email) || subject.length < 3 || message.length < 10) {
          return sendJson(res, 400, { error: 'Preencha todos os campos corretamente.' });
        }
        db.prepare('INSERT INTO contact_messages (name, email, subject, message) VALUES (?, ?, ?, ?)').run(
          name,
          email,
          subject,
          message
        );
        return sendJson(res, 201, { ok: true });
      }

      // ==================== API ADMIN (PROTEGIDA + CSRF) ====================
      if (pathname.startsWith('/api/admin/')) {
        applySecurityHeaders(req, res, { forceHttps });
        const ip = clientIp;

        if (method === 'POST' && pathname === '/api/admin/login') {
          const lim = rateLimiter.check(`admlogin:${ip}`, { limit: 15, windowMs: 10 * 60 * 1000 });
          if (!lim.allowed) return sendJson(res, 429, { error: 'Muitas tentativas de acesso. Aguarde.' });

          const body = await readJsonBody(req);
          const email = cleanSingleLine(body.email || '', 254).toLowerCase();
          const password = typeof body.password === 'string' ? body.password : '';
          const admin = db.prepare('SELECT * FROM admins WHERE email = ?').get(email);
          if (!admin || !(await verifyPassword(password, admin.password_hash))) {
            return sendJson(res, 401, { error: 'E-mail ou senha do editor incorretos.' });
          }

          const rawToken = generateToken(32);
          const csrfToken = generateToken(24);
          const exp = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19);
          db.prepare('INSERT INTO sessions (admin_id, token_hash, csrf_token, ip_address, expires_at) VALUES (?, ?, ?, ?, ?)').run(
            admin.id,
            sha256(rawToken),
            csrfToken,
            ip,
            exp
          );
          const cookieName = forceHttps ? '__Host-editalhoje_adm' : 'editalhoje_adm';
          const cookieParts = [`${cookieName}=${rawToken}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=604800'];
          if (forceHttps) cookieParts.push('Secure');
          res.setHeader('Set-Cookie', cookieParts.join('; '));

          return sendJson(res, 200, {
            authenticated: true,
            admin: { id: admin.id, email: admin.email, full_name: admin.full_name },
            csrfToken,
            catalog: { brStates: BR_STATES, areas: AREAS, statuses: CONTEST_STATUSES, cycles: CYCLES, areaImages: AREA_IMAGES },
          });
        }

        const adminAuth = getAdminAuth(db, req);

        if (method === 'GET' && pathname === '/api/admin/me') {
          if (!adminAuth) return sendJson(res, 200, { authenticated: false });
          return sendJson(res, 200, {
            authenticated: true,
            admin: { id: adminAuth.admin_id, email: adminAuth.email, full_name: adminAuth.full_name },
            csrfToken: adminAuth.csrf_token,
            catalog: { brStates: BR_STATES, areas: AREAS, statuses: CONTEST_STATUSES, cycles: CYCLES, areaImages: AREA_IMAGES },
          });
        }

        if (!adminAuth) return sendJson(res, 401, { error: 'Sessão administrativa necessária.' });

        if (method !== 'GET' && method !== 'HEAD') {
          const hdrCsrf = req.headers['x-csrf-token'];
          if (typeof hdrCsrf !== 'string' || !safeEqual(hdrCsrf, adminAuth.csrf_token)) {
            return sendJson(res, 403, { error: 'Token CSRF inválido.' });
          }
        }

        if (method === 'POST' && pathname === '/api/admin/logout') {
          db.prepare('DELETE FROM sessions WHERE id = ?').run(adminAuth.session_id);
          const cookieName = forceHttps ? '__Host-editalhoje_adm' : 'editalhoje_adm';
          res.setHeader('Set-Cookie', `${cookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
          res.setHeader('Clear-Site-Data', '"cookies", "storage", "cache"');
          return sendJson(res, 200, { ok: true });
        }

        if (method === 'GET' && pathname === '/api/admin/articles') {
          const articles = db.prepare('SELECT * FROM articles ORDER BY created_at DESC, id DESC LIMIT 200').all();
          return sendJson(res, 200, { articles });
        }

        if (method === 'POST' && pathname === '/api/admin/articles') {
          const b = await readJsonBody(req);
          const title = cleanSingleLine(b.title || '', 160);
          const organ = cleanSingleLine(b.organ || '', 100);
          const excerpt = cleanSingleLine(b.excerpt || '', 300);
          const contentMd = cleanText(b.content_md || '', 12000);
          if (title.length < 6 || organ.length < 2 || contentMd.length < 20) {
            return sendJson(res, 400, { error: 'Informe título, órgão e conteúdo completo do artigo.' });
          }
          const stateCode = STATE_BY_CODE.has(String(b.state_code || '').toUpperCase())
            ? String(b.state_code).toUpperCase()
            : 'NAC';
          const status = ['aberto', 'previsto', 'banca_definida', 'encerrado'].includes(b.status) ? b.status : 'aberto';
          const area = AREA_BY_SLUG.has(b.area) ? b.area : 'administrativa';
          const pubStatus = b.publish_status === 'draft' ? 'draft' : 'published';
          const vacancies = Math.max(0, Number.parseInt(String(b.vacancies_count || '0').replace(/\D/g, ''), 10) || 0);

          const baseSlug = slugify(title);
          let slug = baseSlug;
          let idx = 2;
          while (db.prepare('SELECT 1 FROM articles WHERE slug = ?').get(slug)) {
            slug = `${baseSlug}-${idx++}`;
          }

          const inserted = db
            .prepare(`
              INSERT INTO articles (
                slug, title, organ, state_code, city, sphere, status, area, education_level,
                vacancies_count, salary_text, board, registration_fee, registration_deadline,
                exam_date, official_site_url, edital_url, image_url, base_subjects_json, cycle_tag,
                excerpt, content_md, publish_status, ai_generated, ai_provider
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'editorial')
            `)
            .run(
              slug,
              title,
              organ,
              stateCode,
              cleanSingleLine(b.city || '', 80),
              cleanSingleLine(b.sphere || 'Estadual', 24),
              status,
              area,
              cleanSingleLine(b.education_level || 'Todos os Níveis', 40),
              vacancies,
              cleanSingleLine(b.salary_text || 'Conforme edital', 80),
              cleanSingleLine(b.board || 'A definir', 60),
              cleanSingleLine(b.registration_fee || '', 50),
              cleanSingleLine(b.registration_deadline || '', 60),
              cleanSingleLine(b.exam_date || '', 60),
              sanitizeHttpUrl(b.official_site_url || b.edital_url || ''),
              sanitizeHttpUrl(b.edital_url || ''),
              normalizeImageUrl(b.image_url, area),
              normalizeSubjectsJson(b.base_subjects, area),
              normalizeCycleTag(b.cycle_tag, status),
              excerpt || title,
              contentMd,
              pubStatus
            );

          const article = db.prepare('SELECT * FROM articles WHERE id = ?').get(Number(inserted.lastInsertRowid));
          return sendJson(res, 201, { article });
        }

        const artIdMatch = pathname.match(/^\/api\/admin\/articles\/(\d+)$/);
        if (artIdMatch && method === 'PATCH') {
          const id = Number(artIdMatch[1]);
          const cur = db.prepare('SELECT * FROM articles WHERE id = ?').get(id);
          if (!cur) return sendJson(res, 404, { error: 'Artigo não encontrado.' });

          const b = await readJsonBody(req);
          const title = b.title !== undefined ? cleanSingleLine(b.title, 160) : cur.title;
          const organ = b.organ !== undefined ? cleanSingleLine(b.organ, 100) : cur.organ;
          const stateCode =
            b.state_code !== undefined && STATE_BY_CODE.has(String(b.state_code).toUpperCase())
              ? String(b.state_code).toUpperCase()
              : cur.state_code;
          const status =
            b.status !== undefined && ['aberto', 'previsto', 'banca_definida', 'encerrado'].includes(b.status)
              ? b.status
              : cur.status;
          const area = b.area !== undefined && AREA_BY_SLUG.has(b.area) ? b.area : cur.area;
          const pubStatus =
            b.publish_status !== undefined
              ? b.publish_status === 'draft'
                ? 'draft'
                : 'published'
              : cur.publish_status;
          const vacancies =
            b.vacancies_count !== undefined
              ? Math.max(0, Number.parseInt(String(b.vacancies_count || '0').replace(/\D/g, ''), 10) || 0)
              : cur.vacancies_count;

          db.prepare(`
            UPDATE articles SET
              title = ?, organ = ?, state_code = ?, city = ?, sphere = ?, status = ?,
              area = ?, education_level = ?, vacancies_count = ?, salary_text = ?,
              board = ?, registration_fee = ?, registration_deadline = ?, exam_date = ?,
              official_site_url = ?, edital_url = ?, image_url = ?, base_subjects_json = ?,
              cycle_tag = ?, excerpt = ?, content_md = ?, publish_status = ?,
              updated_at = datetime('now')
            WHERE id = ?
          `).run(
            title,
            organ,
            stateCode,
            b.city !== undefined ? cleanSingleLine(b.city, 80) : cur.city,
            b.sphere !== undefined ? cleanSingleLine(b.sphere, 24) : cur.sphere,
            status,
            area,
            b.education_level !== undefined ? cleanSingleLine(b.education_level, 40) : cur.education_level,
            vacancies,
            b.salary_text !== undefined ? cleanSingleLine(b.salary_text, 80) : cur.salary_text,
            b.board !== undefined ? cleanSingleLine(b.board, 60) : cur.board,
            b.registration_fee !== undefined ? cleanSingleLine(b.registration_fee, 50) : cur.registration_fee,
            b.registration_deadline !== undefined ? cleanSingleLine(b.registration_deadline, 60) : cur.registration_deadline,
            b.exam_date !== undefined ? cleanSingleLine(b.exam_date, 60) : cur.exam_date,
            b.official_site_url !== undefined ? sanitizeHttpUrl(b.official_site_url) : cur.official_site_url,
            b.edital_url !== undefined ? sanitizeHttpUrl(b.edital_url) : cur.edital_url,
            b.image_url !== undefined ? normalizeImageUrl(b.image_url, area) : cur.image_url,
            b.base_subjects !== undefined ? normalizeSubjectsJson(b.base_subjects, area) : cur.base_subjects_json,
            b.cycle_tag !== undefined ? normalizeCycleTag(b.cycle_tag, status) : cur.cycle_tag,
            b.excerpt !== undefined ? cleanSingleLine(b.excerpt, 300) : cur.excerpt,
            b.content_md !== undefined ? cleanText(b.content_md, 12000) : cur.content_md,
            pubStatus,
            id
          );

          return sendJson(res, 200, { article: db.prepare('SELECT * FROM articles WHERE id = ?').get(id) });
        }

        if (artIdMatch && method === 'DELETE') {
          db.prepare('DELETE FROM articles WHERE id = ?').run(Number(artIdMatch[1]));
          return sendJson(res, 200, { ok: true });
        }

        if (method === 'GET' && pathname === '/api/admin/scout') {
          const sources = db.prepare('SELECT * FROM sources ORDER BY id ASC').all();
          const runs = db.prepare('SELECT * FROM scout_runs ORDER BY id DESC LIMIT 20').all();
          const safeSettings = { ...settings };
          // Nunca envia chaves brutas para o cliente (envia apenas indicador de presença)
          safeSettings.gemini_api_key = settings.gemini_api_key ? 'SET' : '';
          safeSettings.openai_api_key = settings.openai_api_key ? 'SET' : '';
          return sendJson(res, 200, {
            sources,
            runs,
            settings: safeSettings,
            scheduler: scheduler.getStatus(),
          });
        }

        if (method === 'POST' && pathname === '/api/admin/scout/run') {
          const body = await readJsonBody(req);
          const result = await scheduler.runNow(body.max_new || null);
          return sendJson(res, 200, result);
        }

        if (method === 'POST' && pathname === '/api/admin/sources') {
          const b = await readJsonBody(req);
          const name = cleanSingleLine(b.name || '', 90);
          const feedUrl = sanitizeHttpUrl(b.url || '');
          const cat = b.category === 'previstos' ? 'previstos' : 'abertos';
          if (name.length < 2 || !feedUrl || !isSafeExternalUrl(feedUrl)) {
            return sendJson(res, 400, { error: 'Informe nome e URL pública HTTPS/HTTP válida (endereços internos bloqueados).' });
          }
          db.prepare('INSERT INTO sources (name, url, category, enabled) VALUES (?, ?, ?, 1)').run(name, feedUrl, cat);
          return sendJson(res, 201, { ok: true });
        }

        const srcMatch = pathname.match(/^\/api\/admin\/sources\/(\d+)$/);
        if (srcMatch && method === 'PATCH') {
          const b = await readJsonBody(req);
          db.prepare('UPDATE sources SET enabled = ? WHERE id = ?').run(b.enabled ? 1 : 0, Number(srcMatch[1]));
          return sendJson(res, 200, { ok: true });
        }
        if (srcMatch && method === 'DELETE') {
          db.prepare('DELETE FROM sources WHERE id = ?').run(Number(srcMatch[1]));
          return sendJson(res, 200, { ok: true });
        }

        if (method === 'PATCH' && pathname === '/api/admin/settings') {
          const b = await readJsonBody(req);
          const allowedKeys = [
            'scout_enabled',
            'scout_auto_publish',
            'scout_hours_brt',
            'scout_max_per_run',
            'ai_provider',
            'gemini_api_key',
            'gemini_model',
            'openai_api_key',
            'openai_model',
            'adsense_enabled',
            'adsense_publisher_id',
            'adsense_slot_top',
            'adsense_slot_infeed',
            'adsense_slot_article',
            'adsense_slot_sidebar',
            'site_url',
          ];
          for (const key of allowedKeys) {
            if (b[key] !== undefined) {
              setSetting(db, key, cleanSingleLine(String(b[key]), 240));
            }
          }
          return sendJson(res, 200, { ok: true });
        }

        if (method === 'GET' && pathname === '/api/admin/inbox') {
          const alerts = db.prepare('SELECT * FROM alert_subscribers ORDER BY id DESC LIMIT 100').all();
          const messages = db.prepare('SELECT * FROM contact_messages ORDER BY id DESC LIMIT 100').all();
          return sendJson(res, 200, { alerts, messages });
        }

        return sendJson(res, 404, { error: 'Endpoint admin não encontrado.' });
      }

      // ==================== PÁGINAS PÚBLICAS SSR (INDEXÁVEIS NO GOOGLE) ====================
      if (method === 'GET' && pathname === '/') {
        const nonce = applySecurityHeaders(req, res, { isHtml: true, allowAdsense, forceHttps });
        const rawCycle = cleanSingleLine(searchParams.get('cycle') || '', 24);
        const filters = {
          q: cleanSingleLine(searchParams.get('q') || '', 100),
          status: cleanSingleLine(searchParams.get('status') || '', 24),
          uf: cleanSingleLine(searchParams.get('uf') || '', 4).toUpperCase(),
          area: cleanSingleLine(searchParams.get('area') || '', 32),
          education: cleanSingleLine(searchParams.get('education') || '', 40),
          cycle: VALID_CYCLES.has(rawCycle) ? rawCycle : '',
        };
        const articles = queryPublishedArticles(db, filters);
        const stateCounts = getStateCounts(db);
        const html = renderHomePage({
          articles,
          stateCountsMap: stateCounts.map,
          summary: stateCounts.summary,
          filters,
          settings,
          nonce,
          schedulerStatus: scheduler.getStatus(),
        });
        return sendHtml(res, 200, html);
      }

      const artSlugMatch = pathname.match(/^\/concurso\/([a-z0-9-]+)$/);
      if (method === 'GET' && artSlugMatch) {
        const article = db
          .prepare("SELECT * FROM articles WHERE slug = ? AND publish_status = 'published'")
          .get(artSlugMatch[1]);
        if (!article) {
          const nonce = applySecurityHeaders(req, res, { isHtml: true, forceHttps });
          return sendHtml(
            res,
            404,
            renderCollectionPage({
              heading: 'Concurso não encontrado',
              subheading: 'Este edital pode ter sido removido ou movido para rascunho.',
              canonicalPath: pathname,
              articles: [],
              settings,
              nonce,
            })
          );
        }
        db.prepare('UPDATE articles SET views_count = views_count + 1 WHERE id = ?').run(article.id);
        const related = db
          .prepare(`
            SELECT * FROM articles
            WHERE publish_status = 'published' AND id <> ?
              AND (state_code = ? OR area = ?)
            ORDER BY published_at DESC LIMIT 5
          `)
          .all(article.id, article.state_code, article.area);

        const nonce = applySecurityHeaders(req, res, { isHtml: true, allowAdsense, forceHttps });
        return sendHtml(res, 200, renderArticlePage({ article, related, settings, nonce }));
      }

      const stateMatch = pathname.match(/^\/estado\/([a-z]{2,3})$/i);
      if (method === 'GET' && stateMatch) {
        const uf = stateMatch[1].toUpperCase();
        const stObj = STATE_BY_CODE.get(uf);
        if (stObj) {
          const nonce = applySecurityHeaders(req, res, { isHtml: true, allowAdsense, forceHttps });
          const articles = queryPublishedArticles(db, { uf });
          return sendHtml(
            res,
            200,
            renderCollectionPage({
              heading: uf === 'NAC' ? 'Concursos Públicos Nacionais e Federais' : `Concursos Públicos em ${stObj.name} (${stObj.code})`,
              subheading: `Editais abertos, concursos previstos e bancas definidas atualizados 3x ao dia para ${stObj.name}.`,
              canonicalPath: `/estado/${uf.toLowerCase()}`,
              articles,
              settings,
              nonce,
            })
          );
        }
      }

      const areaMatch = pathname.match(/^\/area\/([a-z0-9-]+)$/);
      if (method === 'GET' && areaMatch) {
        const areaObj = AREA_BY_SLUG.get(areaMatch[1]);
        if (areaObj) {
          const nonce = applySecurityHeaders(req, res, { isHtml: true, allowAdsense, forceHttps });
          const articles = queryPublishedArticles(db, { area: areaObj.slug });
          return sendHtml(
            res,
            200,
            renderCollectionPage({
              heading: `Concursos na área: ${areaObj.label}`,
              subheading: `Lista atualizada de concursos públicos abertos e previstos na carreira de ${areaObj.label} em todo o Brasil.`,
              canonicalPath: `/area/${areaObj.slug}`,
              articles,
              settings,
              nonce,
            })
          );
        }
      }

      const policyRoutes = {
        '/sobre': 'sobre',
        '/politica-de-privacidade': 'privacidade',
        '/termos-de-uso': 'termos',
        '/contato': 'contato',
      };
      if (method === 'GET' && policyRoutes[pathname]) {
        const nonce = applySecurityHeaders(req, res, { isHtml: true, allowAdsense: false, forceHttps });
        return sendHtml(res, 200, renderPolicyPage({ kind: policyRoutes[pathname], settings, nonce }));
      }

      const nonce = applySecurityHeaders(req, res, { isHtml: true, forceHttps });
      return sendHtml(
        res,
        404,
        renderCollectionPage({
          heading: 'Página não encontrada',
          subheading: 'Volte para a página inicial para consultar o mapa de concursos do Brasil.',
          canonicalPath: pathname,
          articles: [],
          settings,
          nonce,
        })
      );
    } catch (err) {
      if (err && typeof err.statusCode === 'number') {
        return sendJson(res, err.statusCode, { error: err.message });
      }
      console.error('[Edital Hoje Error]', method, pathname, err);
      return sendJson(res, 500, { error: 'Erro interno do servidor.' });
    }
  });

  // Proteção contra ataques Slowloris / conexões presas
  server.headersTimeout = 10_000;
  server.requestTimeout = 15_000;
  server.keepAliveTimeout = 5_000;
  server.maxRequestsPerSocket = 100;

  const close = () =>
    new Promise((resolve) => {
      scheduler.stop();
      server.close(() => {
        try {
          db.close();
        } catch {
          // ignore
        }
        resolve();
      });
    });

  return { server, db, scheduler, close };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const envFile = path.join(ROOT_DIR, '.env');
  if (fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envFile);
  }
  if (
    process.env.NODE_ENV === 'production' &&
    (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD === 'Edital@2026!')
  ) {
    console.warn(
      '[SEGURANÇA] ATENÇÃO: ADMIN_PASSWORD padrão detectada em produção! Defina uma senha forte exclusiva em .env.'
    );
  }
  const PORT = Number(process.env.PORT) || 3001;
  const HOST = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
  const { server, scheduler, close } = await createPortalServer();

  let shuttingDown = false;
  const handleShutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n[Edital Hoje] Encerrando servidor com segurança (${signal})...`);
    await close();
    process.exit(0);
  };
  process.on('SIGINT', () => handleShutdown('SIGINT'));
  process.on('SIGTERM', () => handleShutdown('SIGTERM'));

  server.listen(PORT, HOST, () => {
    const st = scheduler.getStatus();
    console.log(`\nEdital Hoje rodando em http://${HOST}:${PORT}`);
    console.log(`Painel Editorial (/admin): http://${HOST}:${PORT}/admin`);
    console.log(`Robô IA 3x/dia: ${st.scheduleText} · Próxima: ${st.nextRunLabel}\n`);
  });
}
