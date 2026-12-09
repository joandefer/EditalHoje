let csrfToken = null;

const state = {
  admin: null,
  catalog: null,
  articles: [],
  sources: [],
  runs: [],
  settings: {},
  scheduler: null,
  selectedArticleId: null,
  activeTab: 'articles',
};

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'className') node.className = v;
    else if (k === 'text') node.textContent = String(v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const ch of children.flat()) {
    if (ch === null || ch === undefined || ch === false) continue;
    node.appendChild(typeof ch === 'string' || typeof ch === 'number' ? document.createTextNode(String(ch)) : ch);
  }
  return node;
}

function clearNode(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
}

function toast(msg) {
  const region = document.getElementById('toast-region');
  const item = el('div', { className: 'toast', text: msg });
  region.appendChild(item);
  window.setTimeout(() => item.remove(), 4000);
}

async function apiReq(url, { method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && csrfToken) headers['X-CSRF-Token'] = csrfToken;

  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erro (${res.status})`);
  if (data.csrfToken) csrfToken = data.csrfToken;
  return data;
}

function showTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll('.admin-tab').forEach((b) => {
    b.classList.toggle('is-active', b.getAttribute('data-tab') === tabName);
  });
  for (const id of ['articles', 'scout', 'adsense', 'inbox']) {
    document.getElementById(`tab-${id}`).hidden = id !== tabName;
  }
}

async function bootstrap() {
  bindStaticEvents();
  try {
    const me = await apiReq('/api/admin/me');
    if (me.authenticated) {
      state.admin = me.admin;
      state.catalog = me.catalog;
      populateEditorSelects();
      showAuthenticatedUI();
      await loadDashboardData();
    }
  } catch {
    // permanece na tela de login
  }
}

function showAuthenticatedUI() {
  document.getElementById('admin-login-view').hidden = true;
  document.getElementById('admin-workspace').hidden = false;
  document.getElementById('admin-nav').hidden = false;
  document.getElementById('btn-admin-logout').hidden = false;
}

function populateEditorSelects() {
  const ufSel = document.getElementById('ed-uf');
  const areaSel = document.getElementById('ed-area');
  const imgSel = document.getElementById('ed-image');
  clearNode(ufSel);
  clearNode(areaSel);
  clearNode(imgSel);
  for (const s of state.catalog?.brStates || []) {
    ufSel.appendChild(el('option', { value: s.code, text: `${s.code} — ${s.name}` }));
  }
  for (const a of state.catalog?.areas || []) {
    areaSel.appendChild(el('option', { value: a.slug, text: a.label }));
    if (a.image) {
      imgSel.appendChild(el('option', { value: a.image, text: `Capa · ${a.label}` }));
    }
  }
}

async function loadDashboardData() {
  const [artData, scoutData, inboxData] = await Promise.all([
    apiReq('/api/admin/articles'),
    apiReq('/api/admin/scout'),
    apiReq('/api/admin/inbox'),
  ]);
  state.articles = artData.articles || [];
  state.sources = scoutData.sources || [];
  state.runs = scoutData.runs || [];
  state.settings = scoutData.settings || {};
  state.scheduler = scoutData.scheduler || null;

  renderArticlesList();
  renderScoutPanel();
  renderAdsenseSettings();
  renderInbox(inboxData);
}

function renderArticlesList() {
  const q = document.getElementById('adm-search-articles').value.trim().toLowerCase();
  const pubFilter = document.getElementById('adm-filter-pub').value;
  const list = document.getElementById('admin-articles-list');
  clearNode(list);

  const filtered = state.articles.filter((a) => {
    if (pubFilter !== 'all' && a.publish_status !== pubFilter) return false;
    if (q) {
      const hay = `${a.title} ${a.organ} ${a.state_code} ${a.board}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    list.appendChild(el('p', { className: 'muted-text', text: 'Nenhum artigo encontrado para o filtro.' }));
    return;
  }

  for (const a of filtered) {
    const isSel = state.selectedArticleId === a.id;
    const pubBadge =
      a.publish_status === 'published'
        ? el('span', { className: 'pill pill-open', text: 'Publicado' })
        : el('span', { className: 'pill pill-planned', text: 'Rascunho' });

    list.appendChild(
      el(
        'article',
        { className: `admin-item-row ${isSel ? 'is-selected' : ''}` },
        el(
          'div',
          { className: 'admin-item-top' },
          el('div', { className: 'admin-item-title', text: a.title }),
          pubBadge
        ),
        el('div', {
          className: 'admin-item-meta',
          text: `${a.organ} · ${a.state_code} · ${a.status} · ${a.ai_generated ? `IA (${a.ai_provider})` : 'Manual'}`,
        }),
        el(
          'div',
          { className: 'inline-row' },
          el('button', {
            type: 'button',
            className: 'btn btn-outline btn-sm',
            text: 'Editar',
            onClick: () => loadArticleIntoEditor(a),
          }),
          el('button', {
            type: 'button',
            className: 'btn btn-ghost btn-sm',
            text: a.publish_status === 'published' ? 'Mover p/ Rascunho' : 'Publicar agora',
            onClick: () => toggleArticlePublish(a),
          }),
          a.publish_status === 'published'
            ? el('a', {
                href: `/concurso/${a.slug}`,
                target: '_blank',
                className: 'link-inline',
                text: 'Abrir ↗',
              })
            : null
        )
      )
    );
  }
}

