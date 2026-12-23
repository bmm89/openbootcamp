import { analyze, compare, verdict, LEVELS, BASES } from './src/analyze.js';
import { discoverInPage, inspectInPage, pickPages, analyzeSite, MAX_PAGES } from './src/site.js';
import { el, link, shortUrl } from './src/dom.js';

const $ = (id) => document.getElementById(id);
function button(label, onclick) {
  const b = el('button', 'btn', label);
  b.type = 'button';
  b.onclick = onclick;
  return b;
}

const MARK = 'img:not([alt]) { outline: 4px solid #e5341d !important; outline-offset: -4px !important; }';
function markButton(tabId) {
  let on = false;
  const target = { tabId };
  const b = button('Marcar en la página', async () => {
    // Se quita primero: podía seguir puesto de una apertura anterior.
    await chrome.scripting.removeCSS({ target, css: MARK });
    on = !on;
    if (on) {
      await chrome.scripting.insertCSS({ target, css: MARK });
      await chrome.scripting.executeScript({ target, func: () => {
        [...document.querySelectorAll('img:not([alt])')].find((i) => i.offsetWidth)?.scrollIntoView({ block: 'center' });
      } });
    }
    b.textContent = on ? 'Quitar marcas' : 'Marcar en la página';
  });
  return b;
}

function codeBox(fix) {
  const copy = button('Copiar código', async () => {
    try { await navigator.clipboard.writeText(fix.code); copy.textContent = 'Copiado'; } catch { copy.textContent = 'No se pudo copiar'; }
    setTimeout(() => { copy.textContent = 'Copiar código'; }, 2000);
  });
  const pre = el('pre', '', fix.code);
  pre.tabIndex = 0;
  return el('div', 'fix', el('p', 'note', fix.note), pre, copy);
}

function check(c, tabId) {
  return el('details', 'check',
    el('summary', '', el('strong', '', c.title), el('span', `level ${c.level}`, LEVELS[c.level])),
    el('div', 'body', el('p', '', c.detail), el('small', '', `En qué se basa: ${BASES[c.basis].toLowerCase()}`),
      ...(c.fix ? [codeBox(c.fix)] : []),
      ...(c.action === 'mark-alt' ? [markButton(tabId)] : [])));
}

// Lo que pide atención, a la vista; lo demás, plegado.
function checks(list, tabId) {
  const urgent = list.filter((c) => ['fail', 'warn', 'unknown'].includes(c.level));
  const rest = list.filter((c) => !urgent.includes(c));
  const good = rest.filter((c) => c.level === 'ok').length;
  return [
    ...(urgent.length ? urgent.map((c) => check(c, tabId)) : [el('p', 'note', 'Nada que arreglar por aquí.')]),
    ...(rest.length ? [fold(good ? `Ver ${good} bien y otros datos` : 'Ver otros datos', ...rest.map((c) => check(c, tabId)))] : []),
  ];
}
const fold = (label, ...children) => el('details', 'more', el('summary', '', label), ...children);

function home(r, tabId) {
  const first = r.todo.slice(0, 3);
  const all = button(`Ver los ${r.todo.length} avisos`, () => select($('t-all'), true));
  all.classList.add('plain');
  return [
    el('ul', 'answers', ...r.answers.map((a) => el('li', '', el('h3', '', a.q), el('p', '', a.text), el('span', `chip ${a.level}`, a.chip)))),
    ...(first.length ? [el('h2', '', 'Empieza por aquí'), ...first.map((c) => check(c, tabId))] : []),
    ...(r.todo.length > first.length ? [all] : []),
  ];
}

function botTable(bots) {
  const state = (b) => (b.allowed === null ? ['unknown', 'Sin comprobar'] : b.allowed ? ['ok', 'Permitido']
    : [b.use === 'entrenamiento' ? 'info' : 'fail', 'Bloqueado']);
  return el('table', 'bots', el('tbody', '', ...bots.map((b) => {
    const th = el('th', '', b.name);
    th.scope = 'row';
    const [cls, label] = state(b);
    return el('tr', '', th, el('td', '', b.owner), el('td', '', el('span', `level ${cls}`, label)));
  })));
}

