// Lo que lee la auditoría. Las dos funciones se ejecutan dentro de la web
// analizada: Chrome las copia allí y no pueden usar nada definido fuera.

// La página abierta, a fondo: velocidad, tecnología, confianza, accesibilidad y logo.
export async function auditInPage() {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const all = (sel) => [...document.querySelectorAll(sel)];
  const shown = (n) => { const b = n.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(n).visibility !== 'hidden'; };
  const entries = (type) => new Promise((ok) => {
    const got = [];
    try {
      const o = new PerformanceObserver((l) => got.push(...l.getEntries()));
      o.observe({ type, buffered: true });
      setTimeout(() => { o.disconnect(); ok(got); }, 400);
    } catch { ok(got); }
  });

  const [nav] = performance.getEntriesByType('navigation');
  const resources = performance.getEntriesByType('resource');
  const [lcp, shifts] = await Promise.all([entries('largest-contentful-paint'), entries('layout-shift')]);
  // CLS: la peor racha de saltos de hasta 5 s, con menos de 1 s entre ellos.
  let cls = 0, run = 0, start = 0, last = 0;
  for (const s of shifts) {
    if (s.hadRecentInput) continue;
    if (s.startTime - last > 1000 || s.startTime - start > 5000) { run = 0; start = s.startTime; }
    run += s.value; last = s.startTime; cls = Math.max(cls, run);
  }

  let headers = null;
  try {
    const r = await fetch(location.href.split('#')[0], { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(8000) });
    const h = (n) => r.headers.get(n) || '';
    headers = { hsts: h('strict-transport-security'), csp: h('content-security-policy'), nosniff: h('x-content-type-options'), frame: h('x-frame-options'), referrer: h('referrer-policy'), server: h('server') };
  } catch { /* se dirá que no se pudo comprobar */ }

  const sources = [...all('script[src]').map((s) => s.src), ...resources.map((r) => r.name)].join('\n');
  const html = document.documentElement.outerHTML.slice(0, 3_000_000);
  const generator = clean(document.querySelector('meta[name="generator" i]')?.content);
  const find = (list) => list.filter(([, re, inHtml]) => re.test(sources) || (inHtml && inHtml.test(html))).map(([n]) => n);
  const tech = find([
    ['WordPress', /\/wp-(content|includes)\//, /\/wp-(content|includes)\//], ['WooCommerce', /\/plugins\/woocommerce\//], ['Elementor', /\/plugins\/elementor\//],
    ['Shopify', /cdn\.shopify\.com/], ['PrestaShop', /\/modules\/ps_|prestashop/i], ['Magento', /\/static\/version\d+\/frontend\//],
    ['Wix', /static\.parastorage\.com|static\.wixstatic\.com/], ['Squarespace', /static1?\.squarespace\.com/], ['Webflow', /assets(-global)?\.website-files\.com|\bwebflow\.js/],
    ['Drupal', /\/(core|sites\/default)\/.*drupal|drupal\.js/i], ['Joomla', /\/media\/(system|jui)\/js\//], ['Next.js', /\/_next\//], ['Nuxt', /\/_nuxt\//], ['HubSpot', /js\.hs-scripts\.com|hs-banner\.com/],
  ]);
  const measuring = find([
    ['Google Tag Manager', /googletagmanager\.com\/gtm\.js/], ['Google Analytics 4', /googletagmanager\.com\/gtag\/js\?id=G-|google-analytics\.com\/g\/collect/],
    ['Google Ads', /googletagmanager\.com\/gtag\/js\?id=AW-|googleadservices\.com/], ['Meta Pixel', /connect\.facebook\.net\/.*\/fbevents\.js/],
    ['LinkedIn Insight', /snap\.licdn\.com/], ['TikTok Pixel', /analytics\.tiktok\.com/], ['Hotjar', /static\.hotjar\.com/], ['Microsoft Clarity', /clarity\.ms/],
    ['Matomo', /matomo\.js|piwik\.js/], ['Plausible', /plausible\.io\/js/],
  ]);
  const consent = find([['Cookiebot', /consent\.cookiebot\.com/], ['OneTrust', /cdn\.cookielaw\.org|onetrust/], ['CookieYes', /cookieyes\.com|cookie-law-info/], ['Complianz', /complianz/], ['Iubenda', /iubenda\.com/], ['Usercentrics', /usercentrics/], ['Didomi', /didomi/]]);

  const links = all('a[href]');
  const byText = (re) => links.some((a) => re.test(`${clean(a.textContent)} ${a.getAttribute('href')}`));
  const socials = [...new Set(links.map((a) => { try { return new URL(a.href).hostname.replace(/^www\./, ''); } catch { return ''; } })
    .map((h) => ({ 'facebook.com': 'Facebook', 'instagram.com': 'Instagram', 'linkedin.com': 'LinkedIn', 'es.linkedin.com': 'LinkedIn', 'x.com': 'X', 'twitter.com': 'X', 'youtube.com': 'YouTube', 'tiktok.com': 'TikTok', 'pinterest.com': 'Pinterest', 'pinterest.es': 'Pinterest' })[h]).filter(Boolean))];
  const named = (n) => clean(n.textContent) || n.getAttribute('aria-label') || n.getAttribute('aria-labelledby') || n.title || n.value || [...n.querySelectorAll('img[alt]')].some((i) => i.alt.trim()) || n.querySelector('svg title');
  const fields = all('input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=image]):not([type=reset]),select,textarea').filter(shown);
  const images = [...document.images].filter(shown);
  const origins = new Set(resources.map((r) => { try { return new URL(r.name).hostname; } catch { return ''; } }).filter((h) => h && h !== location.hostname));

  // Logo: el de la cabecera o, si no, el icono de la web. Solo si es del mismo dominio.
  async function toPng(src) {
    const img = new Image();
    img.src = src;
    await img.decode();
    const w = img.naturalWidth || 400, h = img.naturalHeight || 200, k = Math.min(1, 900 / Math.max(w, h)) || 1;
    const up = /^data:image\/svg|\.svg/.test(src) ? 900 / Math.max(w, h) : k;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * up)); c.height = Math.max(1, Math.round(h * up));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  }
  let logo = '';
  const marked = (n) => /logo|brand/i.test([n.id, n.getAttribute('class'), n.getAttribute('alt'), n.getAttribute('src'), n.parentElement?.className, n.closest('a')?.className].join(' '));
  const inHead = all('header img, header svg, nav img, nav svg, [class*="header" i] img, [class*="header" i] svg').filter(shown);
  const candidates = [inHead.find(marked), all('img,svg').filter(shown).find(marked), document.querySelector('link[rel="apple-touch-icon"]')].filter(Boolean);
  for (const n of candidates) {
    try {
      if (n.localName === 'svg') {
        const copy = n.cloneNode(true), b = n.getBoundingClientRect();
        copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        copy.setAttribute('width', b.width); copy.setAttribute('height', b.height);
        // Los colores suelen venir del CSS de la web: hay que copiarlos o el logo sale a medias.
        const from = [n, ...n.querySelectorAll('*')], to = [copy, ...copy.querySelectorAll('*')];
        from.forEach((x, i) => { const st = getComputedStyle(x); for (const k of ['color', 'fill', 'stroke', 'stroke-width', 'opacity', 'display']) to[i].style.setProperty(k, st.getPropertyValue(k)); });
        logo = await toPng(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(copy.outerHTML)}`);
      } else logo = await toPng(n.currentSrc || n.src || n.href);
      if (logo) break;
    } catch { /* otro dominio o formato raro: se prueba el siguiente */ }
  }

  return {
    speed: {
      // Si la pestaña cargó en segundo plano, esta medida no sirve.
      lcp: lcp.length ? Math.round(lcp.at(-1).startTime) : null, cls: Math.round(cls * 1000) / 1000,
      ttfb: nav ? Math.round(nav.responseStart) : null, load: nav?.loadEventEnd ? Math.round(nav.loadEventEnd) : null,
      requests: resources.length + 1, bytes: resources.reduce((n, r) => n + (r.transferSize || 0), nav?.transferSize || 0), thirdParties: origins.size,
    },
    images: {
      total: images.length, noSize: images.filter((i) => !(i.getAttribute('width') && i.getAttribute('height')) && getComputedStyle(i).aspectRatio === 'auto').length,
      tooBig: images.filter((i) => i.naturalWidth > 800 && i.naturalWidth > i.clientWidth * Math.max(devicePixelRatio, 2) * 1.5).length,
    },
    headers, tech: [...new Set([...tech, ...(generator ? [generator] : [])])], measuring, consent,
    trust: {
      phone: !!document.querySelector('a[href^="tel:"]'), mail: !!document.querySelector('a[href^="mailto:"]'), whatsapp: byText(/wa\.me|api\.whatsapp/),
      contact: byText(/contact/i), about: byText(/sobre (nosotr|m[ií])|qui[eé]nes somos|nosotr[oa]s|about|equipo/i),
      legal: byText(/aviso[- _]?legal|legal[- _]?notice|t[eé]rminos|terms/i), privacy: byText(/privacidad|privacy/i), cookies: byText(/cookies/i),
      reviews: byText(/opiniones|rese[ñn]as|testimoni|reviews|casos de [eé]xito/i) || /AggregateRating|"Review"/.test(html), socials,
    },
    access: {
      fields: fields.length, fieldsNoLabel: fields.filter((f) => !f.labels?.length && !f.getAttribute('aria-label') && !f.getAttribute('aria-labelledby') && !f.title).length,
      noName: all('a[href],button,[role=button]').filter((n) => shown(n) && !named(n)).length,
    },
    forms: document.forms.length,
    calls: [...new Set(all('a,button').filter(shown).map((n) => clean(n.textContent)).filter((t) => t.length < 45 && /reserv|compr|contrat|pid[ea]|solicit|contact|llam|empez|prueb|descarg|suscr|presupuest|añadir|buy|start|book|get |sign up|try /i.test(t)))].slice(0, 12),
    mixed: location.protocol === 'https:' ? all('img[src^="http:"],script[src^="http:"],link[rel=stylesheet][href^="http:"],iframe[src^="http:"]').length : 0,
    languages: all('link[rel="alternate"][hreflang]').map((l) => l.hreflang).slice(0, 40),
    logo: logo.length < 900_000 ? logo : '',
  };
}

// Las demás páginas: lo mismo que «Sitio», más el texto y la estructura.
export async function readPagesInPage(urls, timeout) {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  return Promise.all(urls.map(async (url) => {
    const from = performance.now();
    try {
      const r = await fetch(url, { credentials: 'omit', headers: { accept: 'text/html,*/*;q=0.8' }, signal: AbortSignal.timeout(timeout) });
      const page = { url, status: r.status, redirected: r.redirected, html: /html/i.test(r.headers.get('content-type') || '') };
      if (!r.ok || !page.html) return page;
      const source = (await r.text()).slice(0, 3_000_000);
      const ms = Math.round(performance.now() - from);
      const doc = new DOMParser().parseFromString(source, 'text/html');
      const metas = [...doc.querySelectorAll('meta[name]')];
      const canonical = doc.querySelector('link[rel~="canonical" i]')?.getAttribute('href') || '';
      const types = [...new Set([...doc.querySelectorAll('script[type="application/ld+json" i]')].flatMap((s) => [...s.textContent.matchAll(/"@type"\s*:\s*"([^"]+)"/g)].map((m) => m[1])))].slice(0, 12);
      const imgs = [...doc.querySelectorAll('img')];
      const facts = {
        title: clean(doc.querySelector('title')?.textContent), description: clean(doc.querySelector('meta[name="description" i]')?.content),
        robotsMeta: metas.filter((m) => /^(robots|googlebot)$/i.test(m.name)).map((m) => m.content).join(','), xRobots: r.headers.get('x-robots-tag') || '',
        canonical: canonical && new URL(canonical, r.url).href, h1: doc.querySelectorAll('h1').length, h1Text: clean(doc.querySelector('h1')?.textContent).slice(0, 160),
        h2: [...doc.querySelectorAll('h2')].map((h) => clean(h.textContent)).filter(Boolean).slice(0, 15), types, ms, images: imgs.length, noAlt: imgs.filter((i) => !i.hasAttribute('alt')).length,
      };
      doc.querySelectorAll('script,style,noscript,template,svg').forEach((n) => n.remove());
      const words = clean(doc.body?.textContent).split(' ').filter(Boolean).length;
      doc.querySelectorAll('nav,header,footer,form').forEach((n) => n.remove());
      const blocks = [...(doc.querySelector('main,[role=main],article') || doc.body).querySelectorAll('h1,h2,h3,p,li,td')].map((n) => clean(n.textContent)).filter((t) => t.length > 2);
      return { ...page, ...facts, words, text: [...new Set(blocks)].join('\n').slice(0, 4000) };
    } catch { return { url, status: 0 }; }
  }));
}
