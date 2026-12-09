import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { isSafeExternalUrl, RateLimiter } from '../src/security/crypto.js';
import { createPortalServer } from '../src/server.js';
import {
  extractFactsFromItem,
  isConcursoRelevant,
  isWithinRecentWindow,
  parseRssXml,
} from '../src/services/ai-scout.js';

test('Edital Hoje — SSR SEO, Ciclos (Abertos/Dez/2027), Imagens, Matérias Base, Segurança e Parser IA', async (t) => {
  const app = await createPortalServer({ dbPath: ':memory:', seed: true, startScheduler: false });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const { port } = app.server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  t.after(async () => {
    await app.close();
  });

  await t.test('Páginas SSR entregam HTML completo com Mapa 27 UFs, abas de ciclos, imagens, JSON-LD e CSP nonce', async () => {
    const r1 = await fetch(`${baseUrl}/`);
    const html1 = await r1.text();
    const r2 = await fetch(`${baseUrl}/`);
    assert.equal(r1.status, 200);
    assert.notEqual(r1.headers.get('content-security-policy'), r2.headers.get('content-security-policy'));
    assert.equal(r1.headers.get('x-frame-options'), 'DENY');
    assert.ok(html1.includes('home-brazil-map'));
    assert.ok(html1.includes('data-uf="SP"'));
    assert.ok(html1.includes('application/ld+json'));
    assert.ok(html1.includes('og:image'));
    assert.ok(html1.includes('/assets/images/area-'));
    assert.ok(html1.includes('Matérias base:'));
    assert.ok(html1.includes('?cycle=dezembro_2026'));
    assert.ok(html1.includes('?cycle=previsto_2027'));

    // Filtro por ciclo Dezembro/2026 traz Receita Federal (FGV) e não traz INSS 2027
    const decHtml = await (await fetch(`${baseUrl}/?cycle=dezembro_2026`)).text();
    assert.ok(decHtml.includes('Receita Federal'));
    assert.ok(!decHtml.includes('concurso-inss-2027-tecnico-analista-previsto'));

    // Filtro por ciclo Previstos 2027 traz CNU 3 e INSS 2027
    const y2027Html = await (await fetch(`${baseUrl}/?cycle=previsto_2027`)).text();
    assert.ok(y2027Html.includes('PLOA 2027'));
    assert.ok(y2027Html.includes('INSS'));
    assert.ok(!y2027Html.includes('concurso-cau-sc-edital-aberto-santa-catarina'));

    // Página de artigo com imagem hero, NewsArticle.image, links oficiais duplos e Matérias Base
    const artRes = await fetch(`${baseUrl}/concurso/concurso-receita-federal-fgv-146-vagas-dezembro-2026`);
    const artHtml = await artRes.text();
    assert.equal(artRes.status, 200);
    assert.ok(artHtml.includes('NewsArticle'));
    assert.ok(artHtml.includes('FAQPage'));
    assert.ok(artHtml.includes('Ficha Técnica e Links Oficiais'));
    assert.ok(artHtml.includes('Site Oficial do Órgão'));
    assert.ok(artHtml.includes('Link da Banca / Edital Oficial'));
    assert.ok(artHtml.includes('Matérias Base para Estudar'));
    assert.ok(artHtml.includes('/assets/images/area-fiscal.jpg'));

    // Páginas de estado, área, health e políticas obrigatórias AdSense
    for (const p of ['/estado/sp', '/area/fiscal', '/sobre', '/politica-de-privacidade', '/termos-de-uso', '/contato']) {
      const pr = await fetch(`${baseUrl}${p}`);
      assert.equal(pr.status, 200, `Rota ${p} deve responder 200`);
    }

    const health = await (await fetch(`${baseUrl}/api/health`)).json();
    assert.equal(health.status, 'ok');
    assert.ok(health.publishedArticles >= 35, `Esperado >= 35 concursos publicados no seed, obtido ${health.publishedArticles}`);
  });

  await t.test('Endpoints técnicos de SEO (/sitemap.xml, /robots.txt, /rss.xml, /ads.txt)', async () => {
    const sm = await fetch(`${baseUrl}/sitemap.xml`);
    assert.equal(sm.status, 200);
    const smXml = await sm.text();
    assert.ok(smXml.includes('<urlset'));
    assert.ok(smXml.includes('/estado/sp'));
    assert.ok(smXml.includes('/concurso/concurso-receita-federal-fgv-146-vagas-dezembro-2026'));

    const rb = await fetch(`${baseUrl}/robots.txt`);
    const rbTxt = await rb.text();
    assert.ok(rbTxt.includes('Disallow: /admin'));
    assert.ok(rbTxt.includes('Sitemap:'));

    const rss = await fetch(`${baseUrl}/rss.xml`);
    const rssXml = await rss.text();
    assert.ok(rssXml.includes('<rss version="2.0">'));
  });

  await t.test('Alertas por e-mail e formulário de contato funcionam com validação', async () => {
    const al = await fetch(`${baseUrl}/api/alerts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'concurseiro@teste.com', state_code: 'SP', area: 'tribunais' }),
    });
    assert.equal(al.status, 201);

    const ct = await fetch(`${baseUrl}/api/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Ana Paula',
        email: 'ana@teste.com',
        subject: 'Sugestão de edital',
        message: 'Gostaria de acompanhar concursos municipais no interior de MG.',
      }),
    });
    assert.equal(ct.status, 201);
  });

  await t.test('Admin CMS exige login + CSRF, persiste ciclo/imagem/matérias base, escapa XSS e atualiza /ads.txt', async () => {
    const unauth = await fetch(`${baseUrl}/api/admin/articles`);
    assert.equal(unauth.status, 401);

    const login = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@concursosedital.com.br', password: 'Edital@2026!' }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const loginData = await login.json();
    const csrf = loginData.csrfToken;
    assert.ok(csrf.length > 20);
    assert.ok(Array.isArray(loginData.catalog.cycles));

    const noCsrf = await fetch(`${baseUrl}/api/admin/articles`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Teste sem CSRF', organ: 'Teste', content_md: 'Conteúdo longo suficiente.' }),
    });
    assert.equal(noCsrf.status, 403);

    const createArt = await fetch(`${baseUrl}/api/admin/articles`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Concurso Prefeitura de Campinas 2027 abre 150 vagas',
        organ: 'Prefeitura de Campinas',
        state_code: 'SP',
        city: 'Campinas',
        sphere: 'Municipal',
        status: 'aberto',
        cycle_tag: 'previsto_2027',
        area: 'administrativa',
        education_level: 'Nível Médio / Técnico',
        vacancies_count: 150,
        salary_text: 'R$ 4.100',
        board: 'Vunesp',
        official_site_url: 'https://www.campinas.sp.gov.br/',
        edital_url: 'https://www.vunesp.com.br/',
        image_url: '/assets/images/area-prefeituras.jpg',
        base_subjects: 'Língua Portuguesa, Lei Orgânica de Campinas, Informática',
        excerpt: 'Novo edital aberto em Campinas para nível médio.',
        content_md: '## Resumo\nTexto seguro <script>alert(1)</script> com **destaque**.',
        publish_status: 'published',
      }),
    });
    assert.equal(createArt.status, 201);
    const created = (await createArt.json()).article;
    assert.equal(created.cycle_tag, 'previsto_2027');
    assert.equal(created.official_site_url, 'https://www.campinas.sp.gov.br/');
    assert.equal(created.image_url, '/assets/images/area-prefeituras.jpg');

    const ssrArt = await (await fetch(`${baseUrl}/concurso/${created.slug}`)).text();
    assert.ok(!ssrArt.includes('<script>alert(1)</script>'), 'XSS deve ser escapado no SSR');
    assert.ok(ssrArt.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(ssrArt.includes('Lei Orgânica de Campinas'));
    assert.ok(ssrArt.includes('https://www.campinas.sp.gov.br/'));

    const saveAds = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PATCH',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        adsense_enabled: 'true',
        adsense_publisher_id: 'ca-pub-1234567890123456',
      }),
    });
    assert.equal(saveAds.status, 200);

    const adsTxt = await (await fetch(`${baseUrl}/ads.txt`)).text();
    assert.ok(adsTxt.includes('google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0'));
  });

  await t.test('Parser RSS filtra janela de 60 dias, evita falso positivo "para"->PA e extrai matérias/imagem', () => {
    // Rejeita notícia antiga de 2018 (ex. feed legado do G1)
    assert.equal(isWithinRecentWindow('Mon, 16 Jul 2018 12:00:00 GMT', 60), false);
    assert.equal(isWithinRecentWindow(new Date().toUTCString(), 60), true);

    const sampleXml = `<rss><channel><item>
      <title><![CDATA[Concurso Prefeitura de Goiânia (GO) abre 320 vagas para nível médio com salário de até R$ 9.500 pela banca FGV]]></title>
      <link>https://exemplo.gov.br/edital-goiania</link>
      <description><![CDATA[Inscrições abertas para nível médio e superior em Goiânia, Goiás.]]></description>
      <pubDate>${new Date().toUTCString()}</pubDate>
    </item></channel></rss>`;
    const items = parseRssXml(sampleXml);
    assert.equal(items.length, 1);
    assert.equal(isConcursoRelevant(items[0].title, items[0].description), true);

    const facts = extractFactsFromItem(items[0], 'Teste RSS', 'abertos');
    assert.equal(facts.state_code, 'GO');
    assert.equal(facts.status, 'aberto');
    assert.equal(facts.vacancies_count, 320);
    assert.equal(facts.salary_max, 9500);
    assert.equal(facts.board, 'FGV');
    assert.ok(facts.image_url.startsWith('/assets/images/area-'));
    assert.ok(Array.isArray(facts.base_subjects) && facts.base_subjects.length >= 4);

    // Garante que a preposição "para" em um concurso federal NÃO seja classificada como PA (Pará)
    const fedFacts = extractFactsFromItem(
      {
        title: 'Concurso Receita Federal abre vagas para Auditor em 2027',
        description: 'Oportunidades para nível superior em todo o país.',
        link: 'https://www.gov.br/receitafederal/pt-br',
        pubDate: new Date().toUTCString(),
      },
      'Teste RSS',
      'previstos'
    );
    assert.equal(fedFacts.state_code, 'NAC');
    assert.equal(fedFacts.cycle_tag, 'previsto_2027');

    // Regressão 1: "sobre a banca" não pode disparar falso positivo "define banca A definir"
    const bancaFalseFacts = extractFactsFromItem(
      {
        title: 'Processo Seletivo Flórida Paulista, SP: prefeitura abre cadastro',
        description: 'Saiba mais detalhes sobre a banca e o cronograma da prefeitura.',
        link: 'https://concursosnobrasil.com/concursos/sp/exemplo',
        pubDate: new Date().toUTCString(),
      },
      'Concursos no Brasil',
      'abertos'
    );
    assert.equal(bancaFalseFacts.status, 'aberto');
    assert.equal(bancaFalseFacts.cycle_tag, 'aberto_recente');
    assert.equal(bancaFalseFacts.organ, 'Flórida Paulista');
    assert.equal(bancaFalseFacts.official_site_url, '');

    // Regressão 2: remove sufixos ", MG" / ", em São Paulo" para não duplicar UF
    const cleanOrgFacts = extractFactsFromItem(
      {
        title: 'Concurso Prefeitura de Cláudio, MG: Edital de Processo Seletivo',
        description: 'Seleção municipal em Minas Gerais.',
        link: 'https://www.claudio.mg.gov.br/edital',
        pubDate: new Date().toUTCString(),
      },
      'Teste Oficial',
      'abertos'
    );
    assert.equal(cleanOrgFacts.organ, 'Prefeitura de Cláudio');
    assert.equal(cleanOrgFacts.state_code, 'MG');
    assert.equal(cleanOrgFacts.official_site_url, 'https://www.claudio.mg.gov.br/edital');

    // Regressão 3: ignora boletins genéricos de "Concursos abertos reúnem..." ou "Concursos 2026: veja a lista"
    assert.equal(
      isConcursoRelevant('Concursos abertos reúnem mais de 18 mil vagas no Brasil', 'Veja a lista completa'),
      false
    );
    assert.equal(
      isConcursoRelevant('Concursos 2026: editais com salários até R$ 30 mil', 'Seleções em vários estados'),
      false
    );
    assert.equal(
      isConcursoRelevant(
        'Sujeito passivo no regime especial para SEFAZ/AL',
        'Estude este assunto para o concurso SEFAZ AL.'
      ),
      false
    );
    assert.equal(
      isConcursoRelevant('Concursos Ambientais: veja panorama', 'Lista geral de seleções ambientais.'),
      false
    );
  });

  await t.test('Navegação same-site (www -> raiz) e og:image funcionam sem bloquear APIs cross-site', async () => {
    const rawReq = (method, reqPath, headers = {}, body = null) =>
      new Promise((resolve, reject) => {
        const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method, headers }, (res) => {
          res.resume();
          res.on('end', () => resolve({ status: res.statusCode, headers: res.headers }));
        });
        req.on('error', reject);
        if (body) req.write(body);
        req.end();
      });

    const sameSiteNav = await rawReq('GET', '/', {
      'Sec-Fetch-Site': 'same-site',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Dest': 'document',
    });
    assert.equal(sameSiteNav.status, 200);

    const crossImg = await rawReq('GET', '/assets/images/area-fiscal.jpg', {
      'Sec-Fetch-Site': 'cross-site',
      'Sec-Fetch-Mode': 'no-cors',
      'Sec-Fetch-Dest': 'image',
    });
    assert.equal(crossImg.status, 200);
    assert.equal(crossImg.headers['cross-origin-resource-policy'], 'cross-origin');

    const crossApiPost = await rawReq(
      'POST',
      '/api/alerts',
      {
        'Content-Type': 'application/json',
        'Sec-Fetch-Site': 'cross-site',
        'Sec-Fetch-Mode': 'cors',
        'Sec-Fetch-Dest': 'empty',
      },
      JSON.stringify({ email: 'a@b.com' })
    );
    assert.equal(crossApiPost.status, 403);
  });

  await t.test('Blindagem anti-SSRF, bloqueio de scanners e limite de memória no RateLimiter', async () => {
    // Anti-SSRF: bloqueia loopback, redes privadas e metadados de nuvem
    assert.equal(isSafeExternalUrl('https://www.concursosnobrasil.com.br/feed/'), true);
    assert.equal(isSafeExternalUrl('http://127.0.0.1:3001/admin'), false);
    assert.equal(isSafeExternalUrl('http://169.254.169.254/latest/meta-data/'), false);
    assert.equal(isSafeExternalUrl('http://192.168.0.10/feed'), false);
    assert.equal(isSafeExternalUrl('http://localhost:8080'), false);
    assert.equal(isSafeExternalUrl('https://user:pass@exemplo.com/feed'), false);

    // Sondas automáticas (.env, .git, wp-login.php) caem direto em 404
    for (const probe of ['/.env', '/wp-login.php', '/.git/config', '/shell.php']) {
      const pr = await fetch(`${baseUrl}${probe}`);
      assert.equal(pr.status, 404, `Sonda ${probe} deve retornar 404`);
    }

    // RateLimiter com teto de buckets anti-OOM
    const lim = new RateLimiter({ maxBuckets: 3 });
    for (let i = 0; i < 10; i++) {
      lim.check(`ip-${i}`, { limit: 5, windowMs: 60_000 });
    }
    assert.ok(lim.buckets.size <= 3, 'RateLimiter deve respeitar teto máximo de memória');
    clearInterval(lim.timer);

    // Endpoint /api/admin/sources bloqueia URL interna (SSRF)
    const login = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@concursosedital.com.br', password: 'Edital@2026!' }),
    });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const { csrfToken } = await login.json();

    const ssrfRes = await fetch(`${baseUrl}/api/admin/sources`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrfToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Teste SSRF', url: 'http://169.254.169.254/latest/meta-data/', category: 'abertos' }),
    });
    assert.equal(ssrfRes.status, 400);
  });
});