function resetEditorToNew() {
  state.selectedArticleId = null;
  document.getElementById('article-editor-form').reset();
  document.getElementById('ed-id').value = '';
  document.getElementById('editor-heading').textContent = 'Novo Artigo de Concurso';
  document.getElementById('editor-meta-pill').textContent = 'Manual';
  document.getElementById('btn-delete-article').hidden = true;
  document.getElementById('editor-error').hidden = true;
  renderArticlesList();
}

function loadArticleIntoEditor(a) {
  state.selectedArticleId = a.id;
  document.getElementById('ed-id').value = String(a.id);
  document.getElementById('editor-heading').textContent = 'Editar Artigo';
  document.getElementById('editor-meta-pill').textContent = a.ai_generated ? `Gerado por IA` : 'Editorial';
  document.getElementById('btn-delete-article').hidden = false;
  document.getElementById('editor-error').hidden = true;

  document.getElementById('ed-title').value = a.title || '';
  document.getElementById('ed-organ').value = a.organ || '';
  document.getElementById('ed-pub-status').value = a.publish_status || 'published';
  document.getElementById('ed-uf').value = a.state_code || 'NAC';
  document.getElementById('ed-city').value = a.city || '';
  document.getElementById('ed-sphere').value = a.sphere || 'Estadual';
  document.getElementById('ed-status').value = a.status || 'aberto';
  document.getElementById('ed-area').value = a.area || 'administrativa';
  document.getElementById('ed-education').value = a.education_level || 'Todos os Níveis';
  document.getElementById('ed-vacancies').value = a.vacancies_count ? String(a.vacancies_count) : '';
  document.getElementById('ed-salary-text').value = a.salary_text || '';
  document.getElementById('ed-board').value = a.board || '';
  document.getElementById('ed-deadline').value = a.registration_deadline || '';
  document.getElementById('ed-exam').value = a.exam_date || '';
  document.getElementById('ed-fee').value = a.registration_fee || '';
  document.getElementById('ed-cycle').value = a.cycle_tag || 'aberto_recente';
  document.getElementById('ed-image').value = a.image_url || '/assets/images/area-administrativa.jpg';
  document.getElementById('ed-official-url').value = a.official_site_url || '';
  document.getElementById('ed-url').value = a.edital_url || '';
  let subjectsText = '';
  try {
    const parsed = JSON.parse(a.base_subjects_json || '[]');
    if (Array.isArray(parsed)) subjectsText = parsed.join(', ');
  } catch {
    subjectsText = '';
  }
  document.getElementById('ed-subjects').value = subjectsText;
  document.getElementById('ed-excerpt').value = a.excerpt || '';
  document.getElementById('ed-content').value = a.content_md || '';
  renderArticlesList();
}

async function toggleArticlePublish(a) {
  try {
    const next = a.publish_status === 'published' ? 'draft' : 'published';
    await apiReq(`/api/admin/articles/${a.id}`, { method: 'PATCH', body: { publish_status: next } });
    toast(next === 'published' ? 'Artigo publicado no site.' : 'Artigo movido para rascunho.');
    await loadDashboardData();
  } catch (err) {
    toast(err.message);
  }
}

