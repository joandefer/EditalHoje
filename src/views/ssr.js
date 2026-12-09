import { BRAZIL_MAP } from '../config/brazil-map-data.js';
import {
  AREA_BY_SLUG,
  AREA_IMAGES,
  AREAS,
  BR_STATES,
  CONTEST_STATUSES,
  CYCLES,
  DEFAULT_BASE_SUBJECTS_BY_AREA,
  EDUCATION_LEVELS,
  STATE_BY_CODE,
} from '../config/catalog.js';
import { escapeHtml, escapeXml, safeJsonForScript, sanitizeHttpUrl } from '../security/crypto.js';
import { renderSafeMarkdown } from './markdown.js';

const STATUS_META = {
  aberto: { label: 'Inscrições Abertas', cls: 'pill-open' },
  previsto: { label: 'Previsto / Programado', cls: 'pill-planned' },
  banca_definida: { label: 'Banca Definida', cls: 'pill-board' },
  encerrado: { label: 'Encerrado', cls: 'pill-closed' },
};

const CYCLE_META = {
  aberto_recente: { label: 'Recente · Abertos', cls: 'pill-cycle-open' },
  dezembro_2026: { label: 'Previsto Dez/2026', cls: 'pill-cycle-dec' },
  previsto_2027: { label: 'Previsto 2027', cls: 'pill-cycle-2027' },
};

function parseBaseSubjects(article) {
  try {
    const arr = JSON.parse(article.base_subjects_json || '[]');
    if (Array.isArray(arr) && arr.length > 0) return arr;
  } catch {
    // fallback
  }
  return DEFAULT_BASE_SUBJECTS_BY_AREA[article.area] || DEFAULT_BASE_SUBJECTS_BY_AREA.administrativa;
}

function getArticleImage(article) {
  if (article.image_url && article.image_url.startsWith('/assets/images/')) return article.image_url;
  return AREA_IMAGES[article.area] || '/assets/images/area-administrativa.jpg';
}