function spine(headings) {
  if (!headings.length) return el('p', 'note', 'Esta página no tiene encabezados.');
  const list = el('ul', 'spine', ...headings.map((h, i) => {
    const jump = i > 0 && h.level > headings[i - 1].level + 1;
    return el('li', `l${h.level}${jump ? ' jump' : ''}`, el('span', 'bone'), el('span', 'tag', `H${h.level}`),
      el('span', 'txt', (h.text || '(vacío)') + (jump ? ' (salta un nivel)' : '')));
  }));
  const box = el('div', '', el('p', 'note', 'Los titulares son el esqueleto de la página. Leídos seguidos, deberían contar de qué va.'), list);
  return box;
}

function preview(p) {
  const card = el('div', 'card');
  if (/^https?:\/\//i.test(p.og.image)) {
    const img = el('img');
    img.alt = 'Imagen que se muestra al compartir';
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => img.remove();
    img.src = p.og.image;
    card.append(img);
  }
  card.append(el('div', '', el('p', 'where', p.og.siteName || p.host),
    el('p', 't', p.og.title || p.title || '(sin título)'), el('p', 'd', p.og.description || p.description)));
  return [
    el('h2', '', 'Así puede verse en Google'),
    el('div', 'serp', el('p', 'where', p.host + (p.path === '/' ? '' : p.path)), el('p', 't', p.title || '(sin título)'),
      el('p', 'd', p.description || 'Google elegirá un fragmento del texto de la página.')),
    el('h2', '', 'Así puede verse en redes'), card,
    el('p', 'note', 'Son aproximaciones. Google puede cambiar el título y el resumen según la búsqueda.'),
  ];
}

// La página guardada vive en la memoria de la sesión y se borra al cerrar Chrome.
const store = {
  get: async () => (await chrome.storage.session.get('saved')).saved,
  set: (saved) => chrome.storage.session.set({ saved }),
  clear: () => chrome.storage.session.remove('saved'),
};

const siteStore = {
  key: (url) => `site-${new URL(url).origin}`,
  get: async (url) => (await chrome.storage.session.get(siteStore.key(url)))[siteStore.key(url)],
  set: (url, site) => chrome.storage.session.set({ [siteStore.key(url)]: site }),
};

function sitePanel(r, tabId, site) {
  const box = $('p-site');
  const start = button(site ? 'Repetir la revisión' : 'Revisar el sitio', async () => {
    const bar = el('progress');
    const label = el('p', 'note', 'Buscando las páginas del sitio…');
    label.setAttribute('role', 'status');
    box.replaceChildren(el('h2', '', 'Revisando el sitio'), label, bar, el('p', 'note', 'Deja esta ventana abierta hasta que termine.'));
    const inPage = async (func, ...args) => (await chrome.scripting.executeScript({ target: { tabId }, func, args }))[0].result;
    try {
      const found = await inPage(discoverInPage);
      const { pages } = pickPages(found);
      const seen = [];
      bar.max = pages.length;
      // De cuatro en cuatro para no cargar el servidor.
      for (let i = 0; i < pages.length; i += 4) {
        bar.value = i;
        label.textContent = `${i} de ${pages.length} páginas`;
        seen.push(...await inPage(inspectInPage, pages.slice(i, i + 4)));
      }
      const result = analyzeSite(seen, found.source);
      await siteStore.set(r.url, result);
      sitePanel(r, tabId, result);
    } catch (e) {
      console.error(e);
      box.replaceChildren(el('h2', '', 'La revisión se ha cortado'), el('p', '', 'Puede que hayas cambiado de página. Cierra esta ventana, pulsa otra vez el icono y repítela.'));
    }
  });
  if (!site) return box.replaceChildren(el('h2', '', 'Revisa más páginas de una vez'),
    el('p', '', `Mira hasta ${MAX_PAGES} páginas de esta web y busca errores, títulos repetidos, descripciones que faltan y páginas ocultas a los buscadores.`), start);
  start.classList.add('plain');
  box.replaceChildren(
    el('h2', '', site.issues.length ? 'Lo que se repite en el sitio' : 'El sitio está en orden'),
    el('p', 'note', `${site.checked} páginas revisadas${site.source === 'sitemap' ? ', elegidas de su sitemap' : ', a partir de los enlaces de esta página porque no hay un sitemap que se pueda leer'}. Se pudieron leer ${site.read}.`),
    ...site.issues.map((c) => el('details', 'check',
      el('summary', '', el('strong', '', c.title), el('span', `level ${c.level}`, LEVELS[c.level])),
      el('div', 'body', el('p', '', c.detail), el('ul', 'topics', ...c.urls.map((u) => el('li', '', link(u)))),
        el('small', '', `En qué se basa: ${BASES[c.basis].toLowerCase()}`)))),
    start);
}

