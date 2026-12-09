export const BR_STATES = [
  { code: 'NAC', name: 'Nacional / Federal', region: 'Nacional' },
  { code: 'AC', name: 'Acre', region: 'Norte' },
  { code: 'AL', name: 'Alagoas', region: 'Nordeste' },
  { code: 'AP', name: 'Amapá', region: 'Norte' },
  { code: 'AM', name: 'Amazonas', region: 'Norte' },
  { code: 'BA', name: 'Bahia', region: 'Nordeste' },
  { code: 'CE', name: 'Ceará', region: 'Nordeste' },
  { code: 'DF', name: 'Distrito Federal', region: 'Centro-Oeste' },
  { code: 'ES', name: 'Espírito Santo', region: 'Sudeste' },
  { code: 'GO', name: 'Goiás', region: 'Centro-Oeste' },
  { code: 'MA', name: 'Maranhão', region: 'Nordeste' },
  { code: 'MT', name: 'Mato Grosso', region: 'Centro-Oeste' },
  { code: 'MS', name: 'Mato Grosso do Sul', region: 'Centro-Oeste' },
  { code: 'MG', name: 'Minas Gerais', region: 'Sudeste' },
  { code: 'PA', name: 'Pará', region: 'Norte' },
  { code: 'PB', name: 'Paraíba', region: 'Nordeste' },
  { code: 'PR', name: 'Paraná', region: 'Sul' },
  { code: 'PE', name: 'Pernambuco', region: 'Nordeste' },
  { code: 'PI', name: 'Piauí', region: 'Nordeste' },
  { code: 'RJ', name: 'Rio de Janeiro', region: 'Sudeste' },
  { code: 'RN', name: 'Rio Grande do Norte', region: 'Nordeste' },
  { code: 'RS', name: 'Rio Grande do Sul', region: 'Sul' },
  { code: 'RO', name: 'Rondônia', region: 'Norte' },
  { code: 'RR', name: 'Roraima', region: 'Norte' },
  { code: 'SC', name: 'Santa Catarina', region: 'Sul' },
  { code: 'SP', name: 'São Paulo', region: 'Sudeste' },
  { code: 'SE', name: 'Sergipe', region: 'Nordeste' },
  { code: 'TO', name: 'Tocantins', region: 'Norte' },
];

export const STATE_BY_CODE = new Map(BR_STATES.map((s) => [s.code, s]));

export const CONTEST_STATUSES = [
  { id: 'aberto', label: 'Inscrições Abertas' },
  { id: 'previsto', label: 'Previsto / Programado' },
  { id: 'banca_definida', label: 'Banca Definida' },
  { id: 'encerrado', label: 'Inscrições Encerradas' },
];

export const CYCLES = [
  { id: 'aberto_recente', label: 'Abertos (Últimos 2 meses)' },
  { id: 'dezembro_2026', label: 'Previstos Dezembro/2026' },
  { id: 'previsto_2027', label: 'Previstos 2027' },
];

export const AREAS = [
  { slug: 'administrativa', label: 'Administrativa', image: '/assets/images/area-administrativa.jpg' },
  { slug: 'educacao', label: 'Educação e Magistério', image: '/assets/images/area-educacao.jpg' },
  { slug: 'saude', label: 'Saúde e Enfermagem', image: '/assets/images/area-saude.jpg' },
  { slug: 'policial', label: 'Segurança e Policial', image: '/assets/images/area-policial.jpg' },
  { slug: 'tribunais', label: 'Tribunais e Jurídica', image: '/assets/images/area-tribunais.jpg' },
  { slug: 'fiscal', label: 'Fiscal e Controle', image: '/assets/images/area-fiscal.jpg' },
  { slug: 'ti', label: 'Tecnologia da Informação', image: '/assets/images/area-ti.jpg' },
  { slug: 'bancaria', label: 'Bancária e Financeira', image: '/assets/images/area-bancaria.jpg' },
  { slug: 'engenharia', label: 'Engenharia e Arquitetura', image: '/assets/images/area-engenharia.jpg' },
  { slug: 'prefeituras', label: 'Prefeituras e Câmaras', image: '/assets/images/area-prefeituras.jpg' },
];

export const AREA_BY_SLUG = new Map(AREAS.map((a) => [a.slug, a]));

export const AREA_IMAGES = Object.fromEntries(AREAS.map((a) => [a.slug, a.image]));

