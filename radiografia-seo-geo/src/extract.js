// Se inyecta en la página al abrir la extensión. Solo lee; no modifica nada.
(async () => {
  const NOISE = 'script,style,noscript,template,svg,iframe';
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();

  function textOf(root) {
    if (!root) return '';
    const copy = root.cloneNode(true);
    copy.querySelectorAll(NOISE).forEach((n) => n.remove());
    // Separa bloques contiguos para que no se peguen las palabras.
    const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
    const out = [];
    while (walker.nextNode()) out.push(walker.currentNode.data);
    return clean(out.join(' '));
  }
  const mainOf = (doc) => doc.querySelector('main, [role="main"]') || doc.querySelector('article') || doc.body;

  // Texto con titulares y listas marcados, para que una IA entienda la estructura.
  function structured(root) {
    if (!root) return '';
    const BLOCKS = 'h1,h2,h3,h4,h5,h6,p,li,td,th,dt,dd,blockquote,figcaption,pre';
    const out = [];
    for (const n of root.querySelectorAll(BLOCKS)) {
      // Los contenedores se saltan: ya saldrá cada bloque de dentro.
      if (n.querySelector(BLOCKS) || n.closest('nav,script,style,noscript,template')) continue;
      const t = textOf(n);
      if (!t) continue;
      const line = (/^H\d$/.test(n.tagName) ? `\n${'#'.repeat(+n.tagName[1])} ` : n.closest('li') ? '- ' : '') + t;
      if (line !== out.at(-1)) out.push(line);
    }
    const text = out.join('\n').trim();
    // Webs hechas solo con <div>: mejor el texto corrido que casi nada.
    const flat = textOf(root);
    return text.length < flat.length * 0.5 ? flat : text;
  }

  async function get(url, accept = '*/*') {
    try {
      // Sin cookies: así se ve lo mismo que vería un rastreador anónimo.
      const r = await fetch(url, { headers: { accept }, credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(8000) });
      return {
        status: r.status,
        type: r.headers.get('content-type') || '',
        xRobots: r.headers.get('x-robots-tag') || '',
        text: (await r.text()).slice(0, 5_000_000),
      };
    } catch {
      return null;
    }
  }

  const all = (sel) => [...document.querySelectorAll(sel)];
  const meta = (name) => {
    const el = all('meta[name],meta[property]').find(
      (m) => (m.getAttribute('name') || m.getAttribute('property')).toLowerCase() === name);
    return el ? clean(el.content) : '';
  };

  const [page, robots, llms] = await Promise.all([
    get(location.href.split('#')[0], 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8'),
    get(new URL('/robots.txt', location.origin).href),
    get(new URL('/llms.txt', location.origin).href),
  ]);

  const main = mainOf(document);
  const isExternal = (a) => {
    try {
      const u = new URL(a.href);
      const bare = (h) => h.replace(/^www\./, '');
      return /^https?:$/.test(u.protocol) && bare(u.hostname) !== bare(location.hostname);
    } catch { return false; }
  };

  let rawText = null, rawMeta = null;
  if (page && page.status < 400 && /html/i.test(page.type)) {
    const raw = new DOMParser().parseFromString(page.text, 'text/html');
    rawText = textOf(raw.body);
    rawMeta = {
      title: !!clean(raw.querySelector('title')?.textContent),
      description: !!clean(raw.querySelector('meta[name="description" i]')?.content),
    };
  }

  return {
    url: location.href,
    contentType: document.contentType,
    titles: all('head title').map((t) => clean(t.textContent)),
    description: meta('description'),
    robotsMeta: all('meta[name]')
      .filter((m) => /^(robots|googlebot)$/i.test(m.name)).map((m) => m.content.toLowerCase()).join(','),
    viewport: meta('viewport'),
    lang: document.documentElement.lang,
    canonicals: all('link[rel~="canonical" i]').map((l) => l.href),
    og: {
      title: meta('og:title'), description: meta('og:description'),
      image: meta('og:image'), type: meta('og:type').toLowerCase(), siteName: meta('og:site_name'),
    },
    headings: all('h1,h2,h3,h4,h5,h6').map((h) => ({ level: +h.tagName[1], text: textOf(h).slice(0, 160) })),
    images: {
      total: document.images.length,
      noAlt: [...document.images].filter((i) => !i.hasAttribute('alt')).map((i) => i.currentSrc || i.src).slice(0, 200),
    },
    jsonLd: all('script[type="application/ld+json" i]').map((s) => s.textContent.slice(0, 500_000)),
    microdataTypes: all('[itemtype]').map((e) => e.getAttribute('itemtype').split('/').pop()),
    authorMark: !!document.querySelector('[rel~="author"],[itemprop="author"]') || !!meta('author') || !!meta('article:author'),
    dateMark: !!document.querySelector('time[datetime],[itemprop="datePublished"],[itemprop="dateModified"]')
      || !!meta('article:published_time') || !!meta('article:modified_time'),
    firstParagraph: ([...(main?.querySelectorAll('p') || [])].map(textOf).find((t) => t.length >= 60) || '').slice(0, 600),
    // Un dato puede estar a un clic: con los enlaces, la IA no lo da por ausente.
    links: [...new Map([...document.querySelectorAll('a[href]')].filter((a) => /^https?:/.test(a.protocol) && textOf(a))
      .map((a) => [a.href.split('#')[0], `- ${textOf(a).slice(0, 80)} | ${a.href.split('#')[0]}`])).values()].slice(0, 60),
    content: structured(main).slice(0, 40_000),
    mainText: textOf(main).slice(0, 500_000),
    quoteElements: main ? main.querySelectorAll('blockquote,q').length : 0,
    externalLinks: main ? new Set([...main.querySelectorAll('a[href]')].filter(isExternal).map((a) => a.href)).size : 0,
    rawText: rawText === null ? null : rawText.slice(0, 1_000_000),
    rawMeta,
    page: page && { status: page.status, xRobots: page.xRobots },
    robots: robots && { status: robots.status, text: robots.text.slice(0, 512_000) },
    llms: llms && { found: llms.status === 200 && !/html/i.test(llms.type) },
  };
})();