function versus(r, saved, refresh) {
  const save = (label) => button(label, async () => {
    await store.set({ url: r.url, metrics: r.metrics });
    await refresh();
  });
  if (!saved) return [
    el('h2', '', 'Compárala con otra'),
    el('p', '', 'Guarda esta página, abre otra (por ejemplo, la de un competidor) y vuelve a esta pestaña para verlas juntas.'),
    save('Guardar esta página')];
  const clear = button('Borrar', async () => { await store.clear(); await refresh(); });
  clear.classList.add('plain');
  if (saved.url === r.url) return [
    el('p', '', 'Esta página está guardada. Abre otra y pulsa el icono para compararlas.'), save('Actualizar datos'), clear];

  const head = (t) => { const th = el('th', '', t); th.scope = 'col'; return th; };
  const rows = compare(r.metrics, saved.metrics).map((x) => {
    const th = el('th', '', x.label);
    th.scope = 'row';
    return el('tr', '', th, el('td', x.win === 'a' ? 'win ok' : '', x.a), el('td', x.win === 'b' ? 'win ok' : '', x.b));
  });
  const topics = saved.metrics.h2;
  return [
    el('h2', '', 'Esta página frente a la guardada'), el('p', 'url', `Guardada: ${saved.url}`),
    el('table', 'vs', el('thead', '', el('tr', '', head(''), head('Esta'), head('Guardada'))), el('tbody', '', ...rows)),
    el('p', 'note', 'En verde, el mejor valor. Palabras, enlaces, cifras y citas no se puntúan: tener más no es siempre mejor.'),
    el('h2', '', 'Apartados de la página guardada'),
    topics.length ? el('ul', 'topics', ...topics.map((t) => el('li', '', t))) : el('p', 'note', 'No tiene encabezados H2.'),
    save('Guardar esta en su lugar'), clear];
}

const tabs = [...document.querySelectorAll('[role=tab]')];
function select(tab, focus) {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute('aria-selected', on);
    t.tabIndex = on ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = !on;
  }
  document.querySelector('main').scrollTop = 0;
  if (focus) tab.focus();
}
tabs.forEach((t, i) => {
  t.onclick = () => select(t);
  t.onkeydown = (e) => {
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    select(tabs[(to + tabs.length) % tabs.length], true);
  };
});

async function run() {
  let data, tabId;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = tab.id;
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['src/extract.js'] });
    data = res.result;
  } catch (e) {
    console.error(e);
  }
  if (!data || !/^https?:/.test(data.url)) {
    $('verdict').textContent = 'Aquí no puedo mirar';
    $('lead').textContent = 'Chrome no lo permite en sus propias páginas ni en su tienda. Abre una web y prueba otra vez.';
    return;
  }
  if (!/html/.test(data.contentType)) {
    $('verdict').textContent = 'Esto es un archivo';
    $('lead').textContent = 'Solo puedo revisar páginas web. Abre una y prueba otra vez.';
    return;
  }
  const r = analyze(data);
  $('url').textContent = shortUrl(r.url);
  $('url').title = r.url;
  [$('verdict').textContent, $('lead').textContent] = verdict(r);
  $('p-home').append(...home(r, tabId));
  $('p-all').append(
    el('h2', '', 'Para Google y otros buscadores (SEO)'), ...checks(r.seo, tabId),
    el('h2', '', 'Para las respuestas con IA (GEO)'), ...checks(r.geo, tabId),
    fold('Ver quién puede entrar', botTable(r.bots), el('p', 'note', 'Según robots.txt. Los que entran a petición de un usuario pueden no seguirlo.')));
  $('p-view').append(...preview(r.preview), el('h2', '', 'El esqueleto de la página'), spine(r.headings));
  sitePanel(r, tabId, await siteStore.get(r.url));
  let saved;
  const refresh = async () => {
    saved = await store.get();
    $('p-vs').replaceChildren(...versus(r, saved, refresh));
  };
  await refresh();
  document.querySelector('[role=tablist]').hidden = false;
  document.querySelector('main').hidden = false;
  document.body.classList.add('ready');
  select(tabs[0]);

  $('report').hidden = false;
  $('report').onclick = async () => {
    // Cada informe lleva su clave: así se pueden tener varios abiertos.
    const id = Date.now();
    await chrome.storage.session.set({ [`report-${id}`]: { r, saved, site: await siteStore.get(r.url), date: id } });
    await chrome.tabs.create({ url: `report.html?id=${id}` });
  };
}
run();