function renderScoutPanel() {
  const s = state.settings;
  if (state.scheduler) {
    document.getElementById('scout-schedule-desc').textContent =
      `Agenda ativa: ${state.scheduler.scheduleText} · Próxima execução: ${state.scheduler.nextRunLabel}`;
  }

  document.getElementById('set-scout-enabled').checked = s.scout_enabled !== 'false';
  document.getElementById('set-auto-publish').checked = s.scout_auto_publish !== 'false';
  document.getElementById('set-hours').value = s.scout_hours_brt || '8,13,19';
  document.getElementById('set-max-run').value = s.scout_max_per_run || '8';
  document.getElementById('set-ai-provider').value = s.ai_provider || 'local';
  document.getElementById('set-gemini-key').value = s.gemini_api_key ? '********' : '';
  document.getElementById('set-openai-key').value = s.openai_api_key ? '********' : '';

  const srcList = document.getElementById('sources-list');
  clearNode(srcList);
  for (const src of state.sources) {
    srcList.appendChild(
      el(
        'div',
        { className: 'admin-item-row' },
        el(
          'div',
          { className: 'admin-item-top' },
          el('strong', { className: 'admin-item-title', text: src.name }),
          el('span', { className: src.enabled ? 'pill pill-open' : 'pill pill-closed', text: src.enabled ? 'Ativa' : 'Pausada' })
        ),
        el('div', { className: 'admin-item-meta mono', text: src.url }),
        el('div', {
          className: 'admin-item-meta',
          text: `Último status: ${src.last_status} · ${src.items_found} itens no RSS`,
        }),
        el(
          'div',
          { className: 'inline-row' },
          el('button', {
            type: 'button',
            className: 'btn btn-ghost btn-sm',
            text: src.enabled ? 'Pausar' : 'Ativar',
            onClick: async () => {
              await apiReq(`/api/admin/sources/${src.id}`, {
                method: 'PATCH',
                body: { enabled: !src.enabled },
              });
              await loadDashboardData();
            },
          }),
          el('button', {
            type: 'button',
            className: 'btn btn-ghost btn-sm',
            text: 'Remover',
            onClick: async () => {
              await apiReq(`/api/admin/sources/${src.id}`, { method: 'DELETE' });
              toast('Fonte removida.');
              await loadDashboardData();
            },
          })
        )
      )
    );
  }

  const runsList = document.getElementById('scout-runs-list');
  clearNode(runsList);
  if (!state.runs.length) {
    runsList.appendChild(el('p', { className: 'muted-text', text: 'Nenhuma varredura executada ainda. Clique em "Executar Pesquisa Agora (Ao Vivo)" acima.' }));
  } else {
    for (const r of state.runs) {
      runsList.appendChild(
        el(
          'div',
          { className: 'admin-item-row' },
          el(
            'div',
            { className: 'admin-item-top' },
            el('strong', { className: 'admin-item-title', text: r.summary }),
            el('span', { className: 'pill pill-uf mono', text: `${r.duration_ms} ms` })
          ),
          el('div', {
            className: 'admin-item-meta',
            text: `${r.created_at} · Gatilho: ${r.trigger_type} · Motor: ${r.ai_provider} · Itens analisados: ${r.items_scanned}`,
          })
        )
      );
    }
  }
}

function renderAdsenseSettings() {
  const s = state.settings;
  document.getElementById('ads-enabled').checked = s.adsense_enabled === 'true';
  document.getElementById('ads-pub-id').value = s.adsense_publisher_id || '';
  document.getElementById('ads-slot-top').value = s.adsense_slot_top || '';
  document.getElementById('ads-slot-infeed').value = s.adsense_slot_infeed || '';
  document.getElementById('ads-slot-article').value = s.adsense_slot_article || '';
  document.getElementById('ads-slot-sidebar').value = s.adsense_slot_sidebar || '';
  document.getElementById('set-site-url').value = s.site_url || '';
}

