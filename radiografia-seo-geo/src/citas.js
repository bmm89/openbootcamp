// Qué webs cita una respuesta de IA, leído de la propia conversación.

export const ENGINES = [
  { id: 'chatgpt', name: 'ChatGPT', open: 'https://chatgpt.com/', hosts: ['chatgpt.com'], own: ['chatgpt.com', 'openai.com', 'oaiusercontent.com'] },
  { id: 'perplexity', name: 'Perplexity', open: 'https://www.perplexity.ai/', hosts: ['perplexity.ai'], own: ['perplexity.ai', 'pplx.ai'] },
  { id: 'claude', name: 'Claude', open: 'https://claude.ai/new', hosts: ['claude.ai'], own: ['claude.ai'] },
  { id: 'gemini', name: 'Gemini', open: 'https://gemini.google.com/app', hosts: ['gemini.google.com'], own: ['google.com', 'gstatic.com', 'googleusercontent.com'] },
  { id: 'copilot', name: 'Copilot', open: 'https://copilot.microsoft.com/', hosts: ['copilot.microsoft.com'], own: ['microsoft.com', 'bing.com'] },
];

export function hostOf(value) {
  const v = (value || '').trim();
  if (!v) return '';
  try {
    const h = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`).hostname.replace(/^www\./, '');
    return h.includes('.') ? h : '';
  } catch { return ''; }
}
// blog.a.es cuenta como a.es, pero nota.es no cuenta como a.es.
export const within = (host, domain) => host === domain || host.endsWith(`.${domain}`);
export const related = (a, b) => within(a, b) || within(b, a);

export const engineOf = (url) => ENGINES.find((e) => e.hosts.some((h) => within(hostOf(url), h)));

// Se ejecuta dentro de la conversación: no puede usar nada definido fuera.
export function collectInPage() {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const asked = [...document.querySelectorAll('[data-message-author-role="user"], [data-testid="user-message"], user-query')];
  const inQuestion = (n) => asked.some((q) => q.contains(n));
  const links = [...document.querySelectorAll('a[href]')].filter((a) => !inQuestion(a)).map((a) => a.href);
  const body = (document.querySelector('main') || document.body).cloneNode(true);
  body.querySelectorAll('script,style,noscript,[data-message-author-role="user"],[data-testid="user-message"],user-query').forEach((n) => n.remove());
  return {
    links: links.slice(0, 3000),
    question: clean(asked[0]?.textContent || document.querySelector('main h1, h1')?.textContent).slice(0, 300),
    turns: asked.length,
    text: clean(body.textContent).slice(0, 300_000),
  };
}

// Webs citadas, en orden de aparición y con sus páginas.
export function citedSites(links, engine) {
  const sites = new Map();
  for (const href of links) {
    let u;
    try { u = new URL(href); } catch { continue; }
    if (!/^https?:$/.test(u.protocol)) continue;
    // Google envuelve los enlaces: /url?q=destino
    if (/(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.pathname === '/url') {
      try { u = new URL(u.searchParams.get('q') || u.searchParams.get('url')); } catch { continue; }
    }
    const host = hostOf(u.href);
    if (!host || engine.own.some((d) => within(host, d))) continue;
    for (const k of [...u.searchParams.keys()]) if (k.startsWith('utm_')) u.searchParams.delete(k);
    u.hash = '';
    if (!sites.has(host)) sites.set(host, new Set());
    sites.get(host).add(u.href);
  }
  return [...sites].map(([host, pages]) => ({ host, pages: [...pages].slice(0, 20) }));
}

const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function mentions(text, brand) {
  const b = fold(brand || '').trim();
  if (b.length < 2) return null;
  const esc = b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^\\p{L}\\p{N}])${esc}(?=$|[^\\p{L}\\p{N}])`, 'u').test(fold(text));
}

export function citationStats(records, domain) {
  const own = records.filter((r) => related(r.mine, domain));
  const cited = own.filter((r) => r.cited).length;
  const group = (key) => [...Map.groupBy(own, key)].map(([name, list]) => ({ name, total: list.length, cited: list.filter((r) => r.cited).length }));
  const rivals = new Map();
  for (const r of own) for (const h of new Set(r.hosts)) if (!related(h, r.mine)) rivals.set(h, (rivals.get(h) || 0) + 1);
  return {
    total: own.length, cited,
    named: own.filter((r) => r.mentioned).length, namedOf: own.filter((r) => r.mentioned !== null).length,
    questions: group((r) => r.question).map((q) => ({ ...q, engines: [...new Set(own.filter((r) => r.question === q.name).map((r) => r.engine))] })),
    engines: group((r) => r.engine),
    rivals: [...rivals].map(([host, times]) => ({ host, times })).sort((a, b) => b.times - a.times).slice(0, 8),
  };
}