function formatDateBr(iso) {
  if (!iso) return '';
  const d = new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function estimateReadMinutes(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(2, Math.round(words / 180));
}

function renderAdSlot(settings, slotKey, label) {
  const pubId = (settings.adsense_publisher_id || '').trim();
  const enabled = settings.adsense_enabled === 'true' && /^ca-pub-\d{10,20}$/.test(pubId);
  const slotId = (settings[`adsense_slot_${slotKey}`] || '').trim();

  if (enabled && slotId) {
    return `
      <aside class="ad-container ad-${escapeHtml(slotKey)}" aria-label="Publicidade">
        <span class="ad-disclosure">Publicidade</span>
        <ins class="adsbygoogle"
             data-ad-client="${escapeHtml(pubId)}"
             data-ad-slot="${escapeHtml(slotId)}"
             data-ad-format="auto"
             data-full-width-responsive="true"></ins>
      </aside>`;
  }

  return `
    <aside class="ad-container ad-preview ad-${escapeHtml(slotKey)}" aria-label="Espaço reservado para anúncio">
      <span class="ad-disclosure">Espaço Google AdSense · ${escapeHtml(label)} (CLS Zero — configure seu ca-pub no /admin)</span>
    </aside>`;
}

function renderLayout({
  title,
  description,
  canonicalPath = '/',
  ogImagePath = '/assets/images/area-fiscal.jpg',
  settings,
  nonce,
  jsonLdList = [],
  activeNav = 'home',
  bodyHtml,
}) {
  const siteName = settings.site_name || 'Edital Hoje';
  const siteUrl = (settings.site_url || 'http://127.0.0.1:3001').replace(/\/$/, '');
  const canonicalUrl = `${siteUrl}${canonicalPath}`;
  const ogImageUrl = ogImagePath.startsWith('http') ? ogImagePath : `${siteUrl}${ogImagePath}`;
  const pubId = (settings.adsense_publisher_id || '').trim();
  const adsenseHead =
    settings.adsense_enabled === 'true' && /^ca-pub-\d{10,20}$/.test(pubId)
      ? `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${escapeHtml(pubId)}" crossorigin="anonymous"></script>`
      : '';

  const ldBlocks = jsonLdList
    .map((obj) => `<script type="application/ld+json" nonce="${escapeHtml(nonce)}">${safeJsonForScript(obj)}</script>`)
    .join('\n  ');

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="pt_BR">
  <meta property="og:site_name" content="${escapeHtml(siteName)}">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
  <meta property="og:image" content="${escapeHtml(ogImageUrl)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${escapeHtml(ogImageUrl)}">
  <link rel="alternate" type="application/rss+xml" title="${escapeHtml(siteName)} RSS" href="/rss.xml">
  <link rel="icon" type="image/svg+xml" href="/assets/favicon.svg">
  <link rel="stylesheet" href="/css/portal.css">
  ${adsenseHead}
  ${ldBlocks}
</head>
<body>
  <a href="#conteudo" class="skip-link">Pular para o conteúdo principal</a>

  <header class="site-header" role="banner">
    <div class="container header-inner">
      <a href="/" class="brand" aria-label="${escapeHtml(siteName)} — Início">
        <span class="brand-emblem" aria-hidden="true">
          <svg viewBox="0 0 32 32" width="32" height="32" fill="none">
            <rect width="32" height="32" rx="8" fill="#0f4c5c"/>
            <path d="M9 10h14M9 16h10M9 22h14" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/>
            <circle cx="23" cy="16" r="2.5" fill="#d97706"/>
          </svg>
        </span>
        <span class="brand-copy">
          <strong>${escapeHtml(siteName)}</strong>
          <span>Concursos Públicos · Brasil</span>
        </span>
      </a>

      <nav class="site-nav" aria-label="Navegação principal">
        <a href="/" class="${activeNav === 'home' ? 'is-active' : ''}">Início</a>
        <a href="/?cycle=aberto_recente#editais" class="${activeNav === 'aberto_recente' ? 'is-active' : ''}">Abertos</a>
        <a href="/?cycle=dezembro_2026#editais" class="${activeNav === 'dezembro_2026' ? 'is-active' : ''}">Dezembro</a>
        <a href="/?cycle=previsto_2027#editais" class="${activeNav === 'previsto_2027' ? 'is-active' : ''}">Previstos 2027</a>
        <a href="/#mapa-brasil">Mapa</a>
        <a href="/sobre" class="${activeNav === 'sobre' ? 'is-active' : ''}">Sobre</a>
      </nav>

      <div class="header-cta">
        <a href="/admin" class="btn btn-outline btn-sm">Painel Editorial</a>
      </div>
    </div>
  </header>

  <main id="conteudo" tabindex="-1">
    ${bodyHtml}
  </main>

  <footer class="site-footer" role="contentinfo">
    <div class="container footer-grid">
      <div class="footer-brand">
        <strong>${escapeHtml(siteName)}</strong>
        <p>Portal independente de informação sobre concursos públicos abertos, previstos e bancas definidas no Brasil, com atualização automática 3x ao dia e revisão editorial.</p>
      </div>
      <div>
        <h3>Estados em destaque</h3>
        <ul class="footer-links">
          <li><a href="/estado/nac">Concursos Nacionais / Federais</a></li>
          <li><a href="/estado/sp">Concursos em São Paulo (SP)</a></li>
          <li><a href="/estado/mg">Concursos em Minas Gerais (MG)</a></li>
          <li><a href="/estado/rj">Concursos no Rio de Janeiro (RJ)</a></li>
          <li><a href="/estado/ba">Concursos na Bahia (BA)</a></li>
          <li><a href="/estado/df">Concursos no Distrito Federal (DF)</a></li>
        </ul>
      </div>
      <div>
        <h3>Áreas de carreira</h3>
        <ul class="footer-links">
          ${AREAS.slice(0, 6)
            .map((a) => `<li><a href="/area/${escapeHtml(a.slug)}">${escapeHtml(a.label)}</a></li>`)
            .join('')}
        </ul>
      </div>
      <div>
        <h3>Transparência &amp; Legal</h3>
        <ul class="footer-links">
          <li><a href="/sobre">Sobre &amp; Política Editorial</a></li>
          <li><a href="/politica-de-privacidade">Política de Privacidade (LGPD)</a></li>
          <li><a href="/termos-de-uso">Termos de Uso</a></li>
          <li><a href="/contato">Fale Conosco</a></li>
          <li><a href="/sitemap.xml">Mapa do Site (XML)</a></li>
          <li><a href="/rss.xml">Feed RSS</a></li>
        </ul>
      </div>
    </div>
    <div class="container footer-bottom">
      <span>© ${new Date().getFullYear()} ${escapeHtml(siteName)} · Conteúdo informativo independente. Consulte sempre o edital oficial do órgão.</span>
    </div>
  </footer>

  <div id="toast-region" class="toast-region" role="status" aria-live="polite" aria-atomic="true"></div>
  <script type="module" nonce="${escapeHtml(nonce)}" src="/js/portal.js"></script>
</body>
</html>`;
}

function renderBrazilMapSvgSsr(stateCountsMap) {
  const paths = BRAZIL_MAP.states
    .map((st) => {
      const info = stateCountsMap.get(st.code) || { total: 0, open: 0, planned: 0, vacancies: 0 };
      const lvl =
        info.total === 0 ? 0 : info.total === 1 ? 1 : info.total <= 3 ? 2 : info.total <= 6 ? 3 : 4;
      const tip = `${st.name} (${st.code}): ${info.open} abertos · ${info.planned} previstos`;
      return `<path class="br-state br-lvl-${lvl}" data-uf="${st.code}" data-name="${escapeHtml(st.name)}" data-total="${info.total}" data-open="${info.open}" data-planned="${info.planned}" tabindex="0" role="button" aria-label="${escapeHtml(tip)}" d="${st.path}"><title>${escapeHtml(tip)}</title></path>`;
    })
    .join('');

  const labels = BRAZIL_MAP.states
    .map((st) => {
      const info = stateCountsMap.get(st.code) || { total: 0 };
      const dark = info.total >= 2 ? ' is-dark' : '';
      return `<text class="br-label${dark}" x="${st.cx}" y="${st.cy}">${st.code}</text>`;
    })
    .join('');

  return `<svg viewBox="${BRAZIL_MAP.viewBox}" class="br-map-svg" id="home-brazil-map" role="img" aria-label="Mapa interativo de concursos nos 27 estados do Brasil">${paths}${labels}</svg>`;
}

function renderArticleCard(a) {
  const st = STATUS_META[a.status] || STATUS_META.aberto;
  const cyc = CYCLE_META[a.cycle_tag] || CYCLE_META.aberto_recente;
  const areaLabel = AREA_BY_SLUG.get(a.area)?.label || a.area;
  const ufLabel = a.state_code === 'NAC' ? 'Nacional' : a.state_code;
  const imgUrl = getArticleImage(a);
  const subjects = parseBaseSubjects(a).slice(0, 4);
  const officialUrl = sanitizeHttpUrl(a.official_site_url);
  const fallbackEditalUrl = !officialUrl ? sanitizeHttpUrl(a.edital_url) : '';

  return `
    <article class="contest-card contest-card-media">
      <a href="/concurso/${escapeHtml(a.slug)}" class="contest-thumb-link" aria-hidden="true" tabindex="-1">
        <img src="${escapeHtml(imgUrl)}" alt="" class="contest-thumb" loading="lazy" decoding="async">
        <span class="contest-thumb-badge mono">${escapeHtml(ufLabel)}</span>
      </a>
      <div class="contest-card-body">
        <div class="contest-card-badges">
          <span class="pill ${st.cls}">${escapeHtml(st.label)}</span>
          <span class="pill ${cyc.cls}">${escapeHtml(cyc.label)}</span>
          <a href="/area/${escapeHtml(a.area)}" class="pill pill-area">${escapeHtml(areaLabel)}</a>
        </div>
        <h3 class="contest-card-title">
          <a href="/concurso/${escapeHtml(a.slug)}">${escapeHtml(a.title)}</a>
        </h3>
        <p class="contest-card-excerpt">${escapeHtml(a.excerpt)}</p>
        <dl class="contest-specs">
          <div>
            <dt>Vagas</dt>
            <dd class="mono">${a.vacancies_count > 0 ? escapeHtml(a.vacancies_count.toLocaleString('pt-BR')) : 'A definir'}</dd>
          </div>
          <div>
            <dt>Remuneração</dt>
            <dd class="mono">${escapeHtml(a.salary_text || 'Conforme edital')}</dd>
          </div>
          <div>
            <dt>Escolaridade</dt>
            <dd>${escapeHtml(a.education_level)}</dd>
          </div>
          <div>
            <dt>Banca</dt>
            <dd>${escapeHtml(a.board || 'A definir')}</dd>
          </div>
        </dl>
        <div class="card-subjects-row" aria-label="Matérias base">
          <span class="subjects-label">Matérias base:</span>
          ${subjects.map((s) => `<span class="subject-chip">${escapeHtml(s)}</span>`).join('')}
        </div>
        <div class="contest-card-footer">
          <span class="contest-date">${escapeHtml(a.organ)} · ${escapeHtml(formatDateBr(a.published_at))}</span>
          <div class="card-footer-links">
            ${
              officialUrl
                ? `<a href="${escapeHtml(officialUrl)}" target="_blank" rel="noopener noreferrer nofollow" class="official-mini-link">Site oficial ↗</a>`
                : fallbackEditalUrl
                  ? `<a href="${escapeHtml(fallbackEditalUrl)}" target="_blank" rel="noopener noreferrer nofollow" class="official-mini-link">Fonte / Edital ↗</a>`
                  : ''
            }
            <a href="/concurso/${escapeHtml(a.slug)}" class="read-more-link">Ler guia completo →</a>
          </div>
        </div>
      </div>
    </article>`;
}

export function renderHomePage({
  articles,
  stateCountsMap,
  summary,
  filters,
  settings,
  nonce,
  schedulerStatus,
}) {
  const siteName = settings.site_name || 'Edital Hoje';
  const siteUrl = (settings.site_url || 'http://127.0.0.1:3001').replace(/\/$/, '');

  const cardsHtml =
    articles.length > 0
      ? articles
          .map((a, idx) => {
            const card = renderArticleCard(a);
            if (idx === 3) {
              return `${card}${renderAdSlot(settings, 'infeed', 'Entre artigos do feed')}`;
            }
            return card;
          })
          .join('')
      : `<div class="empty-card">
           <h3>Nenhum concurso encontrado para este filtro</h3>
           <p>Tente remover um dos filtros ou explorar outro estado no mapa do Brasil.</p>
           <a href="/" class="btn btn-primary btn-sm">Ver todos os concursos</a>
         </div>`;

  const stateGridLinks = BR_STATES.map((st) => {
    const c = stateCountsMap.get(st.code) || { total: 0, open: 0, planned: 0 };
    return `
      <a href="/estado/${escapeHtml(st.code.toLowerCase())}" class="state-chip ${c.total > 0 ? 'has-items' : ''}">
        <span class="state-chip-uf mono">${escapeHtml(st.code)}</span>
        <span class="state-chip-name">${escapeHtml(st.name)}</span>
        <span class="state-chip-count mono">${c.total}</span>
      </a>`;
  }).join('');

  const bodyHtml = `
    <section class="hero-band">
      <div class="container hero-inner">
        <div class="hero-copy">
          <div class="hero-kicker">Atualização automática 3x ao dia · ${escapeHtml(schedulerStatus.scheduleText)}</div>
          <h1>Concursos públicos abertos e previstos em todo o Brasil</h1>
          <p>Acompanhe editais ativos, vagas programadas por estado, salários, bancas e guias objetivos de preparação — sem poluição visual.</p>
        </div>

        <div class="hero-stats" aria-label="Resumo nacional de concursos">
          <div class="stat-box">
            <strong class="mono">${summary.openCount}</strong>
            <span>Editais abertos</span>
          </div>
          <div class="stat-box">
            <strong class="mono">${summary.plannedCount}</strong>
            <span>Previstos / Banca</span>
          </div>
          <div class="stat-box">
            <strong class="mono">${summary.totalVacancies.toLocaleString('pt-BR')}</strong>
            <span>Vagas mapeadas</span>
          </div>
          <div class="stat-box">
            <strong class="mono">${summary.activeStatesCount} / 27</strong>
            <span>Estados ativos</span>
          </div>
        </div>

        <search class="search-panel">
          <form method="GET" action="/#editais" class="filter-bar" aria-label="Filtrar concursos públicos">
            <div class="f-field f-grow">
              <label for="f-q">Cargo, órgão ou banca</label>
              <input id="f-q" name="q" type="search" value="${escapeHtml(filters.q || '')}" placeholder="Ex.: TJ-SP, Polícia, Enfermeiro, FGV..." autocomplete="off" enterkeyhint="search">
            </div>
            <div class="f-field">
              <label for="f-status">Situação</label>
              <select id="f-status" name="status">
                <option value="">Todas</option>
                ${CONTEST_STATUSES.map(
                  (s) => `<option value="${s.id}" ${filters.status === s.id ? 'selected' : ''}>${escapeHtml(s.label)}</option>`
                ).join('')}
              </select>
            </div>
            <div class="f-field">
              <label for="f-uf">Estado / Esfera</label>
              <select id="f-uf" name="uf">
                <option value="">Todo o Brasil</option>
                ${BR_STATES.map(
                  (s) => `<option value="${s.code}" ${filters.uf === s.code ? 'selected' : ''}>${s.code} — ${escapeHtml(s.name)}</option>`
                ).join('')}
              </select>
            </div>
            <div class="f-field">
              <label for="f-area">Área</label>
              <select id="f-area" name="area">
                <option value="">Todas as áreas</option>
                ${AREAS.map(
                  (a) => `<option value="${a.slug}" ${filters.area === a.slug ? 'selected' : ''}>${escapeHtml(a.label)}</option>`
                ).join('')}
              </select>
            </div>
            <div class="f-field">
              <label for="f-edu">Escolaridade</label>
              <select id="f-edu" name="education">
                <option value="">Qualquer nível</option>
                ${EDUCATION_LEVELS.map(
                  (e) => `<option value="${escapeHtml(e)}" ${filters.education === e ? 'selected' : ''}>${escapeHtml(e)}</option>`
                ).join('')}
              </select>
            </div>
            <div class="f-field f-submit">
              <button type="submit" class="btn btn-primary btn-full">Filtrar editais</button>
            </div>
          </form>
        </search>
      </div>
    </section>

    <div class="container">
      ${renderAdSlot(settings, 'top', 'Banner superior responsivo')}
    </div>

    <!-- Mapa Interativo de Concursos no Brasil -->
    <section class="section-block" id="mapa-brasil" aria-labelledby="map-heading">
      <div class="container">
        <div class="section-head">
          <div>
            <h2 id="map-heading">Mapa de Concursos no Brasil</h2>
            <p>Clique em qualquer estado para ver editais abertos e concursos programados naquela região.</p>
          </div>
          <div class="map-mode-tabs" role="group" aria-label="Filtrar mapa por situação">
            <button type="button" class="mode-pill is-active" data-map-mode="all">Todos</button>
            <button type="button" class="mode-pill" data-map-mode="aberto">Inscrições Abertas</button>
            <button type="button" class="mode-pill" data-map-mode="previsto">Previstos / Programados</button>
          </div>
        </div>

        <div class="map-layout">
          <div class="card map-stage">
            ${renderBrazilMapSvgSsr(stateCountsMap)}
            <div class="map-legend">
              <span>Volume de editais:</span>
              <span class="lg-item"><i class="sw br-lvl-0"></i>0</span>
              <span class="lg-item"><i class="sw br-lvl-1"></i>1</span>
              <span class="lg-item"><i class="sw br-lvl-2"></i>2–3</span>
              <span class="lg-item"><i class="sw br-lvl-3"></i>4–6</span>
              <span class="lg-item"><i class="sw br-lvl-4"></i>7+</span>
            </div>
          </div>

          <div class="card map-inspector" id="map-inspector">
            <div class="inspector-head">
              <h3 id="inspector-title">Panorama Nacional (Brasil)</h3>
              <a href="/estado/nac" id="inspector-link" class="link-inline">Ver federais →</a>
            </div>
            <p id="inspector-summary" class="muted-text">
              Selecione um estado no mapa à esquerda para filtrar os editais abertos e previstos daquela UF.
            </p>
            <div id="inspector-list" class="inspector-list">
              ${articles
                .slice(0, 5)
                .map(
                  (a) => `
                  <a href="/concurso/${escapeHtml(a.slug)}" class="mini-contest-row">
                    <div>
                      <strong>${escapeHtml(a.organ)}</strong>
                      <span>${escapeHtml(a.salary_text)} · ${escapeHtml(a.education_level)}</span>
                    </div>
                    <span class="pill ${(STATUS_META[a.status] || STATUS_META.aberto).cls}">${escapeHtml(a.state_code)}</span>
                  </a>`
                )
                .join('')}
            </div>
          </div>
        </div>

        <details class="states-directory">
          <summary>Ver índice rápido de todos os 27 estados + Nacional</summary>
          <div class="states-chip-grid">${stateGridLinks}</div>
        </details>
      </div>
    </section>

    <!-- Listagem Editorial + Barra Lateral (Alertas & Áreas) -->
    <section class="section-block" id="editais" aria-labelledby="feed-heading">
      <div class="container content-layout">
        <div class="articles-column">
          <div class="section-head">
            <div>
              <h2 id="feed-heading">Editais Abertos, Dezembro/2026 e Previstos 2027</h2>
              <p>${articles.length} ${articles.length === 1 ? 'concurso encontrado' : 'concursos encontrados'} com ficha técnica, matérias base e link oficial</p>
            </div>
            ${
              filters.q || filters.status || filters.uf || filters.area || filters.education || filters.cycle
                ? '<a href="/#editais" class="link-inline">Limpar filtros</a>'
                : ''
            }
          </div>
          <nav class="cycle-tabs" aria-label="Filtrar por ciclo do concurso">
            <a href="/#editais" class="cycle-tab ${!filters.cycle ? 'is-active' : ''}">Todos</a>
            ${CYCLES.map(
              (c) => `<a href="/?cycle=${c.id}#editais" class="cycle-tab ${filters.cycle === c.id ? 'is-active' : ''}">${escapeHtml(c.label)}</a>`
            ).join('')}
          </nav>
          <div class="contest-grid">${cardsHtml}</div>
        </div>

        <aside class="sidebar-column" aria-label="Alertas e navegação por área">
          <section class="card sidebar-box alert-box" aria-labelledby="alert-heading">
            <h3 id="alert-heading">Alerta gratuito de editais</h3>
            <p>Cadastre seu e-mail e escolha seu estado para receber avisos quando saírem novos concursos.</p>
            <form id="alert-form" class="stacked-form" method="POST" action="/api/alerts" novalidate>
              <div class="f-field">
                <label for="alert-email">Seu e-mail *</label>
                <input id="alert-email" name="email" type="email" autocomplete="email" required placeholder="voce@email.com">
              </div>
              <div class="f-field">
                <label for="alert-uf">Estado de interesse</label>
                <select id="alert-uf" name="state_code">
                  <option value="">Todo o Brasil</option>
                  ${BR_STATES.map((s) => `<option value="${s.code}">${s.code} — ${escapeHtml(s.name)}</option>`).join('')}
                </select>
              </div>
              <div class="f-field">
                <label for="alert-area">Área principal</label>
                <select id="alert-area" name="area">
                  <option value="">Todas as áreas</option>
                  ${AREAS.map((a) => `<option value="${a.slug}">${escapeHtml(a.label)}</option>`).join('')}
                </select>
              </div>
              <button type="submit" class="btn btn-primary btn-full">Ativar alerta gratuito</button>
              <p id="alert-feedback" class="form-feedback" role="status" hidden></p>
            </form>
          </section>

          <section class="card sidebar-box" aria-labelledby="areas-heading">
            <h3 id="areas-heading">Concursos por área</h3>
            <div class="area-pill-list">
              ${AREAS.map(
                (a) => `<a href="/area/${escapeHtml(a.slug)}" class="area-link-pill">${escapeHtml(a.label)}</a>`
              ).join('')}
            </div>
          </section>

          ${renderAdSlot(settings, 'sidebar', 'Lateral responsiva')}
        </aside>
      </div>
    </section>
  `;

  return renderLayout({
    title: `${siteName} — Concursos Públicos Abertos e Previstos no Brasil`,
    description:
      settings.site_tagline ||
      'Acompanhe concursos públicos abertos, previstos e bancas definidas nos 27 estados do Brasil com mapa interativo e atualização 3x ao dia.',
    canonicalPath: '/',
    settings,
    nonce,
    activeNav: filters.cycle || (filters.status === 'aberto' ? 'aberto_recente' : 'home'),
    jsonLdList: [
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: siteName,
        url: siteUrl,
        potentialAction: {
          '@type': 'SearchAction',
          target: `${siteUrl}/?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
    ],
    bodyHtml,
  });
}

