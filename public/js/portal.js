/**
 * Interatividade progressiva da página pública do Edital Hoje.
 * 100% livre de innerHTML (compatível com CSP restrita e Trusted Types).
 */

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

const STATUS_PILL = {
  aberto: { label: 'Aberto', cls: 'pill-open' },
  previsto: { label: 'Previsto', cls: 'pill-planned' },
  banca_definida: { label: 'Banca', cls: 'pill-board' },
  encerrado: { label: 'Encerrado', cls: 'pill-closed' },
};

// 1. Mapa Interativo do Brasil na Página Inicial
async function initInteractiveMap() {
  const svg = document.getElementById('home-brazil-map');
  if (!svg) return;

  let currentMode = 'all';
  let selectedUf = '';
  let mapCache = null;

  const titleEl = document.getElementById('inspector-title');
  const summaryEl = document.getElementById('inspector-summary');
  const linkEl = document.getElementById('inspector-link');
  const listEl = document.getElementById('inspector-list');

  async function loadMapData(mode) {
    const res = await fetch(`/api/map?mode=${encodeURIComponent(mode)}`);
    if (!res.ok) return null;
    return res.json();
  }

  function applyColors(data) {
    const byUf = new Map((data.states || []).map((s) => [s.state_code, s]));
    svg.querySelectorAll('.br-state').forEach((pathEl) => {
      const uf = pathEl.getAttribute('data-uf');
      const st = byUf.get(uf) || { total: 0, open: 0, planned: 0 };
      const count = currentMode === 'aberto' ? st.open : currentMode === 'previsto' ? st.planned : st.total;
      const lvl = count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : count <= 6 ? 3 : 4;
      pathEl.setAttribute('class', `br-state br-lvl-${lvl}${selectedUf === uf ? ' is-selected' : ''}`);
    });
  }

  function renderInspector(uf) {
    if (!mapCache) return;
    selectedUf = uf;
    applyColors(mapCache);

    const byUf = new Map((mapCache.states || []).map((s) => [s.state_code, s]));
    const st = uf ? byUf.get(uf) : null;

    if (!uf) {
      titleEl.textContent = 'Panorama Nacional (Brasil)';
      linkEl.textContent = 'Ver federais →';
      linkEl.setAttribute('href', '/estado/nac');
      summaryEl.textContent = 'Selecione um estado no mapa para filtrar editais abertos e concursos programados.';
    } else {
      const name = svg.querySelector(`.br-state[data-uf="${uf}"]`)?.getAttribute('data-name') || uf;
      titleEl.textContent = `${name} (${uf})`;
      linkEl.textContent = `Página de ${uf} →`;
      linkEl.setAttribute('href', `/estado/${uf.toLowerCase()}`);
      summaryEl.textContent = st
        ? `${st.open} editais abertos · ${st.planned} previstos/banca · ${(st.vacancies || 0).toLocaleString('pt-BR')} vagas mapeadas.`
        : `Nenhum concurso publicado em ${name} neste filtro. Novos editais são monitorados 3x ao dia.`;
    }

    const items = (mapCache.articles || []).filter((a) => {
      if (uf && a.state_code !== uf) return false;
      if (currentMode === 'aberto' && a.status !== 'aberto') return false;
      if (currentMode === 'previsto' && a.status !== 'previsto' && a.status !== 'banca_definida') return false;
      return true;
    });

    clearNode(listEl);
    if (items.length === 0) {
      listEl.appendChild(
        el('p', {
          className: 'muted-text',
          text: 'Sem concursos listados para este recorte no momento. Confira também os concursos Nacionais/Federais.',
        })
      );
      return;
    }

    for (const a of items.slice(0, 6)) {
      const stMeta = STATUS_PILL[a.status] || STATUS_PILL.aberto;
      listEl.appendChild(
        el(
          'a',
          { href: `/concurso/${a.slug}`, className: 'mini-contest-row' },
          el(
            'div',
            {},
            el('strong', { text: a.organ || a.title }),
            el('span', { text: `${a.salary_text || 'Conforme edital'} · ${a.education_level}` })
          ),
          el('span', { className: `pill ${stMeta.cls}`, text: stMeta.label })
        )
      );
    }
  }

  svg.querySelectorAll('.br-state').forEach((pathEl) => {
    const uf = pathEl.getAttribute('data-uf');
    const activate = async () => {
      if (!mapCache) mapCache = await loadMapData(currentMode);
      renderInspector(selectedUf === uf ? '' : uf);
    };
    pathEl.addEventListener('click', activate);
    pathEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activate();
      }
    });
  });

  document.querySelectorAll('.mode-pill[data-map-mode]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      currentMode = btn.getAttribute('data-map-mode') || 'all';
      document.querySelectorAll('.mode-pill[data-map-mode]').forEach((b) => {
        b.classList.toggle('is-active', b === btn);
      });
      mapCache = await loadMapData(currentMode);
      if (mapCache) renderInspector(selectedUf);
    });
  });
}

// 2. Alerta de Editais por E-mail
function initAlertForm() {
  const form = document.getElementById('alert-form');
  if (!form) return;
  const feedback = document.getElementById('alert-feedback');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    feedback.hidden = true;
    feedback.classList.remove('is-error');
    if (!form.checkValidity()) {
      const invalid = form.querySelector(':invalid');
      if (invalid) invalid.focus();
      return;
    }
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const res = await fetch('/api/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: document.getElementById('alert-email').value.trim(),
          state_code: document.getElementById('alert-uf').value,
          area: document.getElementById('alert-area').value,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar alerta.');
      feedback.textContent = data.message || 'Alerta ativado com sucesso!';
      feedback.hidden = false;
      form.reset();
    } catch (err) {
      feedback.textContent = err.message;
      feedback.classList.add('is-error');
      feedback.hidden = false;
    } finally {
      btn.disabled = false;
    }
  });
}

// 3. Formulário de Contato
function initContactForm() {
  const form = document.getElementById('contact-form');
  if (!form) return;
  const feedback = document.getElementById('contact-feedback');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    feedback.hidden = true;
    feedback.classList.remove('is-error');
    if (!form.checkValidity()) {
      const invalid = form.querySelector(':invalid');
      if (invalid) invalid.focus();
      return;
    }
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: document.getElementById('c-name').value.trim(),
          email: document.getElementById('c-email').value.trim(),
          subject: document.getElementById('c-subject').value.trim(),
          message: document.getElementById('c-msg').value.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao enviar mensagem.');
      feedback.textContent = 'Mensagem enviada para nossa redação. Obrigado pelo contato!';
      feedback.hidden = false;
      form.reset();
    } catch (err) {
      feedback.textContent = err.message;
      feedback.classList.add('is-error');
      feedback.hidden = false;
    } finally {
      btn.disabled = false;
    }
  });
}

initInteractiveMap();
initAlertForm();
initContactForm();
