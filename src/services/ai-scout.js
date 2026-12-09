import {
  AREA_IMAGES,
  BR_STATES,
  DEFAULT_BASE_SUBJECTS_BY_AREA,
  KNOWN_BOARDS,
} from '../config/catalog.js';
import { getSettingsMap } from '../db/database.js';
import { cleanSingleLine, cleanText, isSafeExternalUrl, sanitizeHttpUrl, sha256, slugify } from '../security/crypto.js';

const MAX_AGE_DAYS = 60; // Últimos 2 meses para concursos recentes

const STATE_NAME_MATCHERS = BR_STATES.filter((s) => s.code !== 'NAC' && s.code !== 'PA').map((s) => ({
  code: s.code,
  nameNorm: normalizeSearch(s.name),
}));

const CITY_TO_UF = [
  ['sao paulo', 'SP'], ['campinas', 'SP'], ['santos', 'SP'], ['guarulhos', 'SP'], ['sorocaba', 'SP'], ['ribeirao preto', 'SP'], ['osasco', 'SP'], ['barueri', 'SP'], ['praia grande', 'SP'], ['paulinia', 'SP'],
  ['rio de janeiro', 'RJ'], ['niteroi', 'RJ'], ['duque de caxias', 'RJ'], ['marica', 'RJ'],
  ['belo horizonte', 'MG'], ['uberlandia', 'MG'], ['juiz de fora', 'MG'], ['contagem', 'MG'],
  ['salvador', 'BA'], ['feira de santana', 'BA'], ['camacari', 'BA'],
  ['curitiba', 'PR'], ['londrina', 'PR'], ['maringa', 'PR'],
  ['porto alegre', 'RS'], ['caxias do sul', 'RS'],
  ['florianopolis', 'SC'], ['joinville', 'SC'], ['blumenau', 'SC'],
  ['recife', 'PE'], ['olinda', 'PE'], ['jaboatao', 'PE'],
  ['fortaleza', 'CE'], ['brasilia', 'DF'], ['goiania', 'GO'], ['anapolis', 'GO'],
  ['manaus', 'AM'], ['belem', 'PA'], ['vitoria', 'ES'], ['vila velha', 'ES'],
  ['natal', 'RN'], ['joao pessoa', 'PB'], ['maceio', 'AL'], ['aracaju', 'SE'],
  ['teresina', 'PI'], ['sao luis', 'MA'], ['cuiaba', 'MT'], ['campo grande', 'MS'],
  ['palmas', 'TO'], ['porto velho', 'RO'], ['rio branco', 'AC'], ['macapa', 'AP'], ['boa vista', 'RR'],
];

const FEDERAL_KEYWORDS = [
  'policia federal', 'prf', 'receita federal', 'inss', 'ibge', 'correios', 'banco do brasil',
  'caixa economica', 'petrobras', 'anvisa', 'ibama', 'icmbio', 'cnu', 'concurso nacional unificado',
  'ministerio', 'stf', 'stj', 'tse', 'tcu', 'cgu', 'agu', 'bndes', 'bacen', 'banco central',
  'exercito', 'marinha', 'aeronautica', 'ebserh', 'embrapa', 'fiocruz', 'dnit', 'incra', 'cofen',
];

const BOARD_TIPS = {
  Cebraspe: 'O Cebraspe frequentemente aplica julgamento de itens (Certo ou Errado) com penalidade por erro. Treinar gestão de risco e leitura precisa de exceções legais faz grande diferença.',
  FGV: 'A FGV é reconhecida por enunciados longos e interpretativos, especialmente em Língua Portuguesa e estudos de caso nas disciplinas específicas.',
  FCC: 'A Fundação Carlos Chagas valoriza domínio objetivo da legislação literal, jurisprudência consolidada e questões bem distribuídas sobre todo o edital.',
  Vunesp: 'A Vunesp prioriza literalidade da lei, interpretação direta de texto e questões clássicas de matemática/raciocínio lógico com padrão recorrente.',
  Cesgranrio: 'A Cesgranrio trabalha com enunciados claros e foco forte em atualidades do setor, matemática financeira e conhecimentos aplicados.',
  IBFC: 'O IBFC apresenta questões diretas e fiéis ao conteúdo programático, premiando quem revisa resumos objetivos e resolve baterias de provas anteriores.',
  'Instituto AOCP': 'O Instituto AOCP combina questões objetivas de lei seca com situações cotidianas do cargo, exigindo atenção redobrada aos detalhes.',
  Quadrix: 'O Instituto Quadrix costuma adotar provas no estilo Certo ou Errado e cobra legislação específica do órgão com grande peso.',
  Fundatec: 'A Fundatec organiza forte volume de seleções no Sul e Sudeste com provas objetivas equilibradas entre Português, Legislação e Específicas.',
};

