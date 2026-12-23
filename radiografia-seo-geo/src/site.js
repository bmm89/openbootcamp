import { parseRobots, isAllowed } from './robots.js';
import { robotsDirectives, sameUrl } from './analyze.js';

export const MAX_PAGES = 25;

// discoverInPage e inspectInPage se ejecutan dentro de la web analizada: Chrome
// las copia allí, así que no pueden usar nada definido fuera de ellas.
export async function discoverInPage() {
  const get = async (url) => {
    try {
      const r = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(8000) });
      return r.ok ? (await r.text()).slice(0, 5_000_000) : '';
    } catch { return ''; }
  };
  const same = (u) => { try { return new URL(u, location.href).origin === location.origin; } catch { return false; } };
  const robots = await get('/robots.txt');
  const declared = [...robots.matchAll(/^\s*sitemap\s*:\s*(\S+)/gim)].map((m) => m[1]).filter(same);
  const queue = [...new Set([...declared, new URL('/sitemap.xml', location.origin).href])];
  const urls = new Set();
  for (let read = 0; queue.length && read < 6 && urls.size < 5000; read++) {
    const xml = new DOMParser().parseFromString(await get(queue.shift()), 'text/xml');
    const locs = [...xml.getElementsByTagNameNS('*', 'loc')];
    for (const l of locs) {
      const u = l.textContent.trim();
      const parent = l.parentElement?.localName;
      if (!same(u)) continue;
      if (parent === 'sitemap') queue.push(u);
      else if (parent === 'url') urls.add(u);
    }
  }
  const source = urls.size ? 'sitemap' : 'enlaces';
  if (!urls.size) for (const a of document.querySelectorAll('a[href]')) if (same(a.href)) urls.add(a.href);
  return { source, robots, urls: [...urls], current: location.href };
}

export async function inspectInPage(urls, timeout) {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  return Promise.all(urls.map(async (url) => {
    try {
      const r = await fetch(url, { credentials: 'omit', headers: { accept: 'text/html,*/*;q=0.8' }, signal: AbortSignal.timeout(timeout) });
      const page = { url, status: r.status, redirected: r.redirected, html: /html/i.test(r.headers.get('content-type') || '') };
      if (!r.ok || !page.html) return page;
      const doc = new DOMParser().parseFromString((await r.text()).slice(0, 3_000_000), 'text/html');
      const robotsMeta = [...doc.querySelectorAll('meta[name]')].filter((m) => /^(robots|googlebot)$/i.test(m.name)).map((m) => m.content).join(',');
      const title = clean(doc.querySelector('title')?.textContent);
      const description = clean(doc.querySelector('meta[name="description" i]')?.content);
      const canonical = doc.querySelector('link[rel~="canonical" i]')?.getAttribute('href') || '';
      const h1 = doc.querySelectorAll('h1').length;
      doc.querySelectorAll('script,style,noscript,template,svg').forEach((n) => n.remove());
      return { ...page, title, description, h1, robotsMeta, canonical: canonical && new URL(canonical, r.url).href, xRobots: r.headers.get('x-robots-tag') || '',
        words: clean(doc.body?.textContent).split(' ').filter(Boolean).length };
    } catch { return { url, status: 0 }; }
  }));
}

// Las páginas 2, 3, 4… de un listado comparten título y descripción a menudo.
const isPagination = (u) => /\/(page|pagina|p)\/\d+\/?($|\?)|[?&](page|pagina|paged|p)=\d+/i.test(u);

// Portada, página actual y una muestra repartida por todo el sitio.
export function pickPages({ urls, robots, current }, max = MAX_PAGES) {
  const groups = parseRobots(robots);
  const origin = new URL(current).origin;
  const tidy = (u) => u.split('#')[0];
  const usable = [...new Set(urls.map(tidy))].filter((u) => {
    const { pathname, search } = new URL(u);
    return !/\.(pdf|jpe?g|png|gif|webp|avif|svg|ico|zip|gz|mp[34]|webm|xml|json|css|js|docx?|xlsx?|pptx?)$/i.test(pathname)
      && isAllowed(groups, 'Googlebot', pathname + search);
  });
  const fixed = [...new Set([`${origin}/`, tidy(current)])];
  const rest = usable.filter((u) => !fixed.includes(u));
  const room = Math.max(0, max - fixed.length);
  const sample = rest.length <= room ? rest : Array.from({ length: room }, (_, i) => rest[Math.floor((i * rest.length) / room)]);
  return { pages: [...fixed, ...sample], total: rest.length + fixed.length };
}

