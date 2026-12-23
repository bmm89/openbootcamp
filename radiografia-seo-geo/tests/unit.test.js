import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRobots, isAllowed, matches } from '../src/robots.js';
import { analyze, coverage, readJsonLd, countQuotes, countFigures, toMarkdown } from '../src/analyze.js';

test('robots: grupo propio frente a comodín, y agentes agrupados', () => {
  const g = parseRobots('User-agent: *\nDisallow: /\n\nUser-agent: GPTBot\nUser-agent: OAI-SearchBot\nAllow: /');
  assert.equal(isAllowed(g, 'gptbot', '/a'), true);
  assert.equal(isAllowed(g, 'OAI-SearchBot', '/a'), true);
  assert.equal(isAllowed(g, 'ClaudeBot', '/a'), false);
});
test('robots: gana la regla más larga y, si empatan, allow', () => {
  const g = parseRobots('User-agent: *\nDisallow: /blog\nAllow: /blog/publico\nDisallow: /x\nAllow: /x');
  assert.equal(isAllowed(g, 'a', '/blog/publico/1'), true);
  assert.equal(isAllowed(g, 'a', '/blog/otro'), false);
  assert.equal(isAllowed(g, 'a', '/x'), true);
});
test('robots: vacío, disallow vacío, comentarios y Sitemap', () => {
  assert.equal(isAllowed(parseRobots(''), 'a', '/'), true);
  assert.equal(isAllowed(parseRobots('User-agent: *\nDisallow:'), 'a', '/'), true);
  assert.equal(isAllowed(parseRobots('User-agent: * # todos\nSitemap: https://a.b/s.xml\nDisallow: /p # no'), 'a', '/p'), false);
});
test('robots: comodines y ancla final', () => {
  assert.equal(matches('/*.pdf$', '/a/b.pdf'), true);
  assert.equal(matches('/*.pdf$', '/a/b.pdf?x=1'), false);
  assert.equal(matches('/a*b*c', '/a1b2c3'), true);
  assert.equal(matches('/a$', '/ab'), false);
  assert.equal(matches('/ab*b$', '/ab'), false);
  assert.equal(matches('/españa', '/espa%C3%B1a'), true);
  assert.equal(matches('/' + '*a'.repeat(5000) + 'z', '/' + 'a'.repeat(20000)), false);
});
test('cobertura del HTML inicial', () => {
  assert.equal(coverage('uno dos tres cuatro', 'uno dos tres cuatro cinco'), 1);
  assert.equal(coverage('uno dos tres cuatro', 'Cargando'), 0);
  assert.equal(coverage('hola', 'hola'), null);
});
test('JSON-LD: @graph, tipos múltiples y errores', () => {
  const r = readJsonLd(['{"@graph":[{"@type":["Article","NewsArticle"],"author":{"@type":"Person"},"datePublished":"2026"}]}', '{mal,}', 'null']);
  assert.deepEqual(r.types, ['Article', 'NewsArticle', 'Person']);
  assert.equal(r.errors, 1);
  assert.ok(r.author && r.date);
});
test('citas y cifras', () => {
  assert.equal(countQuotes('El «GEO» dijo «esto es una cita larga de verdad» y “cita también larga por aquí”'), 2);
  assert.equal(countFigures('Sube un 12,5 % y cuesta 300 € o $40 en 2026'), 3);
});

const base = (o = {}) => ({
  url: 'https://a.es/p', contentType: 'text/html', titles: ['Hola'], description: 'd', robotsMeta: '', viewport: 'x', lang: 'es',
  canonicals: ['https://a.es/p/'], og: { title: 'a', description: 'b', image: 'c', siteName: '' }, headings: [{ level: 1, text: 'H' }],
  images: { total: 0, noAlt: [] }, jsonLd: [], microdataTypes: [], authorMark: false, dateMark: false, mainText: 'uno dos tres cuatro',
  quoteElements: 0, externalLinks: 0, rawText: 'uno dos tres cuatro', page: { status: 200, xRobots: '' },
  robots: { status: 404, text: '' }, llms: { found: false }, ...o,
});
const find = (r, re) => [...r.seo, ...r.geo].find((c) => re.test(c.title));

test('página correcta: nada por corregir ni revisar', () => {
  const r = analyze(base());
  assert.deepEqual([...r.seo, ...r.geo].filter((c) => ['fail', 'warn', 'unknown'].includes(c.level)), []);
});
test('noindex en HTML o cabecera, y de otro robot', () => {
  assert.equal(find(analyze(base({ robotsMeta: 'noindex, follow' })), /noindex/).level, 'fail');
  assert.equal(find(analyze(base({ page: { status: 200, xRobots: 'noindex' } })), /noindex/).level, 'fail');
  assert.equal(find(analyze(base({ page: { status: 200, xRobots: 'otherbot: noindex, nofollow' } })), /noindex/), undefined);
  assert.equal(find(analyze(base({ page: { status: 200, xRobots: 'max-snippet: 0' } })), /fragmentos/).level, 'fail');
});
test('lo que no se pudo leer no se da por bueno', () => {
  const r = analyze(base({ page: null, robots: null, rawText: null }));
  assert.equal([...r.seo, ...r.geo].filter((c) => c.level === 'unknown').length, 3);
  assert.ok(r.bots.every((b) => b.allowed === null));
  assert.equal(analyze(base({ robots: { status: 503, text: '' } })).bots[0].allowed, null);
});
test('bloquear solo el entrenamiento no es un fallo', () => {
  const r = analyze(base({ robots: { status: 200, text: 'User-agent: GPTBot\nDisallow: /' } }));
  assert.equal(find(r, /entrenar/).level, 'info');
  assert.equal(find(r, /bloquea/), undefined);
});
test('el informe incluye las dos secciones', () => {
  assert.match(toMarkdown(analyze(base())), /## SEO[\s\S]+## GEO[\s\S]+GPTBot/);
});