export function renderArticlePage({ article, related, settings, nonce }) {
  const siteName = settings.site_name || 'Edital Hoje';
  const siteUrl = (settings.site_url || 'http://127.0.0.1:3001').replace(/\/$/, '');
  const st = STATUS_META[article.status] || STATUS_META.aberto;
  const cyc = CYCLE_META[article.cycle_tag] || CYCLE_META.aberto_recente;
  const stateObj = STATE_BY_CODE.get(article.state_code) || { code: article.state_code, name: article.state_code };
  const areaObj = AREA_BY_SLUG.get(article.area) || { slug: article.area, label: article.area };
  const readMins = estimateReadMinutes(article.content_md);
  const imgUrl = getArticleImage(article);
  const baseSubjects = parseBaseSubjects(article);

  let faqItems = [];
  try {
    faqItems = JSON.parse(article.faq_json || '[]');
  } catch {
    faqItems = [];
  }

  const officialSiteSafe = sanitizeHttpUrl(article.official_site_url);
  const editalSafeUrl = sanitizeHttpUrl(article.edital_url);
  const canonicalPath = `/concurso/${article.slug}`;

  const jsonLdList = [
    {
      '@context': 'https://schema.org',
      '@type': 'NewsArticle',
      headline: article.title,
      description: article.excerpt,
      image: [`${siteUrl}${imgUrl}`],
      datePublished: article.published_at,
      dateModified: article.updated_at || article.published_at,
      author: { '@type': 'Organization', name: siteName },
      publisher: { '@type': 'Organization', name: siteName },
      mainEntityOfPage: `${siteUrl}${canonicalPath}`,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Início', item: `${siteUrl}/` },
        {
          '@type': 'ListItem',
          position: 2,
          name: `Concursos ${stateObj.name}`,
          item: `${siteUrl}/estado/${article.state_code.toLowerCase()}`,
        },
        { '@type': 'ListItem', position: 3, name: article.title, item: `${siteUrl}${canonicalPath}` },
      ],
    },
  ];

  if (faqItems.length > 0) {
    jsonLdList.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqItems.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    });
  }

  const bodyHtml = `
    <div class="container article-shell">
      <nav class="breadcrumbs" aria-label="Navegação estrutural">
        <a href="/">Início</a>
        <span aria-hidden="true">/</span>
        <a href="/estado/${escapeHtml(article.state_code.toLowerCase())}">${escapeHtml(stateObj.name)}</a>
        <span aria-hidden="true">/</span>
        <a href="/area/${escapeHtml(areaObj.slug)}">${escapeHtml(areaObj.label)}</a>
      </nav>

      <div class="article-layout">
        <article class="card article-main">
          <header class="article-header">
            <div class="contest-card-badges">
              <span class="pill ${st.cls}">${escapeHtml(st.label)}</span>
              <span class="pill ${cyc.cls}">${escapeHtml(cyc.label)}</span>
              <span class="pill pill-uf mono">${escapeHtml(stateObj.code === 'NAC' ? 'Nacional' : stateObj.code)}</span>
              <span class="pill pill-area">${escapeHtml(article.sphere)}</span>
            </div>
            <h1>${escapeHtml(article.title)}</h1>
            <p class="article-lead">${escapeHtml(article.excerpt)}</p>
            <div class="article-byline">
              <span>Por <strong>Redação ${escapeHtml(siteName)}</strong></span>
              <span>·</span>
              <time datetime="${escapeHtml(article.published_at)}">Atualizado em ${escapeHtml(formatDateBr(article.updated_at || article.published_at))}</time>
              <span>·</span>
              <span>${readMins} min de leitura</span>
            </div>
          </header>

          <figure class="article-hero-figure">
            <img src="${escapeHtml(imgUrl)}" alt="Imagem ilustrativa: ${escapeHtml(article.organ)} (${escapeHtml(areaObj.label)})" class="article-hero-img" decoding="async">
            <figcaption>${escapeHtml(article.organ)} · ${escapeHtml(areaObj.label)} (${escapeHtml(stateObj.name)})</figcaption>
          </figure>

          <!-- Ficha Técnica Estruturada -->
          <section class="ficha-tecnica" aria-labelledby="ficha-heading">
            <h2 id="ficha-heading">Ficha Técnica e Links Oficiais</h2>
            <dl class="ficha-grid">
              <div><dt>Órgão</dt><dd>${escapeHtml(article.organ)}</dd></div>
              <div><dt>Situação</dt><dd>${escapeHtml(st.label)}</dd></div>
              <div><dt>Vagas</dt><dd class="mono">${article.vacancies_count > 0 ? escapeHtml(article.vacancies_count.toLocaleString('pt-BR')) : 'A definir no edital'}</dd></div>
              <div><dt>Remuneração</dt><dd class="mono">${escapeHtml(article.salary_text)}</dd></div>
              <div><dt>Escolaridade</dt><dd>${escapeHtml(article.education_level)}</dd></div>
              <div><dt>Banca Organizadora</dt><dd>${escapeHtml(article.board || 'A definir')}</dd></div>
              <div><dt>Abrangência</dt><dd>${escapeHtml(article.city ? `${article.city} (${stateObj.code})` : stateObj.name)}</dd></div>
              <div><dt>Inscrições / Prazo</dt><dd>${escapeHtml(article.registration_deadline || 'Consulte o edital')}</dd></div>
              ${article.registration_fee ? `<div><dt>Taxa de Inscrição</dt><dd class="mono">${escapeHtml(article.registration_fee)}</dd></div>` : ''}
              ${article.exam_date ? `<div><dt>Previsão de Prova</dt><dd>${escapeHtml(article.exam_date)}</dd></div>` : ''}
            </dl>
            <div class="ficha-cta">
              ${
                officialSiteSafe
                  ? `<a href="${escapeHtml(officialSiteSafe)}" target="_blank" rel="noopener noreferrer nofollow" class="btn btn-primary">
                       Site Oficial do Órgão ↗
                     </a>`
                  : ''
              }
              ${
                editalSafeUrl && editalSafeUrl !== officialSiteSafe
                  ? `<a href="${escapeHtml(editalSafeUrl)}" target="_blank" rel="noopener noreferrer nofollow" class="btn btn-outline">
                       Link da Banca / Edital Oficial ↗
                     </a>`
                  : editalSafeUrl && !officialSiteSafe
                    ? `<a href="${escapeHtml(editalSafeUrl)}" target="_blank" rel="noopener noreferrer nofollow" class="btn btn-primary">
                         Matéria de Referência / Edital ↗
                       </a>`
                    : ''
              }
            </div>
          </section>

          <!-- Matérias Base Estruturadas -->
          <section class="subjects-box" aria-labelledby="subjects-heading">
            <h2 id="subjects-heading">Matérias Base para Estudar (Ciclo Essencial)</h2>
            <p class="muted-text">Disciplinas centrais cobradas historicamente neste órgão e área para iniciar ou revisar sua preparação:</p>
            <ul class="subjects-checklist">
              ${baseSubjects.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
            </ul>
          </section>

          ${renderAdSlot(settings, 'article', 'Dentro do artigo (após ficha técnica)')}

          <div class="prose">
            ${renderSafeMarkdown(article.content_md)}
          </div>

          ${
            faqItems.length > 0
              ? `<section class="faq-section" aria-labelledby="faq-heading">
                   <h2 id="faq-heading">Perguntas Frequentes</h2>
                   ${faqItems
                     .map(
                       (f) => `<details class="faq-item"><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`
                     )
                     .join('')}
                 </section>`
              : ''
          }
        </article>

        <aside class="sidebar-column" aria-label="Concursos relacionados">
          <section class="card sidebar-box">
            <h3>Concursos relacionados</h3>
            <div class="inspector-list">
              ${related
                .map(
                  (r) => `
                  <a href="/concurso/${escapeHtml(r.slug)}" class="mini-contest-row">
                    <div>
                      <strong>${escapeHtml(r.organ)}</strong>
                      <span>${escapeHtml(r.salary_text)} · ${escapeHtml(r.education_level)}</span>
                    </div>
                    <span class="pill ${(STATUS_META[r.status] || STATUS_META.aberto).cls}">${escapeHtml(r.state_code)}</span>
                  </a>`
                )
                .join('')}
            </div>
            <a href="/estado/${escapeHtml(article.state_code.toLowerCase())}" class="btn btn-outline btn-sm btn-full">
              Ver todos em ${escapeHtml(stateObj.name)}
            </a>
          </section>

          ${renderAdSlot(settings, 'sidebar', 'Lateral do artigo')}
        </aside>
      </div>
    </div>`;

  return renderLayout({
    title: `${article.title} | ${siteName}`,
    description: article.excerpt || article.title,
    canonicalPath,
    ogImagePath: imgUrl,
    settings,
    nonce,
    jsonLdList,
    bodyHtml,
  });
}

