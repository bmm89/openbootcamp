import { analyze, compare, verdict, LEVELS, BASES } from './src/analyze.js';
import { discoverInPage, inspectInPage, pickPages, analyzeSite, MAX_PAGES } from './src/site.js';
import { el, link, shortUrl } from './src/dom.js';
import { ENGINES, engineOf, collectInPage, citedSites, mentions, citationStats, hostOf, related } from './src/citas.js';
import { TASKS } from './src/tareas.js';
import { pageKey, snapshot, progress, progressText } from './src/progress.js';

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
  const next = el('div', 'next',
    el('h2', '', r.todo.length ? 'Y lo que más se nota: el contenido' : 'Lo técnico está bien. Ahora, el contenido'),
    el('p', '', 'Descubre qué preguntas de tus clientes deja sin responder y consigue el texto para cubrirlas.'),
    button('Mejorar esta página', () => select($('t-better'), true)));
  const follow = el('div', 'follow');
  follow.id = 'follow';
  const all = button(`Ver los ${r.todo.length} avisos`, () => select($('t-all'), true));
  all.classList.add('plain');
  return [
    el('ul', 'answers', ...r.answers.map((a) => el('li', '', el('h3', '', a.q), el('p', '', a.text), el('span', `chip ${a.level}`, a.chip)))),
    ...(first.length ? [] : [next]),
    ...(first.length ? [el('h2', '', 'Empieza por aquí'), ...first.map((c) => check(c, tabId))] : []),
    ...(r.todo.length > first.length ? [all] : []),
    ...(first.length ? [next] : []),
    follow,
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
        seen.push(...await inPage(inspectInPage, pages.slice(i, i + 4), 8000));
      }
      // Segunda oportunidad, con más tiempo, para las que no contestaron.
      const slow = seen.filter((p) => p.status === 0).map((p) => p.url).slice(0, 4);
      if (slow.length) {
        label.textContent = 'Repasando las páginas más lentas…';
        for (const again of await inPage(inspectInPage, slow, 15000)) seen[seen.findIndex((p) => p.url === again.url)] = again;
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
    await store.set({ url: r.url, metrics: r.metrics, content: r.content });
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

// --- Seguimiento: solo se guarda si la persona lo pide ---
async function followPanel(r) {
  const key = pageKey(r.url);
  const first = (await chrome.storage.local.get(key))[key];
  const now = snapshot(r, Date.now());
  const box = $('follow');
  const start = async () => { await chrome.storage.local.set({ [key]: now }); await followPanel(r); };
  if (!first) {
    const b = button('Seguir esta página', start);
    b.classList.add('plain');
    box.replaceChildren(el('p', '', '¿Vas a hacer cambios? Guarda cómo está hoy y verás qué has arreglado cuando vuelvas.'), b);
    return null;
  }
  const day = new Date(first.date).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
  const p = progress(first, now);
  const again = button('Empezar de nuevo', start);
  const stop = button('Dejar de seguir', async () => { await chrome.storage.local.remove(key); await followPanel(r); });
  again.classList.add('plain'); stop.classList.add('plain');
  box.replaceChildren(
    el('p', '', el('strong', '', `Desde el ${day}: `), p ? `${progressText(p)}.` : 'no se puede comparar, porque una de las dos revisiones quedó a medias.'),
    ...(p?.fixed.length ? [el('ul', '', ...p.fixed.map((t) => el('li', '', `Arreglado: ${t}`)))] : []),
    ...(p?.added.length ? [el('ul', '', ...p.added.map((t) => el('li', '', `Nuevo: ${t}`)))] : []),
    again, stop);
  return p;
}

// --- Citas en respuestas de IA ---
const citas = {
  all: async () => (await chrome.storage.local.get('citas')).citas || [],
  save: (list) => chrome.storage.local.set({ citas: list.slice(-1000) }),
};
function field(label, tag, value) {
  const input = el(tag);
  input.value = value;
  return [el('label', 'field', label, input), input];
}

// Encargos para la IA de cada persona. No se envía nada: se copia y se pega.
async function betterPanel(r) {
  const host = hostOf(r.url);
  const key = `contexto-${host}`;
  const got = await chrome.storage.local.get([key, 'ia']);
  const [ctxLabel, context] = field('¿Qué ofreces, a quién y qué quieres que haga? (muy recomendable)', 'textarea', got[key] || '');
  context.rows = 2;
  context.maxLength = 800;
  context.placeholder = 'Por ejemplo: reformas integrales en Madrid, para dueños de pisos antiguos. Quiero que pidan una visita.';
  context.onchange = () => chrome.storage.local.set({ [key]: context.value.trim() });
  const [iaLabel, ia] = field('Tu IA', 'select', '');
  ia.append(...ENGINES.map((e) => { const o = el('option', '', e.name); o.value = e.id; return o; }));
  ia.value = ENGINES.some((e) => e.id === got.ia) ? got.ia : ENGINES[0].id;
  ia.onchange = () => chrome.storage.local.set({ ia: ia.value });

  const tasks = el('div');
  const draw = async () => {
    const have = { r, saved: await store.get(), site: await siteStore.get(r.url) };
    if (have.saved && (have.saved.url === r.url || !have.saved.content)) have.saved = undefined;
    tasks.replaceChildren(...TASKS.map((t) => {
      const ready = !t.needs || have[t.needs];
      const msg = el('p', 'done');
      msg.setAttribute('role', 'status');
      msg.hidden = true;
      const go = button(t.button, async () => {
        const engine = ENGINES.find((e) => e.id === ia.value);
        await chrome.storage.local.set({ [key]: context.value.trim(), ia: ia.value });
        msg.hidden = false;
        try { await navigator.clipboard.writeText(t.prompt({ ...have, context: context.value.trim() })); } catch { msg.textContent = 'No se pudo copiar. Inténtalo otra vez.'; return; }
        msg.textContent = `Copiado. Pégalo en ${engine.name} con Ctrl+V (o Cmd+V).`;
        await chrome.tabs.create({ url: engine.open });
      });
      const box = el('div', 'task', el('h3', '', t.title), el('p', '', ready ? t.detail : `${t.detail} ${t.missing}`),
        ready ? go : button(t.needs === 'site' ? 'Ir a Sitio' : 'Ir a Comparar', () => select($(t.needs === 'site' ? 't-site' : 't-vs'), true)), msg);
      if (!ready) box.querySelector('.btn').classList.add('plain');
      return box;
    }));
  };
  await draw();
  $('t-better').addEventListener('click', draw);
  $('p-better').replaceChildren(
    el('h2', '', 'Mejórala con tu IA'),
    el('p', '', 'Elige qué quieres conseguir. Se copia un encargo con el texto de esta página y se abre tu IA: solo tienes que pegarlo.'),
    ctxLabel, iaLabel, tasks,
    el('p', 'note', 'Al pegarlo, el texto de la página llega al servicio que elijas. No lo uses con páginas privadas o con datos de clientes. Revisa siempre la respuesta antes de publicarla.'));
}

async function citasPanel(r) {
  const host = hostOf(r.url);
  const records = await citas.all();
  const s = citationStats(records, host);
  const [label, question] = field('Una pregunta que haría tu cliente', 'textarea', '');
  question.rows = 2;
  question.maxLength = 300;
  question.placeholder = 'Por ejemplo: ¿qué estudio de reformas me recomiendas en Madrid?';
  const msg = el('p', 'note');
  msg.setAttribute('role', 'status');
  const asks = ENGINES.map((e) => {
    const b = button(e.name, async () => {
      const q = question.value.trim();
      if (!q) { msg.textContent = 'Escribe antes la pregunta.'; question.focus(); return; }
      try { await navigator.clipboard.writeText(q); } catch { msg.textContent = 'No se pudo copiar la pregunta. Cópiala a mano.'; return; }
      const { quien } = await chrome.storage.local.get('quien');
      // Al cambiar de web se olvida la marca anterior.
      await chrome.storage.local.set({ quien: quien?.web === host ? quien : { web: host, marca: '' } });
      await chrome.tabs.create({ url: e.open });
    });
    b.classList.add('plain');
    return b;
  });
  const history = s.total ? [
    el('h2', '', `Te citan ${s.cited} de ${s.total} ${s.total === 1 ? 'vez' : 'veces'}`),
    ...(s.total < 5 ? [el('p', 'note', 'Aún son pocas comprobaciones para sacar conclusiones.')] : []),
    el('ul', 'topics', ...s.questions.map((q) => {
      const again = button('Usar otra vez', () => { question.value = q.name; question.focus(); });
      again.classList.add('plain');
      return el('li', '', el('strong', '', q.name), el('p', 'url', `Citada ${q.cited} de ${q.total}. Probada en ${q.engines.join(', ')}.`), again);
    })),
    ...(s.rivals.length ? [el('h2', '', 'A quién citan'), siteList(s.rivals.map((x) => [x.host, `${x.times} de ${s.total}`]))] : []),
    (() => { const b = button('Borrar estas comprobaciones', async () => {
      await citas.save((await citas.all()).filter((x) => !related(x.mine, host)));
      await citasPanel(r);
    }); b.classList.add('plain'); return b; })(),
  ] : [];
  $('p-ia').replaceChildren(
    el('h2', '', '¿Te citan las IA?'),
    el('p', '', 'Escribe una pregunta y elige dónde hacerla. Se copia sola: pégala allí y, cuando responda, vuelve a pulsar el icono de la extensión.'),
    fold('Entrar en mis cuentas de IA',
      el('p', '', 'Entra una vez en cada una. La extensión usa la sesión que tengas abierta en este Chrome y nunca ve tu contraseña.'),
      el('ul', 'topics', ...ENGINES.map((e) => {
        const a = link(e.open);
        a.textContent = `Abrir ${e.name}`;
        return el('li', '', a);
      })),
      el('p', 'note', 'Si compartís ordenador, usad un perfil de Chrome para cada persona: así no se mezclan las cuentas ni las comprobaciones. Hay que instalar la extensión en cada perfil.')),
    label, el('div', 'asks', ...asks), msg, ...history,
    el('p', 'note', 'Las fuentes cambian aunque la pregunta sea la misma. Repítela varios días y en conversaciones nuevas. En ChatGPT, Claude y Gemini influye también si la IA ha buscado en internet.'));
}

function siteList(rows, mine) {
  return el('ol', 'rank', ...rows.map(([host, note]) => el('li', mine && related(host, mine) ? 'me' : '', el('div', '', host), el('span', '', note))));
}

// La extensión se ha abierto sobre una conversación con una IA.
async function chat(engine, tabId) {
  const [{ result: found }] = await chrome.scripting.executeScript({ target: { tabId }, func: collectInPage });
  const sites = citedSites(found.links, engine);
  const { quien = { web: '', marca: '' } } = await chrome.storage.local.get('quien');
  const [webLabel, web] = field('Tu web', 'input', quien.web);
  const [brandLabel, brand] = field('Tu marca (opcional)', 'input', quien.marca);
  const [qLabel, question] = field('Pregunta', 'textarea', found.question);
  web.placeholder = 'tuweb.es';
  question.rows = 2;
  question.maxLength = 300;
  const list = el('div');
  const msg = el('p', 'note');
  msg.setAttribute('role', 'status');
  $('url').textContent = `Respuesta de ${engine.name}`;

  const look = () => {
    const mine = hostOf(web.value);
    const place = mine ? sites.findIndex((s) => related(s.host, mine)) : -1;
    const mentioned = mentions(found.text, brand.value);
    const named = mentioned === null ? '' : mentioned ? ' Sí aparece el nombre de tu marca.' : ' Tampoco aparece el nombre de tu marca.';
    const [head, lead] = !sites.length ? ['No veo fuentes aquí', `Puede que ${engine.name} haya respondido de memoria o que las fuentes estén plegadas. Ábrelas y vuelve a pulsar el icono.${mentioned ? ' Sí aparece el nombre de tu marca.' : ''}`]
      : !mine ? ['¿Cuál es tu web?', `Hay ${sites.length} webs citadas. Escribe la tuya y la busco.`]
      : place >= 0 ? ['¡Te citan!', `Apareces en el puesto ${place + 1} de ${sites.length} webs enlazadas.`]
      : ['Esta vez no te citan', `Hay ${sites.length} webs enlazadas y la tuya no está.${named}`];
    $('verdict').textContent = head;
    $('lead').textContent = lead;
    list.replaceChildren(...(sites.length ? [el('h2', '', 'Webs que cita'),
      siteList(sites.map((s) => [s.host, s.pages.length === 1 ? '1 página' : `${s.pages.length} páginas`]), mine)] : []));
    return { mine, cited: place >= 0, mentioned };
  };
  web.oninput = brand.oninput = look;

  const save = button('Guardar resultado', async () => {
    const { mine, cited, mentioned } = look();
    if (!mine) { msg.textContent = 'Escribe tu web, por ejemplo tuweb.es.'; web.focus(); return; }
    if (!question.value.trim()) { msg.textContent = 'Escribe la pregunta que hiciste.'; question.focus(); return; }
    save.disabled = true;
    await chrome.storage.local.set({ quien: { web: mine, marca: brand.value.trim() } });
    await citas.save([...await citas.all(), { date: Date.now(), engine: engine.name, question: question.value.trim(), mine, cited, mentioned, hosts: sites.map((s) => s.host) }]);
    save.textContent = 'Guardado';
    msg.textContent = 'Lo verás en la pestaña Citas cuando abras la extensión en tu web.';
  });
  $('p-chat').replaceChildren(
    ...(found.turns > 1 ? [el('p', 'note', 'Esta conversación tiene varias preguntas y se cuentan las fuentes de todas. Para medir bien, usa una conversación por pregunta.')] : []),
    el('div', 'two', webLabel, brandLabel), qLabel, save, msg, list);
  look();
  $('p-chat').hidden = false;
  document.querySelector('main').hidden = false;
  document.body.classList.add('ready');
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
    const [{ result: address }] = await chrome.scripting.executeScript({ target: { tabId }, func: () => location.href });
    const engine = engineOf(address);
    if (engine) return await chat(engine, tabId);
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
  $('p-all').append(fold('Ver cómo aparece en Google y en redes', ...preview(r.preview)), fold('Ver el esqueleto de titulares', spine(r.headings)));
  sitePanel(r, tabId, await siteStore.get(r.url));
  await followPanel(r);
  await betterPanel(r);
  await citasPanel(r);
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
    await chrome.storage.session.set({ [`report-${id}`]: { r, saved, site: await siteStore.get(r.url), date: id,
      change: await followPanel(r), citas: citationStats(await citas.all(), hostOf(r.url)) } });
    await chrome.tabs.create({ url: `report.html?id=${id}` });
  };
}
run();
