import { analyze, compare, verdict, LEVELS, BASES } from './src/analyze.js';
import { discoverInPage, inspectInPage, pickPages, analyzeSite, MAX_PAGES } from './src/site.js';
import { el, link, shortUrl } from './src/dom.js';
import { ENGINES, engineOf, collectInPage, citedSites, mentions, citationStats, hostOf, related } from './src/citas.js';
import { TASKS, polishEmail, askQuestions } from './src/tareas.js';
import { sendTo } from './src/enviar.js';
import { emailDraft } from './src/correo.js';
import { FIRMA } from './src/firma.js';
import { COMPARTIR } from './src/edicion.js';
import { pageKey, snapshot, progress, progressText } from './src/progress.js';

const $ = (id) => document.getElementById(id);
if (COMPARTIR) for (const id of ['all', 'ia', 'vs']) { $(`t-${id}`).remove(); $(`p-${id}`).remove(); }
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

// Abre la auditoría en una pestaña propia, con lo que ya se sabe de esta página.
async function openAudit(r, tabId) {
  const id = Date.now(), saved = await store.get();
  await chrome.storage.session.set({ [`auditoria-${id}`]: { r, tabId, saved, contextKey: `contexto-${hostOf(r.url)}`, citas: citationStats(await citas.all(), hostOf(r.url)) } });
  await chrome.tabs.create({ url: `auditoria.html?id=${id}` });
}