export function renderCollectionPage({
  heading,
  subheading,
  canonicalPath,
  articles,
  settings,
  nonce,
}) {
  const siteName = settings.site_name || 'Edital Hoje';
  const cards =
    articles.length > 0
      ? articles.map(renderArticleCard).join('')
      : `<div class="empty-card"><h3>Nenhum edital publicado nesta categoria ainda</h3><p>Nosso monitoramento atualiza 3x ao dia. Explore outros estados no mapa.</p><a href="/" class="btn btn-primary btn-sm">Voltar ao mapa do Brasil</a></div>`;

  const bodyHtml = `
    <div class="container collection-shell">
      <nav class="breadcrumbs" aria-label="Navegação estrutural">
        <a href="/">Início</a>
        <span aria-hidden="true">/</span>
        <span>${escapeHtml(heading)}</span>
      </nav>
      <header class="collection-header">
        <h1>${escapeHtml(heading)}</h1>
        <p>${escapeHtml(subheading)}</p>
      </header>
      ${renderAdSlot(settings, 'top', 'Banner de categoria')}
      <div class="contest-grid">${cards}</div>
    </div>`;

  return renderLayout({
    title: `${heading} | ${siteName}`,
    description: subheading,
    canonicalPath,
    settings,
    nonce,
    bodyHtml,
  });
}