export function analyzeSite(pages, source) {
  const issues = [];
  const notes = new Map(pages.map((p) => [p.url, []]));
  const add = (level, basis, title, detail, list, short) => {
    for (const p of list) notes.get(p.url).push({ level, text: short });
    if (list.length) issues.push({ level, basis, title: `${title}: ${list.length}`, detail, urls: list.map((p) => p.url) });
  };
  const broken = pages.filter((p) => p.status === 404 || p.status === 410 || p.status >= 500);
  // 403, 429 y similares suelen ser defensas contra robots, no páginas rotas.
  const read = pages.filter((p) => p.html && p.status >= 200 && p.status < 400);
  const unread = pages.filter((p) => !read.includes(p) && !broken.includes(p));
  const noindex = read.filter((p) => robotsDirectives(p.robotsMeta, p.xRobots).some((d) => d === 'noindex' || d === 'none'));
  const live = read.filter((p) => !noindex.includes(p));
  const repeated = (key) => {
    const seen = new Map();
    // Las que redirigen o declaran otra página como principal no son duplicados.
    for (const p of live) if (p[key] && !p.redirected && !isPagination(p.url) && (!p.canonical || sameUrl(p.canonical, p.url))) seen.set(p[key], [...(seen.get(p[key]) || []), p]);
    return [...seen.values()].filter((l) => l.length > 1).flat();
  };
  const inMap = source === 'sitemap';
  add('fail', 'oficial', 'Páginas con error', 'No cargan. Arréglalas, redirígelas o deja de enlazarlas.', broken, 'No carga');
  add('fail', 'oficial', 'Páginas sin título', 'Cada página necesita un título propio.', live.filter((p) => !p.title), 'Sin título');
  add('warn', 'oficial', 'Páginas que piden no salir en buscadores', inMap ? 'Llevan noindex. Si alguna está en el sitemap, es contradictorio: quita una cosa o la otra.' : 'Llevan noindex. Comprueba que sea a propósito.', noindex, 'Pide no salir en buscadores');
  add('warn', 'oficial', 'Páginas con el título repetido', 'Dales un título distinto para que se sepa cuál es cuál.', repeated('title'), 'Título repetido');
  add('warn', 'estudio', 'Páginas casi vacías sin JavaScript', 'Menos de 50 palabras en el HTML inicial. Muchos robots de IA podrían no ver el contenido.', live.filter((p) => p.words < 50), 'Casi vacía sin JavaScript');
  add('warn', 'oficial', 'Páginas sin descripción', 'Empieza por las que más visitas reciben.', live.filter((p) => !p.description), 'Sin descripción');
  add('warn', 'oficial', 'Páginas con la descripción repetida', 'Escribe una para cada página, al menos en las importantes.', repeated('description'), 'Descripción repetida');
  add('warn', 'practica', 'Páginas sin titular principal (H1)', 'Un H1 claro ayuda a entender de qué trata cada una.', live.filter((p) => !p.h1), 'Sin H1');
  add('unknown', 'oficial', 'Páginas que no se pudieron leer', 'La web rechazó la visita, tardó demasiado o redirige a otro dominio.', unread, 'No se pudo leer');
  return { checked: pages.length, broken: broken.length, 
    pages: pages.map((p) => {
      const list = notes.get(p.url);
      const level = ['fail', 'warn', 'unknown'].find((l) => list.some((n) => n.level === l)) || 'ok';
      return { url: p.url, title: p.title || '', live: live.includes(p), level, notes: list.map((n) => n.text) };
    }),
    read: read.length, source, issues };
}