function home(r, tabId) {
  const first = r.todo.slice(0, 3);
  const next = el('div', 'next',
    el('h2', '', r.todo.length ? 'Y lo que más se nota: el contenido' : 'Lo técnico está bien. Ahora, el contenido'),
    el('p', '', 'Descubre qué preguntas de tus clientes deja sin responder y consigue el texto para cubrirlas.'),
    button('Mejorar esta página', () => select($('t-better'), true)));
  const full = el('div', 'next full',
    el('h2', '', 'Informe y PPT para el cliente'),
    el('p', '', 'Lee la web a fondo y manda a tu IA que escriba el informe y haga la presentación, con los logos.'),
    button('Hacer informe y PPT', () => openAudit(r, tabId)));
  const brief = button('Informe breve de esta página');
  brief.id = 'report';
  brief.classList.add('plain');
  const follow = el('div', 'follow');
  follow.id = 'follow';
  const all = button(`Ver los ${r.todo.length} avisos`, () => select($('t-all'), true));
  all.classList.add('plain');
  return [
    el('ul', 'answers', ...r.answers.map((a) => el('li', '', el('h3', '', a.q), el('p', '', a.text), el('span', `chip ${a.level}`, a.chip)))),
    ...(COMPARTIR ? [] : [full]),
    ...(first.length ? [] : [next]),
    ...(first.length ? [el('h2', '', 'Empieza por aquí'), ...first.map((c) => check(c, tabId))] : []),
    ...(r.todo.length > first.length ? [COMPARTIR ? fold(r.todo.length === 4 ? 'Ver otro detalle' : `Ver otros ${r.todo.length - 3} detalles`, ...r.todo.slice(3).map((c) => check(c, tabId))) : all] : []),
    ...(first.length ? [next] : []),
    ...(COMPARTIR ? [] : [follow, brief]),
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

// Una fila por página, con lo que le pasa o un «Bien».
function pageRow(p) {
  return el('li', '', el('div', '', p.title ? el('strong', '', p.title) : '', el('p', '', link(p.url)), p.notes?.length ? el('p', '', p.notes.join(', ')) : ''),
    el('span', `level ${p.level}`, p.chip || LEVELS[p.level]));
}

function sitePanel(r, tabId, site) {
  const box = $('p-site');
  const start = button(site ? 'Repetir la revisión' : 'Revisar el sitio', async () => {
    const bar = el('progress');
    const label = el('p', 'note', 'Buscando las páginas del sitio…');
    label.setAttribute('role', 'status');
    const list = el('ul', 'pages');
    box.replaceChildren(el('h2', '', 'Revisando el sitio'), label, bar, list);
    const inPage = async (func, ...args) => (await chrome.scripting.executeScript({ target: { tabId }, func, args }))[0].result;
    try {
      const found = await inPage(discoverInPage);
      const { pages } = pickPages(found);
      const seen = [];
      const draw = (from, to) => list.replaceChildren(...pages.map((url, i) => {
        const p = seen[i];
        if (!p) return pageRow({ url, level: 'info', chip: i >= from && i < to ? 'Mirando…' : 'En espera' });
        return pageRow({ url, title: p.title, ...(p.status >= 200 && p.status < 400 ? { level: 'ok', chip: 'Leída' } : { level: 'warn', chip: p.status ? `Error ${p.status}` : 'Sin respuesta' }) });
      }));
      bar.max = pages.length;
      // De cuatro en cuatro para no cargar el servidor.
      for (let i = 0; i < pages.length; i += 4) {
        bar.value = i;
        label.textContent = `${i} de ${pages.length} páginas`;
        draw(i, i + 4);
        seen.push(...await inPage(inspectInPage, pages.slice(i, i + 4), 8000));
      }
      draw(0, 0);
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
      box.replaceChildren(el('h2', '', 'La revisión se ha cortado'), el('p', '', 'Puede que hayas cerrado esa pestaña o cambiado de web en ella. Vuelve a la página y pulsa el icono de la extensión.'));
    }
  });
  if (!site) return box.replaceChildren(el('h2', '', 'Revisa más páginas de una vez'),
    el('p', '', `Mira hasta ${MAX_PAGES} páginas de esta web y te dice, una por una, cuáles están bien y cuáles no.`), start);
  start.classList.add('plain');
  const good = site.pages.filter((p) => p.level === 'ok');
  const bad = site.pages.filter((p) => p.level !== 'ok');
  box.replaceChildren(
    el('h2', '', `${good.length} de ${site.checked} páginas están bien`),
    el('p', 'note', site.source === 'sitemap' ? 'Son una muestra de las páginas de su sitemap.' : 'Salen de los enlaces de esta página, porque no hay un sitemap que se pueda leer.'),
    ...(site.issues.length ? [el('h2', '', 'Qué falla y en cuántas')] : []),
    ...site.issues.map((c) => el('details', 'check',
      el('summary', '', el('strong', '', c.title), el('span', `level ${c.level}`, LEVELS[c.level])),
      el('div', 'body', el('p', '', c.detail), el('ul', 'topics', ...c.urls.map((u) => el('li', '', link(u)))),
        el('small', '', `En qué se basa: ${BASES[c.basis].toLowerCase()}`)))),
    ...(bad.length ? [el('h2', '', `Páginas con algo que mirar (${bad.length})`), el('ul', 'pages', ...bad.map(pageRow))] : []),
    ...(good.length ? [el('h2', '', `Páginas que están bien (${good.length})`),
      el('p', 'note', 'Cargan, se pueden encontrar y tienen título, descripción y H1 propios.'), el('ul', 'pages', ...good.map(pageRow))] : []),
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

function status() {
  const node = el('p', 'done');
  node.setAttribute('role', 'status');
  node.hidden = true;
  return [node, (text, good = true) => { node.textContent = text; node.hidden = false; node.classList.toggle('no', !good); }];
}
const busy = (b, work) => async () => {
  b.disabled = true;
  try { await work(); } finally { b.disabled = false; }
};
function sender(label, work) {
  const b = button(label);
  b.onclick = busy(b, work);
  return b;
}

// El correo sale redactado aquí mismo; la IA es opcional.
async function mailBox(r, engine, context) {
  const { brand } = await chrome.storage.local.get('brand');
  const draft = emailDraft(r, await siteStore.get(r.url), { brand: brand?.name ?? FIRMA });
  const [subjectLabel, subject] = field('Asunto', 'input', draft.subject);
  const [bodyLabel, body] = field('Correo', 'textarea', draft.body);
  const [node, say] = status();
  const all = () => `Asunto: ${subject.value}\n\n${body.value}`;
  const copy = button('Copiar correo', async () => {
    try { await navigator.clipboard.writeText(body.value); say('Correo copiado. Pégalo en un mensaje nuevo.'); } catch { say('No se pudo copiar.', false); }
  });
  const polish = sender('Mejorarlo con mi IA', () => sendTo(engine(), polishEmail(all(), r, context()), say));
  polish.classList.add('plain');
  return el('div', 'mail', subjectLabel, bodyLabel, copy, polish, node);
}

let redrawBetter = () => {};
async function betterPanel(r, tabId) {
  const key = `contexto-${hostOf(r.url)}`;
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
  const engine = () => ENGINES.find((e) => e.id === ia.value);
  const about = () => context.value.trim();

  const mail = el('div', 'task', el('h3', '', 'Correo para el cliente'), el('p', '', 'Te lo redacto aquí con los resultados de la revisión. Puedes retocarlo antes de copiarlo.'));
  const write = button('Redactar el correo', async () => { write.after(await mailBox(r, engine, about)); write.remove(); });
  mail.append(write);

  const deck = el('div', 'task', el('h3', '', 'Informe extenso y presentación PPT'), el('p', '', 'Lee toda la web y le pide a tu IA el informe y el PowerPoint, con los logos.'), button('Hacer informe y PPT', () => openAudit(r, tabId)));

  const cards = TASKS.filter((t) => !COMPARTIR || ['falta', 'titulos'].includes(t.id)).map((t) => {
    const card = el('div', 'task');
    const [node, say] = status();
    const go = sender(t.button, async () => {
      const have = await stock();
      await sendTo(engine(), t.prompt({ ...have, context: about() }), say);
    });
    const goTab = button(t.needs === 'site' ? 'Ir a Sitio' : 'Ir a Comparar', () => select($(t.needs === 'site' ? 't-site' : 't-vs'), true));
    goTab.classList.add('plain');
    const text = el('p');
    card.append(el('h3', '', t.title), text, go, goTab, node);
    return { card, update(have) {
      const ready = !t.needs || !!have[t.needs];
      text.textContent = ready ? t.detail : `${t.detail} ${t.missing}`;
      go.hidden = !ready;
      goTab.hidden = ready;
    } };
  });
  async function stock() {
    const saved = await store.get();
    return { r, saved: saved && saved.url !== r.url && saved.content ? saved : undefined, site: await siteStore.get(r.url) };
  }
  redrawBetter = async () => { const have = await stock(); cards.forEach((c) => c.update(have)); };
  await redrawBetter();
  $('p-better').replaceChildren(
    el('h2', '', 'Mejórala con tu IA'),
    el('p', '', 'Elige qué quieres conseguir. Se abre tu IA con el encargo ya escrito, incluido el texto de esta página. Tú solo lo lees y pulsas Enviar.'),
    ctxLabel, iaLabel, ...(COMPARTIR ? [] : [deck]), mail, ...cards.map((c) => c.card),
    el('p', 'note', 'La primera vez, Chrome te pedirá permiso para escribir en esa IA. Al escribirlo, el texto de la página llega a ese servicio: no lo uses con páginas privadas. Revisa la respuesta antes de publicarla.'));
}

async function citasPanel(r) {
  const host = hostOf(r.url);
  const s = citationStats(await citas.all(), host);
  const { ia: lastIa, [`contexto-${host}`]: about = '' } = await chrome.storage.local.get(['ia', `contexto-${host}`]);
  const [label, question] = field('Pregunta', 'textarea', '');
  question.rows = 2;
  question.maxLength = 300;
  question.placeholder = 'Por ejemplo: ¿qué estudio de reformas me recomiendas en Madrid?';
  const [iaLabel, ia] = field('Dónde hacerla', 'select', '');
  ia.append(...ENGINES.map((e) => { const o = el('option', '', e.name); o.value = e.id; return o; }));
  ia.value = ENGINES.some((e) => e.id === lastIa) ? lastIa : ENGINES[0].id;
  const engine = () => ENGINES.find((e) => e.id === ia.value);
  const [askNode, askSay] = status();
  const [readNode, readSay] = status();
  const answer = el('div');
  let chatTab;

  const ask = sender('Preguntar', async () => {
    const q = question.value.trim();
    if (!q) { askSay('Escribe antes la pregunta.', false); question.focus(); return; }
    answer.replaceChildren();
    chatTab = await sendTo(engine(), q, askSay);
  });
  const ideas = sender('Que mi IA me dé ideas', () => sendTo(engine(), askQuestions(r, about), askSay));
  ideas.classList.add('plain');

  const read = sender('Leer la respuesta', async () => {
    readNode.hidden = true;
    try {
      // La pestaña que abrimos o, si se ha cerrado, la que esté a la vista.
      let tab = chatTab && await chrome.tabs.get(chatTab).catch(() => null);
      if (!tab) [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const [{ result: address }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => location.href });
      const where = engineOf(address);
      if (!where) throw new Error('no es una IA');
      const { quien } = await chrome.storage.local.get('quien');
      const box = el('div', 'answer');
      answer.replaceChildren(box);
      await answerView(box, where, tab.id, { web: host, marca: quien?.web === host ? quien.marca : '' }, question.value.trim(), () => citasPanel(r));
    } catch (e) {
      console.error(e);
      readSay('No puedo leerla todavía. Abre la pestaña con la respuesta y pulsa el icono de la extensión.', false);
    }
  });

  const step = (title, ...rest) => el('li', '', el('h3', '', title), ...rest);
  const history = s.total ? [
    el('h2', '', `Te citan ${s.cited} de ${s.total} ${s.total === 1 ? 'vez' : 'veces'}`),
    ...(s.total < 5 ? [el('p', 'note', 'Aún son pocas comprobaciones para sacar conclusiones.')] : []),
    el('ul', 'topics', ...s.questions.map((q) => {
      const again = button('Repetir pregunta', () => { question.value = q.name; question.focus(); question.scrollIntoView({ block: 'center' }); });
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
    el('h2', '', '¿Te recomiendan las IA?'),
    el('p', '', `Haz una pregunta como la haría un cliente y mira si la respuesta enlaza ${host} o a otras webs.`),
    el('ol', 'steps',
      step('Escribe la pregunta', label, ideas),
      step('Hazla en una IA', iaLabel, ask, askNode),
      step('Cuando termine de responder', el('p', '', 'Si las fuentes están plegadas, ábrelas antes.'), read, readNode, answer)),
    ...history,
    fold('Entrar en mis cuentas de IA',
      el('p', '', 'Entra una vez en cada una. La extensión usa la sesión que tengas abierta en este Chrome y nunca ve tu contraseña.'),
      el('ul', 'topics', ...ENGINES.map((e) => {
        const a = link(e.open);
        a.textContent = `Abrir ${e.name}`;
        return el('li', '', a);
      })),
      el('p', 'note', 'Si compartís ordenador, usad un perfil de Chrome para cada persona: así no se mezclan las cuentas ni las comprobaciones.')),
    el('p', 'note', 'Las fuentes cambian aunque la pregunta sea la misma. Repítela varios días y en conversaciones nuevas.'));
}

function siteList(rows, mine) {
  return el('ol', 'rank', ...rows.map(([host, note]) => el('li', mine && related(host, mine) ? 'me' : '', el('div', '', host), el('span', '', note))));
}

// Qué webs enlaza la respuesta y si está la tuya.
async function answerView(box, engine, tabId, who, asked, onSaved) {
  const [{ result: found }] = await chrome.scripting.executeScript({ target: { tabId }, func: collectInPage });
  const sites = citedSites(found.links, engine);
  const [webLabel, web] = field('Tu web', 'input', who.web);
  const [brandLabel, brand] = field('Tu marca (opcional)', 'input', who.marca);
  const [qLabel, question] = field('Pregunta', 'textarea', asked || found.question);
  web.placeholder = 'tuweb.es';
  question.rows = 2;
  question.maxLength = 300;
  const head = el('h2');
  const lead = el('p');
  const list = el('div');
  const [node, say] = status();

  const look = () => {
    const mine = hostOf(web.value);
    const place = mine ? sites.findIndex((s) => related(s.host, mine)) : -1;
    const mentioned = mentions(found.text, brand.value);
    const named = mentioned === null ? '' : mentioned ? ' Sí aparece el nombre de tu marca.' : ' Tampoco aparece el nombre de tu marca.';
    [head.textContent, lead.textContent] = !sites.length ? ['No veo fuentes aquí', `Puede que ${engine.name} siga respondiendo, haya contestado de memoria o tenga las fuentes plegadas.${mentioned ? ' Sí aparece el nombre de tu marca.' : ''}`]
      : !mine ? ['¿Cuál es tu web?', `Hay ${sites.length} webs citadas. Escribe la tuya y la busco.`]
      : place >= 0 ? ['¡Te citan!', `Apareces en el puesto ${place + 1} de ${sites.length} webs enlazadas.`]
      : ['Esta vez no te citan', `Hay ${sites.length} webs enlazadas y la tuya no está.${named}`];
    list.replaceChildren(...(sites.length ? [el('h2', '', 'Webs que cita'),
      siteList(sites.map((s) => [s.host, s.pages.length === 1 ? '1 página' : `${s.pages.length} páginas`]), mine)] : []));
    return { mine, cited: place >= 0, mentioned };
  };
  web.oninput = brand.oninput = look;

  const save = button('Guardar resultado', async () => {
    const { mine, cited, mentioned } = look();
    if (!mine) { say('Escribe tu web, por ejemplo tuweb.es.', false); web.focus(); return; }
    if (!question.value.trim()) { say('Escribe la pregunta que hiciste.', false); question.focus(); return; }
    save.disabled = true;
    await chrome.storage.local.set({ quien: { web: mine, marca: brand.value.trim() } });
    await citas.save([...await citas.all(), { date: Date.now(), engine: engine.name, question: question.value.trim(), mine, cited, mentioned, hosts: sites.map((s) => s.host) }]);
    save.textContent = 'Guardado';
    if (onSaved) await onSaved();
    else say('Lo verás en la pestaña Citas cuando abras la extensión en tu web.');
  });
  box.replaceChildren(head, lead,
    ...(found.turns > 1 ? [el('p', 'note', 'Esta conversación tiene varias preguntas y se cuentan las fuentes de todas. Para medir bien, usa una conversación por pregunta.')] : []),
    list, el('div', 'two', webLabel, brandLabel), qLabel, save, node);
  look();
}

// El icono se ha pulsado sobre una conversación con una IA.
async function chat(engine, tabId) {
  const { quien = { web: '', marca: '' } } = await chrome.storage.local.get('quien');
  $('url').textContent = engine.name;
  $('verdict').textContent = '¿Te cita esta respuesta?';
  $('lead').textContent = 'Estas son las webs que enlaza.';
  document.querySelector('[role=tablist]').hidden = true;
  $('audit').hidden = true;
  for (const p of document.querySelectorAll('[role=tabpanel]')) p.hidden = true;
  await answerView($('p-chat'), engine, tabId, quien);
  $('p-chat').hidden = false;
  document.querySelector('main').hidden = false;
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
  if (tab.id === 't-better') redrawBetter();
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

function stop(title, text) {
  $('verdict').textContent = title;
  $('lead').textContent = text;
  $('again').hidden = false;
}

let turn = 0;
async function run(target) {
  const mine = ++turn; // Si llega otra petición, esta se abandona.
  let data, tabId = target;
  $('verdict').textContent = 'Mirando la página…';
  $('lead').textContent = 'Suele tardar unos segundos.';
  $('again').hidden = $('audit').hidden = document.querySelector('main').hidden = document.querySelector('[role=tablist]').hidden = true;
  $('p-chat').hidden = true;
  try {
    if (!tabId) [{ id: tabId }] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [{ result: address }] = await chrome.scripting.executeScript({ target: { tabId }, func: () => location.href });
    const engine = engineOf(address);
    if (engine) {
      if (mine !== turn) return;
      if (COMPARTIR) return stop('Esto es una IA', 'Ve a la web que quieras mirar y pulsa el icono de la extensión.');
      await chat(engine, tabId);
      $('again').hidden = false;
      return;
    }
    const [res] = await chrome.scripting.executeScript({ target: { tabId }, files: ['src/extract.js'] });
    data = res.result;
  } catch (e) {
    console.error(e);
  }
  if (mine !== turn) return;
  if (!data || !/^https?:/.test(data.url)) return stop('Pulsa el icono en la web que quieras mirar', 'Ve a esa pestaña y pulsa el icono de la extensión. No funciona en las páginas internas de Chrome ni en su tienda.');
  if (!/html/.test(data.contentType)) return stop('Esto es un archivo', 'Solo puedo revisar páginas web. Abre una y pulsa el icono.');
  const r = analyze(data);
  $('url').textContent = shortUrl(r.url);
  $('url').title = r.url;
  [$('verdict').textContent, $('lead').textContent] = verdict(r);
  $('p-home').replaceChildren(...home(r, tabId));
  if (!COMPARTIR) $('p-all').replaceChildren(
    el('h2', '', 'Para Google y otros buscadores (SEO)'), ...checks(r.seo, tabId),
    el('h2', '', 'Para las respuestas con IA (GEO)'), ...checks(r.geo, tabId),
    fold('Ver quién puede entrar', botTable(r.bots), el('p', 'note', 'Según robots.txt. Los que entran a petición de un usuario pueden no seguirlo.')));
  if (!COMPARTIR) $('p-all').append(fold('Ver cómo aparece en Google y en redes', ...preview(r.preview)), fold('Ver el esqueleto de titulares', spine(r.headings)));
  sitePanel(r, tabId, await siteStore.get(r.url));
  if (!COMPARTIR) await followPanel(r);
  await betterPanel(r, tabId);
  if (!COMPARTIR) await citasPanel(r);
  let saved;
  const refresh = async () => {
    saved = await store.get();
    $('p-vs').replaceChildren(...versus(r, saved, refresh));
  };
  if (!COMPARTIR) await refresh();
  if (mine !== turn) return;
  document.querySelector('[role=tablist]').hidden = false;
  document.querySelector('main').hidden = false;
  $('again').hidden = false;
  select(tabs[0]);

  $('audit').hidden = COMPARTIR;
  $('audit').onclick = () => openAudit(r, tabId);
  if (!COMPARTIR) $('report').onclick = async () => {
    // Cada informe lleva su clave: así se pueden tener varios abiertos.
    const id = Date.now();
    await chrome.storage.session.set({ [`report-${id}`]: { r, saved, site: await siteStore.get(r.url), date: id,
      change: await followPanel(r), citas: citationStats(await citas.all(), hostOf(r.url)) } });
    await chrome.tabs.create({ url: `report.html?id=${id}` });
  };
}

const opened = Date.now();
chrome.storage.session.onChanged.addListener(async ({ objetivo }) => {
  const o = objetivo?.newValue;
  // El clic que abre el panel ya lo atiende la primera lectura.
  if (!o || o.at < opened + 700) return;
  if (o.windowId === (await chrome.windows.getCurrent()).id) run(o.tabId);
});
$('again').onclick = () => run();
run();