export function renderPolicyPage({ kind, settings, nonce }) {
  const siteName = settings.site_name || 'Edital Hoje';
  const email = settings.contact_email || 'contato@concursosedital.com.br';

  const pages = {
    sobre: {
      title: `Sobre o ${siteName} e Política Editorial`,
      nav: 'sobre',
      path: '/sobre',
      html: `
        <h1>Sobre o ${escapeHtml(siteName)}</h1>
        <p class="article-lead">Informação clara, organizada e gratuita sobre concursos públicos abertos e previstos nos 27 estados do Brasil.</p>
        <h2>Nossa missão</h2>
        <p>O <strong>${escapeHtml(siteName)}</strong> nasceu para oferecer uma experiência tranquila e objetiva para quem estuda para concursos públicos. Em vez de páginas poluídas, reunimos a ficha técnica essencial, o mapa nacional de oportunidades e orientações práticas de estudo.</p>
        <h2>Como funciona nossa curadoria 3x ao dia</h2>
        <p>Nossa redação combina monitoramento automatizado de fontes públicas de concursos e editais (em três janelas diárias) com síntese editorial original e revisão humana no painel editorial. Não copiamos artigos de terceiros: extraímos dados públicos factuais (órgão, vagas, remuneração, escolaridade, banca e situação) e redigimos guias próprios para o candidato.</p>
        <h2>Independência editorial</h2>
        <p>Somos um portal informativo independente, sem vínculo com bancas organizadoras ou órgãos públicos. Recomendamos sempre a leitura integral do edital oficial antes de efetuar inscrições.</p>`,
    },
    privacidade: {
      title: `Política de Privacidade e LGPD — ${siteName}`,
      nav: '',
      path: '/politica-de-privacidade',
      html: `
        <h1>Política de Privacidade (LGPD)</h1>
        <p class="article-lead">Transparência total sobre coleta mínima de dados, cookies e exibição de anúncios no ${escapeHtml(siteName)}.</p>
        <h2>1. Dados coletados</h2>
        <p>A navegação no portal é aberta e gratuita, sem exigir cadastro. Coletamos dados pessoais apenas quando você opta voluntariamente por cadastrar seu e-mail nos alertas de editais ou enviar mensagem pelo formulário de contato.</p>
        <h2>2. Cookies e Google AdSense</h2>
        <p>Quando a monetização via <strong>Google AdSense</strong> estiver ativa, fornecedores terceiros (incluindo o Google) podem utilizar cookies para exibir anúncios com base em visitas anteriores a este ou outros sites. Você pode gerenciar ou desativar a personalização de anúncios acessando as <a href="https://adssettings.google.com/" target="_blank" rel="noopener noreferrer">Configurações de Anúncios do Google</a>.</p>
        <h2>3. Direitos do titular (Lei nº 13.709/2018 — LGPD)</h2>
        <p>Você pode solicitar confirmação, correção ou exclusão definitiva do seu e-mail cadastrado a qualquer momento escrevendo para <strong>${escapeHtml(email)}</strong>.</p>`,
    },
    termos: {
      title: `Termos de Uso — ${siteName}`,
      nav: '',
      path: '/termos-de-uso',
      html: `
        <h1>Termos de Uso</h1>
        <p class="article-lead">Regras de utilização do portal informativo ${escapeHtml(siteName)}.</p>
        <h2>1. Caráter informativo</h2>
        <p>Todo o conteúdo publicado tem finalidade estritamente informativa e educacional. Datas, taxas, salários e requisitos podem sofrer retificações pelos órgãos públicos após a publicação de um guia; por isso, o documento que prevalece legalmente é sempre o edital oficial publicado em Diário Oficial e no site da banca.</p>
        <h2>2. Propriedade intelectual</h2>
        <p>Os textos originais, a estrutura de organização, o código e os guias publicados pertencem ao ${escapeHtml(siteName)}.</p>`,
    },
    contato: {
      title: `Fale Conosco — ${siteName}`,
      nav: 'contato',
      path: '/contato',
      html: `
        <h1>Fale Conosco</h1>
        <p class="article-lead">Envie sugestões de editais, correções técnicas, parcerias ou solicitações de LGPD para nossa redação (${escapeHtml(email)}).</p>
        <form id="contact-form" class="stacked-form contact-form-box" method="POST" action="/api/contact" novalidate>
          <div class="f-field">
            <label for="c-name">Nome completo *</label>
            <input id="c-name" name="name" type="text" autocomplete="name" required minlength="2">
          </div>
          <div class="f-field">
            <label for="c-email">E-mail *</label>
            <input id="c-email" name="email" type="email" autocomplete="email" required>
          </div>
          <div class="f-field">
            <label for="c-subject">Assunto *</label>
            <input id="c-subject" name="subject" type="text" required minlength="3" placeholder="Ex.: Sugestão de edital municipal / Correção">
          </div>
          <div class="f-field">
            <label for="c-msg">Mensagem *</label>
            <textarea id="c-msg" name="message" rows="5" required minlength="10"></textarea>
          </div>
          <button type="submit" class="btn btn-primary">Enviar mensagem</button>
          <p id="contact-feedback" class="form-feedback" role="status" hidden></p>
        </form>`,
    },
  };

  const page = pages[kind] || pages.sobre;
  return renderLayout({
    title: page.title,
    description: page.title,
    canonicalPath: page.path,
    settings,
    nonce,
    activeNav: page.nav,
    bodyHtml: `<div class="container policy-shell"><article class="card article-main prose">${page.html}</article></div>`,
  });
}