function normalizeSearch(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function stripHtml(html) {
  return decodeHtmlEntities(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  return m ? decodeHtmlEntities(m[1]).trim() : '';
}

export function parseRssXml(xmlText) {
  const items = [];
  const itemMatches = String(xmlText || '').match(/<item\b[\s\S]*?<\/item>/gi) || [];
  for (const raw of itemMatches) {
    const title = cleanSingleLine(stripHtml(extractTag(raw, 'title')), 220);
    const link = sanitizeHttpUrl(stripHtml(extractTag(raw, 'link')));
    const desc = cleanText(stripHtml(extractTag(raw, 'description') || extractTag(raw, 'content:encoded')), 1600);
    const pubDate = cleanSingleLine(extractTag(raw, 'pubDate'), 60);
    if (title && link) {
      items.push({ title, link, description: desc, pubDate });
    }
  }
  return items;
}

export function isWithinRecentWindow(pubDateStr, maxDays = MAX_AGE_DAYS) {
  if (!pubDateStr) return true;
  const parsed = new Date(pubDateStr);
  if (Number.isNaN(parsed.getTime())) return true;
  const ageDays = (Date.now() - parsed.getTime()) / (24 * 60 * 60 * 1000);
  return ageDays <= maxDays && ageDays >= -7;
}

export function isConcursoRelevant(title, description) {
  const titleNorm = normalizeSearch(title);
  const titlePositives = [
    'concurso', 'edital', 'processo seletivo', 'seletivo', 'chamada publica',
    'inscricoes', 'vagas', 'banca definida', 'banca contratada', 'autorizado',
    'previsto', 'prefeitura', 'camara municipal', 'guarda municipal', 'certame',
  ];
  const negatives = [
    'gabarito', 'resultado final', 'nota de corte', 'como calcular', 'dicas de portugues',
    'curso gratuito', 'e-books', 'ebook', 'recurso', 'provas aplicadas', 'prova aplicada',
    'equilibrio economico', 'lei nº 14.133', 'confira os editais abertos', 'mais de 40 editais',
    'reunem mais de', 'veja a lista', 'confira a lista', 'concursos com inscricoes abertas',
    'inscricoes terminam', 'encerram nesta semana',
    'sujeito passivo', 'regime especial', 'intimacao', 'simulado', 'resumo de ',
    'como estudar', 'o que estudar', 'o que cai na prova', 'gabarito extraoficial',
  ];
  // Exige sinal real de concurso/edital/vagas no TÍTULO (evita artigos de estudo tipo "Sujeito passivo SEFAZ/AL")
  if (!titlePositives.some((p) => titleNorm.includes(p))) return false;
  if (negatives.some((n) => titleNorm.includes(n))) return false;
  if (
    /^(?:concursos|editais)\s+(?:abertos|previstos|publicos|autorizados|em 202\d|202\d|no brasil|nesta semana|da semana|ambientais|municipais|estaduais|federais|administrativos|policiais|fiscais|bancarios|educacionais)/i.test(
      titleNorm
    )
  ) {
    return false;
  }
  return true;
}

function detectStateAndCity(text) {
  const norm = normalizeSearch(text);
  // 1. Sigla explícita (case-sensitive!)
  const ufMatch = text.match(
    /(?:[-/(,\s])(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)(?:\b|[)/,.\s]|$)/
  );
  if (ufMatch) {
    return { state_code: ufMatch[1], city: '' };
  }
  // 2. Pará explicitamente acentuado ou "estado do para" (nunca a preposição "para"!)
  if (/\bPará\b/.test(text) || /\b(?:estado do para|no para|governo do para)\b/.test(norm)) {
    return { state_code: 'PA', city: '' };
  }
  // 3. Demais 26 estados por nome completo com fronteira de palavra
  for (const st of STATE_NAME_MATCHERS) {
    const re = new RegExp(`\\b${st.nameNorm}\\b`, 'i');
    if (re.test(norm)) {
      return { state_code: st.code, city: '' };
    }
  }
  // 4. Principais cidades
  for (const [cityNorm, uf] of CITY_TO_UF) {
    const re = new RegExp(`\\b${cityNorm}\\b`, 'i');
    if (re.test(norm)) {
      const cap = cityNorm.replace(/\b\w/g, (c) => c.toUpperCase());
      return { state_code: uf, city: cap };
    }
  }
  // 5. Órgãos federais
  if (FEDERAL_KEYWORDS.some((kw) => norm.includes(kw))) {
    return { state_code: 'NAC', city: 'Todo o Brasil' };
  }
  return { state_code: 'NAC', city: 'Nacional' };
}

function isOfficialInstitutionOrBoardUrl(urlStr) {
  if (!urlStr) return false;
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    return (
      /\.(?:gov|jus|leg|edu|def|mp|mil)\.br$/i.test(host) ||
      /(?:fgv\.br|cebraspe\.org\.br|vunesp\.com\.br|concursosfcc\.com\.br|quadrix\.org\.br|ibfc\.org\.br|fundatec\.org\.br|institutoaocp\.org\.br|cesgranrio\.org\.br|idecan\.org\.br|fepese\.org\.br)$/i.test(
        host
      )
    );
  } catch {
    return false;
  }
}

function detectStatus(text, sourceCategory, board = 'A definir', rawTitle = '') {
  const titleNorm = normalizeSearch(rawTitle);
  const norm = normalizeSearch(text);
  const hasExplicitBoardPhrase =
    /\b(?:banca definida|banca contratada|define banca|define a banca|escolhe banca|escolhe a banca|escolheu a banca|contratou a banca)\b/.test(
      norm
    );
  if (hasExplicitBoardPhrase && (board !== 'A definir' || /\b(?:banca definida|banca contratada)\b/.test(titleNorm))) {
    return 'banca_definida';
  }

  // Futuro explícito (2027 / PLOA / autorização / comissão) antes de frases genéricas com "abre vagas"
  if (
    /\b(?:previsto|autorizado|comissao formada|edital em breve|em 2027|para 2027|ploa 2027)\b/.test(titleNorm) ||
    norm.includes('em 2027') ||
    norm.includes('para 2027') ||
    norm.includes('ploa 2027')
  ) {
    return 'previsto';
  }

  // Sinais fortes no título de edital já publicado ou em andamento
  if (
    /\b(?:inscricoes abertas|edital publicado|edital divulgado|abre inscricoes|abre vagas|abre seletivo|abre edital|abre cadastro|lanca edital|publica edital|edital aberto|edital retificado|edital e inscricao|anuncia \d+ vagas|anuncia vagas)\b/.test(
      titleNorm
    )
  ) {
    return 'aberto';
  }

  if (
    norm.includes('inscricoes abertas') ||
    norm.includes('edital publicado') ||
    norm.includes('edital divulgado') ||
    norm.includes('abre inscricoes') ||
    norm.includes('lanca edital') ||
    norm.includes('publica edital') ||
    norm.includes('edital aberto') ||
    norm.includes('edital retificado')
  ) {
    return 'aberto';
  }

  if (
    norm.includes('previsto') ||
    norm.includes('autorizado') ||
    norm.includes('comissao formada') ||
    norm.includes('edital em breve') ||
    sourceCategory === 'previstos'
  ) {
    return 'previsto';
  }

  return 'aberto';
}

function detectCycleTag(text, status, sourceCategory = 'abertos') {
  const norm = normalizeSearch(text);
  if (status === 'aberto') return 'aberto_recente';
  if (norm.includes('2027') || norm.includes('ploa 2027')) return 'previsto_2027';
  if (
    status === 'banca_definida' ||
    norm.includes('dezembro') ||
    norm.includes('2026') ||
    norm.includes('iminente') ||
    norm.includes('em breve')
  ) {
    return 'dezembro_2026';
  }
  return sourceCategory === 'previstos' ? 'previsto_2027' : 'aberto_recente';
}

function detectArea(text) {
  const norm = normalizeSearch(text);
  if (/\b(policia|pm|pc|gcm|guarda municipal|bombeiro|penal|delegado|seguranca publica)\b/.test(norm)) return 'policial';
  if (/\b(tribunal|tribunais|tj|trt|tre|trf|tjsp|ministerio publico|defensoria|escrevente|magistratura|promotor|procurador)\b/.test(norm)) return 'tribunais';
  if (/\b(sefaz|auditor fiscal|receita federal|tce|tcu|cgu|controladoria|tributario|fiscal)\b/.test(norm)) return 'fiscal';
  if (/\b(saude|enfermagem|enfermeiro|medico|hospital|ebserh|sus|farmacia|odontologia|crf|cro|coren|cofen)\b/.test(norm)) return 'saude';
  if (/\b(professor|professores|educacao|magisterio|pedagogo|universidade|instituto federal|if\b|ifnmg|ufca|furg|fieb|docente)\b/.test(norm)) return 'educacao';
  if (/\b(banco|caixa economica|banrisul|escriturario|bancario|bacen)\b/.test(norm)) return 'bancaria';
  if (/\b(tecnologia da informacao|desenvolvedor|analista de ti|sistemas|ciencia de dados)\b/.test(norm)) return 'ti';
  if (/\b(engenharia|engenheiro|arquitetura|arquiteto|cau|crea|obras|edificacoes|sanemar|igam)\b/.test(norm)) return 'engenharia';
  if (/\b(prefeitura|camara municipal|municipio)\b/.test(norm)) return 'prefeituras';
  return 'administrativa';
}

function detectEducation(text) {
  const norm = normalizeSearch(text);
  const hasFund = norm.includes('fundamental');
  const hasMed = norm.includes('nivel medio') || norm.includes('ensino medio') || norm.includes('tecnico');
  const hasSup = norm.includes('nivel superior') || norm.includes('graduacao') || norm.includes('bacharel') || norm.includes('licenciatura');
  const count = [hasFund, hasMed, hasSup].filter(Boolean).length;
  if (count >= 2) return 'Todos os Níveis';
  if (hasSup) return 'Nível Superior';
  if (hasMed) return 'Nível Médio / Técnico';
  if (hasFund) return 'Nível Fundamental';
  return 'Todos os Níveis';
}

function detectBoard(text) {
  const norm = normalizeSearch(text);
  for (const board of KNOWN_BOARDS) {
    if (board === 'A definir') continue;
    const re = new RegExp(`\\b${normalizeSearch(board)}\\b`, 'i');
    if (re.test(norm)) return board;
  }
  return 'A definir';
}

function detectVacancies(text) {
  const m = text.match(/(\d{1,3}(?:\.\d{3})*|\d+)\s*(?:vagas?|oportunidades?|postos?)/i);
  if (!m) return 0;
  const n = Number.parseInt(m[1].replace(/\./g, ''), 10);
  return Number.isFinite(n) && n > 0 && n <= 200000 ? n : 0;
}

function detectSalary(text) {
  const matches = [...text.matchAll(/R\$\s*([\d.]+(?:,\d{1,2})?)(?:\s*(mil))?/gi)];
  const values = [];
  for (const m of matches) {
    let val;
    if (m[2]) {
      val = Math.round(Number(m[1].replace(',', '.')) * 1000);
    } else {
      val = Math.round(Number(m[1].replace(/\./g, '').replace(',', '.')));
    }
    if (Number.isFinite(val) && val >= 1000 && val <= 90000) {
      values.push(val);
    }
  }
  if (!values.length) {
    return { salary_min: null, salary_max: null, salary_text: 'Conforme edital oficial' };
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const fmt = (n) => `R$ ${n.toLocaleString('pt-BR')}`;
  return {
    salary_min: min,
    salary_max: max,
    salary_text: min === max ? `Até ${fmt(max)}` : `${fmt(min)} a ${fmt(max)}`,
  };
}

function detectOrgan(title) {
  let clean = cleanSingleLine(
    title
      .replace(/\s+-\s+[^-]+$/, '') // Remove sufixo " - Nome do Portal" comum no Google News
      .replace(/^edital\s+(?:de\s+)?/i, '')
      .replace(/^concurso\s+(?:p[uú]blico\s+)?(?:da\s+|do\s+|de\s+)?/i, '')
      .replace(/^processo\s+seletivo\s+(?:simplificado\s+)?(?:da\s+|do\s+|de\s+)?/i, '')
      .replace(/^seletivo\s+(?:da\s+|do\s+|de\s+)?/i, ''),
    105
  );
  clean = clean
    .split(/[:–—|]|\s+(?:e\s+aberto|[ée]\s+aberto|abre|abrem|divulga|publica|lan[çc]a|tem|prev[êe]|autoriza|define|anuncia|oferece|seleciona|realiza|recebe|convoca)\b/i)[0]
    .replace(/[,–—-]\s*$/, '')
    .trim();
  clean = clean
    .replace(/,\s*(?:em|no|na)\s+[A-ZÀ-Ú][^\n,]+$/i, '')
    .replace(/(?:,\s*|\s+-\s*|\s+)(?:AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/i, '')
    .replace(/^(?:da|do|de|em|na|no)\s+/i, '')
    .replace(/[,–—-]\s*$/, '')
    .trim();
  return clean.length >= 3 ? clean.slice(0, 72) : cleanSingleLine(title, 72);
}

function buildOrganFingerprintKey(organ) {
  return normalizeSearch(organ)
    .replace(/\(.*?\)/g, ' ')
    .replace(/\b(?:prefeitura|camara|municipal|governo|estado|instituto|federal|conselho|regional|de|da|do|dos|das|em|no|na)\b/g, ' ')
    .replace(/\b(?:ac|al|ap|am|ba|ce|df|es|go|ma|mt|ms|mg|pa|pb|pr|pe|pi|rj|rn|rs|ro|rr|sc|sp|se|to)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .slice(0, 48);
}

export function extractFactsFromItem(item, sourceName, sourceCategory = 'abertos') {
  const combined = `${item.title}. ${item.description}`;
  const { state_code, city } = detectStateAndCity(combined);
  const board = detectBoard(combined);
  const status = detectStatus(combined, sourceCategory, board, item.title);
  const cycle_tag = detectCycleTag(combined, status, sourceCategory);
  const area = detectArea(combined);
  const education_level = detectEducation(combined);
  const vacancies_count = detectVacancies(combined);
  const salary = detectSalary(combined);
  const organ = detectOrgan(item.title);
  const sphere =
    state_code === 'NAC'
      ? 'Federal'
      : normalizeSearch(combined).includes('prefeitura') || normalizeSearch(combined).includes('camara municipal')
        ? 'Municipal'
        : 'Estadual';
  const officialUrl = isOfficialInstitutionOrBoardUrl(item.link) ? item.link : '';

  return {
    raw_title: item.title,
    raw_snippet: item.description.slice(0, 420),
    source_name: sourceName,
    source_url: item.link,
    official_site_url: officialUrl,
    edital_url: item.link,
    image_url: AREA_IMAGES[area] || '/assets/images/area-administrativa.jpg',
    base_subjects: DEFAULT_BASE_SUBJECTS_BY_AREA[area] || DEFAULT_BASE_SUBJECTS_BY_AREA.administrativa,
    organ,
    state_code,
    city: city || (state_code === 'NAC' ? 'Todo o Brasil' : `Estado (${state_code})`),
    sphere,
    status,
    cycle_tag,
    area,
    education_level,
    vacancies_count,
    salary_min: salary.salary_min,
    salary_max: salary.salary_max,
    salary_text: salary.salary_text,
    board,
    registration_deadline: status === 'aberto' ? 'Consulte o edital oficial' : 'A definir no edital',
    exam_date: cycle_tag === 'previsto_2027' ? 'Previsão 2027' : 'A confirmar no cronograma',
  };
}

async function composeOriginalArticle(facts, settings) {
  const provider = settings.ai_provider || 'local';

  if (provider === 'gemini' && settings.gemini_api_key) {
    try {
      const model = settings.gemini_model || 'gemini-2.5-flash';
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(settings.gemini_api_key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(18000),
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: buildAiEditorialPrompt(facts) }] }],
            generationConfig: { temperature: 0.45, responseMimeType: 'application/json' },
          }),
        }
      );
      if (res.ok) {
        const json = await res.json();
        const parsed = JSON.parse(json.candidates?.[0]?.content?.parts?.[0]?.text || '{}');
        if (parsed.title && parsed.content_md && parsed.excerpt) {
          return {
            title: cleanSingleLine(parsed.title, 140),
            excerpt: cleanSingleLine(parsed.excerpt, 260),
            content_md: cleanText(parsed.content_md, 6000),
            base_subjects: Array.isArray(parsed.base_subjects) && parsed.base_subjects.length
              ? parsed.base_subjects.slice(0, 8)
              : facts.base_subjects,
            faq: Array.isArray(parsed.faq) ? parsed.faq.slice(0, 4) : [],
            ai_provider: `gemini:${model}`,
          };
        }
      }
    } catch {
      // fallback
    }
  }

  if (provider === 'openai' && settings.openai_api_key) {
    try {
      const model = settings.openai_model || 'gpt-4o-mini';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${settings.openai_api_key}`,
        },
        signal: AbortSignal.timeout(18000),
        body: JSON.stringify({
          model,
          temperature: 0.45,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: 'Você é editor-chefe de jornalismo de concursos públicos no Brasil. Escreva apenas conteúdo 100% original em português, claro, informativo e compatível com Google AdSense.' },
            { role: 'user', content: buildAiEditorialPrompt(facts) },
          ],
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const parsed = JSON.parse(json.choices?.[0]?.message?.content || '{}');
        if (parsed.title && parsed.content_md && parsed.excerpt) {
          return {
            title: cleanSingleLine(parsed.title, 140),
            excerpt: cleanSingleLine(parsed.excerpt, 260),
            content_md: cleanText(parsed.content_md, 6000),
            base_subjects: Array.isArray(parsed.base_subjects) && parsed.base_subjects.length
              ? parsed.base_subjects.slice(0, 8)
              : facts.base_subjects,
            faq: Array.isArray(parsed.faq) ? parsed.faq.slice(0, 4) : [],
            ai_provider: `openai:${model}`,
          };
        }
      }
    } catch {
      // fallback
    }
  }

  return synthesizeLocalOriginalArticle(facts);
}

function buildAiEditorialPrompt(facts) {
  return `Gere um artigo jornalístico 100% ORIGINAL em português do Brasil sobre este concurso público (nunca copie frases de terceiros), com matérias base de estudo e FAQ para SEO/AdSense.

DADOS FACTUAIS:
- Órgão: ${facts.organ}
- Manchete de referência: ${facts.raw_title}
- Estado/UF: ${facts.state_code} (${facts.city})
- Esfera: ${facts.sphere}
- Situação: ${facts.status} (ciclo: ${facts.cycle_tag})
- Área: ${facts.area}
- Escolaridade: ${facts.education_level}
- Vagas: ${facts.vacancies_count || 'Conforme edital'}
- Remuneração: ${facts.salary_text}
- Banca: ${facts.board}

Retorne APENAS JSON válido:
{
  "title": "Título SEO original (máx 115 caracteres)",
  "excerpt": "Resumo original (máx 210 caracteres)",
  "base_subjects": ["Matéria 1", "Matéria 2", "Matéria 3", "Matéria 4", "Matéria 5"],
  "content_md": "Artigo em Markdown com subtítulos ## (Panorama, Requisitos e remuneração, Matérias base e preparação, Como acompanhar o edital oficial).",
  "faq": [{ "q": "Pergunta 1", "a": "Resposta 1" }, { "q": "Pergunta 2", "a": "Resposta 2" }]
}`;
}

function synthesizeLocalOriginalArticle(facts) {
  const statusPhrase =
    facts.status === 'aberto'
      ? 'está com seleção em andamento'
      : facts.status === 'banca_definida'
        ? 'avançou com a definição da banca organizadora'
        : 'entra no radar de concursos previstos e programados';

  const ufSuffix = facts.state_code === 'NAC' ? 'Nacional' : facts.state_code;
  const organTag = facts.organ.toUpperCase().endsWith(ufSuffix.toUpperCase())
    ? facts.organ
    : `${facts.organ} (${ufSuffix})`;
  const ufLabel = facts.state_code === 'NAC' ? 'em âmbito nacional' : `no estado de ${facts.state_code}`;
  const vacPart = facts.vacancies_count > 0 ? ` com ${facts.vacancies_count} vagas` : '';
  const salPart = facts.salary_max ? ` e salário de até R$ ${facts.salary_max.toLocaleString('pt-BR')}` : '';

  const boardTitlePhrase =
    facts.board !== 'A definir' ? `define banca ${facts.board}` : 'avança na contratação da banca';

  const titlePrefix = /^concursos?\b/i.test(organTag) ? organTag : `Concurso ${organTag}`;
  const title = cleanSingleLine(
    facts.status === 'aberto'
      ? `${titlePrefix}: edital aberto${vacPart}${salPart}`
      : facts.status === 'banca_definida'
        ? `${titlePrefix}: ${boardTitlePhrase}`
        : `${titlePrefix}: vagas previstas${vacPart}${salPart}`,
    130
  );

  const excerpt = cleanSingleLine(
    `Guia completo do concurso ${facts.organ} (${facts.state_code}): situação atual, escolaridade (${facts.education_level}), banca (${facts.board}), matérias base para estudar e link de acompanhamento.`,
    240
  );

  const boardTip =
    BOARD_TIPS[facts.board] ||
    'Enquanto o conteúdo programático detalhado é conferido no edital oficial, foque no núcleo comum da área (Língua Portuguesa, Raciocínio Lógico, Legislação e Conhecimentos Específicos).';

  const subjectsListMd = facts.base_subjects.map((m) => `- **${m}**`).join('\n');

  const content_md = [
    `## Panorama da seleção`,
    `O concurso **${facts.organ}** ${statusPhrase} ${ufLabel} (esfera ${facts.sphere}). A oportunidade abrange candidatos de **${facts.education_level}** e faz parte do radar atualizado 3x ao dia do **Edital Hoje**.`,
    '',
    `## Resumo de vagas, salários e banca`,
    `- **Órgão:** ${facts.organ}`,
    `- **Abrangência:** ${facts.city} (${facts.state_code})`,
    `- **Vagas:** ${facts.vacancies_count > 0 ? `${facts.vacancies_count} vagas informadas` : 'Conforme distribuição do edital oficial'}`,
    `- **Remuneração:** ${facts.salary_text}`,
    `- **Banca organizadora:** ${facts.board}`,
    '',
    `## Matérias base para começar a estudar`,
    `Com base no perfil de provas da área e da banca (${facts.board}), as disciplinas troncais recomendadas para estruturar seu ciclo de estudos são:`,
    subjectsListMd,
    '',
    `## Como acompanhar e realizar a inscrição com segurança`,
    `1. Acesse sempre o site oficial do órgão ou da banca organizadora (**${facts.board}**) antes de gerar qualquer boleto de inscrição.`,
    `2. Leia os anexos do edital para confirmar requisitos específicos, reserva de vagas e prazos de isenção.`,
    `3. Salve o comprovante de inscrição e acompanhe eventuais retificações no cronograma.`,
    '',
    `## Estratégia de prova`,
    boardTip,
    '',
    `> **Transparência editorial:** Guia informativo original gerado pelo monitoramento público do Edital Hoje (${facts.source_name}). Confirme sempre todas as datas e retificações no documento oficial do certame.`,
  ].join('\n');

  const faq = [
    {
      q: `Qual é a situação atual do concurso ${facts.organ}?`,
      a:
        facts.status === 'aberto'
          ? 'O edital está aberto/em andamento. Consulte o link oficial na ficha técnica para conferir o prazo final.'
          : facts.status === 'banca_definida'
            ? `A banca organizadora (${facts.board}) já foi definida, sinalizando publicação iminente do edital.`
            : 'O certame está previsto/programado e monitorado diariamente para publicação do edital.',
    },
    {
      q: `Quais são as matérias base para o concurso ${facts.organ}?`,
      a: `As principais disciplinas base incluem ${facts.base_subjects.slice(0, 4).join(', ')}, além dos conhecimentos específicos do cargo.`,
    },
    {
      q: `Qual a banca organizadora do concurso ${facts.organ}?`,
      a: facts.board !== 'A definir' ? `A banca indicada é ${facts.board}.` : 'A banca ainda será oficializada pelo órgão.',
    },
  ];

  return {
    title,
    excerpt,
    content_md,
    base_subjects: facts.base_subjects,
    faq,
    ai_provider: 'sintetizador-original-local',
  };
}