function renderInbox(data) {
  const alerts = data.alerts || [];
  const messages = data.messages || [];
  document.getElementById('alerts-count').textContent = String(alerts.length);
  document.getElementById('messages-count').textContent = String(messages.length);

  const alList = document.getElementById('alerts-list');
  clearNode(alList);
  if (!alerts.length) {
    alList.appendChild(el('p', { className: 'muted-text', text: 'Nenhum assinante de alerta ainda.' }));
  } else {
    for (const a of alerts) {
      alList.appendChild(
        el(
          'div',
          { className: 'admin-item-row' },
          el('strong', { className: 'admin-item-title', text: a.email }),
          el('div', { className: 'admin-item-meta', text: `UF: ${a.state_code || 'Brasil'} · Área: ${a.area || 'Todas'} · ${a.created_at}` })
        )
      );
    }
  }

  const msgList = document.getElementById('messages-list');
  clearNode(msgList);
  if (!messages.length) {
    msgList.appendChild(el('p', { className: 'muted-text', text: 'Nenhuma mensagem recebida ainda.' }));
  } else {
    for (const m of messages) {
      msgList.appendChild(
        el(
          'div',
          { className: 'admin-item-row' },
          el('strong', { className: 'admin-item-title', text: `${m.subject} — ${m.name}` }),
          el('div', { className: 'admin-item-meta', text: `${m.email} · ${m.created_at}` }),
          el('div', { text: m.message })
        )
      );
    }
  }
}