export function renderSitemapXml(articles, settings) {
  const base = (settings.site_url || 'http://127.0.0.1:3001').replace(/\/$/, '');
  const urls = [
    { loc: `${base}/`, priority: '1.0', changefreq: 'daily' },
    { loc: `${base}/sobre`, priority: '0.4', changefreq: 'monthly' },
    { loc: `${base}/politica-de-privacidade`, priority: '0.3', changefreq: 'monthly' },
    { loc: `${base}/termos-de-uso`, priority: '0.3', changefreq: 'monthly' },
    { loc: `${base}/contato`, priority: '0.4', changefreq: 'monthly' },
    ...BR_STATES.map((s) => ({
      loc: `${base}/estado/${s.code.toLowerCase()}`,
      priority: '0.8',
      changefreq: 'daily',
    })),
    ...AREAS.map((a) => ({
      loc: `${base}/area/${a.slug}`,
      priority: '0.7',
      changefreq: 'daily',
    })),
    ...articles.map((a) => ({
      loc: `${base}/concurso/${a.slug}`,
      lastmod: (a.updated_at || a.published_at || '').slice(0, 10),
      priority: '0.9',
      changefreq: 'daily',
    })),
  ];

  const entries = urls
    .map(
      (u) =>
        `  <url><loc>${escapeXml(u.loc)}</loc>${u.lastmod ? `<lastmod>${escapeXml(u.lastmod)}</lastmod>` : ''}<changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>`;
}

export function renderRssXml(articles, settings) {
  const base = (settings.site_url || 'http://127.0.0.1:3001').replace(/\/$/, '');
  const siteName = settings.site_name || 'Edital Hoje';
  const items = articles
    .slice(0, 40)
    .map((a) => {
      const pubDate = new Date((a.published_at || '').replace(' ', 'T') + 'Z').toUTCString();
      return `  <item>
    <title>${escapeXml(a.title)}</title>
    <link>${escapeXml(`${base}/concurso/${a.slug}`)}</link>
    <guid>${escapeXml(`${base}/concurso/${a.slug}`)}</guid>
    <pubDate>${escapeXml(pubDate)}</pubDate>
    <description>${escapeXml(a.excerpt)}</description>
  </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
<channel>
  <title>${escapeXml(siteName)} — Concursos Públicos no Brasil</title>
  <link>${escapeXml(base)}</link>
  <description>${escapeXml(settings.site_tagline || '')}</description>
  <language>pt-BR</language>
${items}
</channel>
</rss>`;
}

export function renderRobotsTxt(settings) {
  const base = (settings.site_url || 'http://127.0.0.1:3001').replace(/\/$/, '');
  return `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/admin/\nSitemap: ${base}/sitemap.xml\n`;
}

export function renderAdsTxt(settings) {
  const pubId = (settings.adsense_publisher_id || '').trim();
  const match = pubId.match(/^ca-(pub-\d{10,20})$/);
  if (!match) {
    return '# Configure seu Google AdSense Publisher ID (ca-pub-...) em /admin para ativar o ads.txt automático.\n';
  }
  return `google.com, ${match[1]}, DIRECT, f08c47fec0942fa0\n`;
}