export const DEFAULT_BASE_SUBJECTS_BY_AREA = {
  administrativa: [
    'Língua Portuguesa',
    'Raciocínio Lógico e Matemática',
    'Noções de Informática',
    'Direito Constitucional',
    'Direito Administrativo',
    'Administração Pública e Arquivologia',
  ],
  educacao: [
    'Língua Portuguesa',
    'Legislação Educacional (LDB e BNCC)',
    'Didática e Fundamentos da Educação',
    'Estatuto da Criança e do Adolescente (ECA)',
    'Conhecimentos Pedagógicos e Específicos',
  ],
  saude: [
    'Língua Portuguesa',
    'Legislação do SUS (Lei 8.080/90 e 8.142/90)',
    'Saúde Pública e Epidemiologia',
    'Biossegurança e Ética Profissional',
    'Conhecimentos Específicos da Área da Saúde',
  ],
  policial: [
    'Língua Portuguesa',
    'Direito Constitucional',
    'Direito Administrativo',
    'Direito Penal e Processo Penal',
    'Legislação Penal Especial e Direitos Humanos',
    'Raciocínio Lógico e Informática',
  ],
  tribunais: [
    'Língua Portuguesa',
    'Direito Constitucional',
    'Direito Administrativo',
    'Direito Civil e Processo Civil',
    'Direito Penal e Processo Penal',
    'Regimento Interno e Informática',
  ],
  fiscal: [
    'Língua Portuguesa',
    'Direito Tributário e Legislação Tributária',
    'Contabilidade Geral e Avançada',
    'Auditoria Fiscal',
    'Direito Constitucional e Administrativo',
    'Economia, Estatística e TI / Dados',
  ],
  ti: [
    'Língua Portuguesa',
    'Engenharia de Software e Arquitetura',
    'Banco de Dados (SQL e Modelagem)',
    'Desenvolvimento Web e Estruturas de Dados',
    'Redes, Cloud e Segurança da Informação',
    'Governança de TI (COBIT / ITIL) e LGPD',
  ],
  bancaria: [
    'Língua Portuguesa',
    'Matemática Financeira e Probabilidade',
    'Conhecimentos Bancários e Mercado Financeiro',
    'Atualidades do Sistema Financeiro (Pix / Open Finance)',
    'Vendas, Negociação e Ética',
    'Informática e Tecnologia Bancária',
  ],
  engenharia: [
    'Língua Portuguesa',
    'Obras Civis, Estruturas e Fundações',
    'Orçamento, Planejamento e Medições (SINAPI)',
    'Nova Lei de Licitações (Lei 14.133/21)',
    'Normas Técnicas ABNT e NR-18',
    'Direito Administrativo Aplicado a Obras',
  ],
  prefeituras: [
    'Língua Portuguesa',
    'Matemática e Raciocínio Lógico',
    'Noções de Informática',
    'Lei Orgânica Municipal e Regime Jurídico',
    'Conhecimentos Gerais e Atualidades',
    'Conhecimentos Específicos do Cargo',
  ],
};

export const EDUCATION_LEVELS = [
  'Nível Fundamental',
  'Nível Médio / Técnico',
  'Nível Superior',
  'Todos os Níveis',
];

export const SPHERES = ['Federal', 'Estadual', 'Municipal'];

export const KNOWN_BOARDS = [
  'Cebraspe',
  'FGV',
  'FCC',
  'Vunesp',
  'Cesgranrio',
  'IBFC',
  'Instituto AOCP',
  'Idecan',
  'Fundatec',
  'Quadrix',
  'Iades',
  'Instituto Mais',
  'IBGP',
  'INDEC',
  'Fumarc',
  'Fepese',
  'Instituto Consulpam',
  'A definir',
];

export const DEFAULT_RSS_SOURCES = [
  {
    name: 'Concursos no Brasil',
    url: 'https://www.concursosnobrasil.com.br/feed/',
    category: 'abertos',
    enabled: 1,
  },
  {
    name: 'Estratégia Concursos',
    url: 'https://concursos.estrategia.com/portal/feed/',
    category: 'abertos',
    enabled: 1,
  },
  {
    name: 'Gran Cursos Blog',
    url: 'https://blog.grancursosonline.com.br/feed/',
    category: 'abertos',
    enabled: 1,
  },
  {
    name: 'Nova Concursos',
    url: 'https://www.novaconcursos.com.br/portal/feed/',
    category: 'abertos',
    enabled: 1,
  },
  {
    name: 'Google News — Editais Abertos Brasil',
    url: 'https://news.google.com/rss/search?q=concurso+publico+edital+aberto+vagas&hl=pt-BR&gl=BR&ceid=BR:pt-419',
    category: 'abertos',
    enabled: 1,
  },
  {
    name: 'Google News — Concursos Previstos Dezembro e 2027',
    url: 'https://news.google.com/rss/search?q=concurso+publico+previsto+2027+autorizado+banca&hl=pt-BR&gl=BR&ceid=BR:pt-419',
    category: 'previstos',
    enabled: 1,
  },
];