async function triggerScoutNow(btn) {
  btn.disabled = true;
  const origText = btn.textContent;
  btn.textContent = 'Pesquisando fontes ao vivo...';
  const banner = document.getElementById('scout-live-result');
  try {
    const res = await apiReq('/api/admin/scout/run', { method: 'POST', body: {} });
    banner.textContent = `Pesquisa concluída: ${res.summary}`;
    banner.hidden = false;
    toast(res.summary);
    await loadDashboardData();
  } catch (err) {
    toast(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = origText;
  }
}

function bindStaticEvents() {
  document.getElementById('btn-toggle-adm-pass').addEventListener('click', (e) => {
    const inp = document.getElementById('adm-password');
    const showing = inp.type === 'text';
    inp.type = showing ? 'password' : 'text';
    e.currentTarget.setAttribute('aria-pressed', String(!showing));
    e.currentTarget.textContent = showing ? 'Mostrar' : 'Ocultar';
  });

  document.getElementById('admin-login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('admin-login-error');
    errBox.hidden = true;
    try {
      const data = await apiReq('/api/admin/login', {
        method: 'POST',
        body: {
          email: document.getElementById('adm-email').value.trim(),
          password: document.getElementById('adm-password').value,
        },
      });
      state.admin = data.admin;
      state.catalog = data.catalog;
      populateEditorSelects();
      showAuthenticatedUI();
      await loadDashboardData();
      toast('Bem-vindo ao Painel Editorial.');
    } catch (err) {
      errBox.textContent = err.message;
      errBox.hidden = false;
    }
  });

  document.getElementById('btn-admin-logout').addEventListener('click', async () => {
    await apiReq('/api/admin/logout', { method: 'POST', body: {} });
    window.location.reload();
  });

  document.querySelectorAll('.admin-tab').forEach((btn) => {
    btn.addEventListener('click', () => showTab(btn.getAttribute('data-tab')));
  });

  document.getElementById('adm-search-articles').addEventListener('input', renderArticlesList);
  document.getElementById('adm-filter-pub').addEventListener('change', renderArticlesList);
  document.getElementById('btn-new-article').addEventListener('click', resetEditorToNew);

  document.getElementById('btn-run-scout-now').addEventListener('click', (e) => triggerScoutNow(e.currentTarget));
  document.getElementById('btn-run-scout-quick').addEventListener('click', (e) => triggerScoutNow(e.currentTarget));

  document.getElementById('article-editor-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('editor-error');
    errBox.hidden = true;
    const id = document.getElementById('ed-id').value;
    const payload = {
      title: document.getElementById('ed-title').value.trim(),
      organ: document.getElementById('ed-organ').value.trim(),
      publish_status: document.getElementById('ed-pub-status').value,
      state_code: document.getElementById('ed-uf').value,
      city: document.getElementById('ed-city').value.trim(),
      sphere: document.getElementById('ed-sphere').value,
      status: document.getElementById('ed-status').value,
      area: document.getElementById('ed-area').value,
      education_level: document.getElementById('ed-education').value,
      vacancies_count: document.getElementById('ed-vacancies').value.trim(),
      salary_text: document.getElementById('ed-salary-text').value.trim(),
      board: document.getElementById('ed-board').value.trim(),
      registration_deadline: document.getElementById('ed-deadline').value.trim(),
      exam_date: document.getElementById('ed-exam').value.trim(),
      registration_fee: document.getElementById('ed-fee').value.trim(),
      cycle_tag: document.getElementById('ed-cycle').value,
      image_url: document.getElementById('ed-image').value,
      official_site_url: document.getElementById('ed-official-url').value.trim(),
      edital_url: document.getElementById('ed-url').value.trim(),
      base_subjects: document.getElementById('ed-subjects').value.trim(),
      excerpt: document.getElementById('ed-excerpt').value.trim(),
      content_md: document.getElementById('ed-content').value.trim(),
    };

    try {
      if (id) {
        await apiReq(`/api/admin/articles/${id}`, { method: 'PATCH', body: payload });
        toast('Artigo atualizado com sucesso.');
      } else {
        const res = await apiReq('/api/admin/articles', { method: 'POST', body: payload });
        state.selectedArticleId = res.article.id;
        toast('Novo artigo salvo e publicado no portal!');
      }
      await loadDashboardData();
    } catch (err) {
      errBox.textContent = err.message;
      errBox.hidden = false;
    }
  });

  document.getElementById('btn-delete-article').addEventListener('click', async () => {
    const id = document.getElementById('ed-id').value;
    if (!id || !window.confirm('Deseja realmente excluir este artigo?')) return;
    await apiReq(`/api/admin/articles/${id}`, { method: 'DELETE' });
    toast('Artigo excluído.');
    resetEditorToNew();
    await loadDashboardData();
  });

  document.getElementById('scout-settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      scout_enabled: document.getElementById('set-scout-enabled').checked ? 'true' : 'false',
      scout_auto_publish: document.getElementById('set-auto-publish').checked ? 'true' : 'false',
      scout_hours_brt: document.getElementById('set-hours').value.trim(),
      scout_max_per_run: document.getElementById('set-max-run').value.trim(),
      ai_provider: document.getElementById('set-ai-provider').value,
    };
    const gemKey = document.getElementById('set-gemini-key').value.trim();
    const oaiKey = document.getElementById('set-openai-key').value.trim();
    if (gemKey && gemKey !== '********') payload.gemini_api_key = gemKey;
    if (oaiKey && oaiKey !== '********') payload.openai_api_key = oaiKey;

    await apiReq('/api/admin/settings', { method: 'PATCH', body: payload });
    toast('Configurações do Robô IA 3x/dia salvas.');
    await loadDashboardData();
  });

  document.getElementById('add-source-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await apiReq('/api/admin/sources', {
        method: 'POST',
        body: {
          name: document.getElementById('src-name').value.trim(),
          category: document.getElementById('src-cat').value,
          url: document.getElementById('src-url').value.trim(),
        },
      });
      e.currentTarget.reset();
      toast('Nova fonte RSS adicionada.');
      await loadDashboardData();
    } catch (err) {
      toast(err.message);
    }
  });

  document.getElementById('adsense-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    await apiReq('/api/admin/settings', {
      method: 'PATCH',
      body: {
        adsense_enabled: document.getElementById('ads-enabled').checked ? 'true' : 'false',
        adsense_publisher_id: document.getElementById('ads-pub-id').value.trim(),
        adsense_slot_top: document.getElementById('ads-slot-top').value.trim(),
        adsense_slot_infeed: document.getElementById('ads-slot-infeed').value.trim(),
        adsense_slot_article: document.getElementById('ads-slot-article').value.trim(),
        adsense_slot_sidebar: document.getElementById('ads-slot-sidebar').value.trim(),
        site_url: document.getElementById('set-site-url').value.trim(),
      },
    });
    toast('Configurações do Google AdSense e SEO salvas!');
    await loadDashboardData();
  });
}

bootstrap();