function buildUniqueSlug(db, title) {
  const base = slugify(title);
  let candidate = base;
  let n = 2;
  const check = db.prepare('SELECT 1 FROM articles WHERE slug = ?');
  while (check.get(candidate)) {
    candidate = `${base}-${n}`;
    n += 1;
  }
  return candidate;
}

export async function runAiScout(db, { triggerType = 'manual', maxNew = null } = {}) {
  const started = Date.now();
  const settings = getSettingsMap(db);
  const limitNew = Math.min(25, Math.max(1, Number(maxNew || settings.scout_max_per_run || 8)));
  const publishStatus = settings.scout_auto_publish === 'false' ? 'draft' : 'published';

  const sources = db.prepare('SELECT * FROM sources WHERE enabled = 1 ORDER BY id ASC').all();
  let feedsChecked = 0;
  let itemsScanned = 0;
  let articlesCreated = 0;
  let duplicatesSkipped = 0;
  let usedProvider = settings.ai_provider || 'sintetizador-original-local';

  const checkFp = db.prepare('SELECT id FROM articles WHERE source_fingerprint = ? OR source_url = ? LIMIT 1');
  const existingKeys = new Set();
  const existingAcronyms = new Set();
  for (const r of db.prepare('SELECT organ, state_code FROM articles').all()) {
    const key = buildOrganFingerprintKey(r.organ);
    if (key) {
      existingKeys.add(`${key}|${r.state_code}`);
      existingKeys.add(key);
    }
    const paren = String(r.organ || '').match(/\(([^)]+)\)/);
    if (paren) {
      const acr = normalizeSearch(paren[1]).replace(/\b202\d\b/g, '').replace(/[^a-z0-9]/g, '');
      if (acr.length >= 3) existingAcronyms.add(acr);
    }
  }
  const updateSourceStatus = db.prepare(
    "UPDATE sources SET last_checked_at = datetime('now'), last_status = ?, items_found = ? WHERE id = ?"
  );
  const insertArticle = db.prepare(`
    INSERT INTO articles (
      slug, title, organ, state_code, city, sphere, status, area, education_level,
      vacancies_count, salary_min, salary_max, salary_text, board,
      registration_deadline, exam_date, official_site_url, edital_url,
      image_url, base_subjects_json, cycle_tag,
      source_name, source_url, source_fingerprint, excerpt, content_md, faq_json,
      publish_status, ai_generated, ai_provider, published_at
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, 1, ?, datetime('now')
    )
  `);

  // Coleta balanceada: primeiro varre TODAS as fontes ativas (round-robin) antes de completar o teto
  const feedQueues = [];
  for (const src of sources) {
    feedsChecked += 1;
    try {
      if (!isSafeExternalUrl(src.url)) {
        updateSourceStatus.run('URL bloqueada (SSRF)', 0, src.id);
        continue;
      }
      const response = await fetch(src.url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EditalHojeScout/1.0; +https://concursosedital.com.br)' },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) {
        updateSourceStatus.run(`HTTP ${response.status}`, 0, src.id);
        continue;
      }
      const contentLen = Number(response.headers.get('content-length') || 0);
      if (contentLen > 2 * 1024 * 1024) {
        updateSourceStatus.run('Feed > 2MB bloqueado', 0, src.id);
        continue;
      }
      const xml = (await response.text()).slice(0, 2 * 1024 * 1024);
      const parsedItems = parseRssXml(xml);
      updateSourceStatus.run('OK', parsedItems.length, src.id);
      feedQueues.push({ src, items: parsedItems.slice(0, 14), cursor: 0 });
    } catch (err) {
      updateSourceStatus.run(`Erro: ${String(err.message || 'timeout').slice(0, 40)}`, 0, src.id);
    }
  }

  let advanced = true;
  while (articlesCreated < limitNew && advanced) {
    advanced = false;
    for (const q of feedQueues) {
      if (articlesCreated >= limitNew) break;
      while (q.cursor < q.items.length) {
        advanced = true;
        const item = q.items[q.cursor++];
        itemsScanned += 1;
        if (!isWithinRecentWindow(item.pubDate, MAX_AGE_DAYS)) continue;
        if (!isConcursoRelevant(item.title, item.description)) continue;

        const facts = extractFactsFromItem(item, q.src.name, q.src.category);
        const baseKey = buildOrganFingerprintKey(facts.organ);
        const strippedAcr = baseKey.replace(/\b202\d\b/g, '').replace(/[^a-z0-9]/g, '');
        const orgKey = `${baseKey}|${facts.state_code}`;
        const fingerprint = sha256(orgKey);

        if (
          existingKeys.has(orgKey) ||
          existingKeys.has(baseKey) ||
          (strippedAcr.length >= 3 && existingAcronyms.has(strippedAcr)) ||
          checkFp.get(fingerprint, item.link)
        ) {
          duplicatesSkipped += 1;
          continue;
        }
        existingKeys.add(orgKey);
        if (baseKey) existingKeys.add(baseKey);
        if (strippedAcr.length >= 3) existingAcronyms.add(strippedAcr);

        const composed = await composeOriginalArticle(facts, settings);
        usedProvider = composed.ai_provider;
        const slug = buildUniqueSlug(db, composed.title);

        insertArticle.run(
          slug,
          composed.title,
          facts.organ,
          facts.state_code,
          facts.city,
          facts.sphere,
          facts.status,
          facts.area,
          facts.education_level,
          facts.vacancies_count,
          facts.salary_min,
          facts.salary_max,
          facts.salary_text,
          facts.board,
          facts.registration_deadline,
          facts.exam_date,
          facts.official_site_url,
          facts.edital_url,
          facts.image_url,
          JSON.stringify(composed.base_subjects || facts.base_subjects),
          facts.cycle_tag,
          facts.source_name,
          facts.source_url,
          fingerprint,
          composed.excerpt,
          composed.content_md,
          JSON.stringify(composed.faq || []),
          publishStatus,
          composed.ai_provider
        );
        articlesCreated += 1;
        break;
      }
    }
  }

  const durationMs = Date.now() - started;
  const summary = `${articlesCreated} novos artigos (últimos 60 dias · ${publishStatus === 'published' ? 'publicados' : 'rascunho'}), ${duplicatesSkipped} duplicados ignorados em ${feedsChecked} fontes.`;

  db.prepare(`
    INSERT INTO scout_runs (
      trigger_type, feeds_checked, items_scanned, articles_created,
      duplicates_skipped, ai_provider, status, summary, duration_ms
    ) VALUES (?, ?, ?, ?, ?, ?, 'ok', ?, ?)
  `).run(
    triggerType,
    feedsChecked,
    itemsScanned,
    articlesCreated,
    duplicatesSkipped,
    usedProvider,
    summary,
    durationMs
  );

  return {
    feedsChecked,
    itemsScanned,
    articlesCreated,
    duplicatesSkipped,
    aiProvider: usedProvider,
    publishStatus,
    durationMs,
    summary,
  };
}
