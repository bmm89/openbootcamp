import { analyze, toMarkdown, LEVELS, BASES } from './src/analyze.js';

const $ = (id) => document.getElementById(id);
// Todo el texto de la web analizada entra con textContent, nunca como HTML.
function el(tag, cls, ...children) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  n.append(...children);
  return n;
}

function checks(list) {
  return el('ul', '', ...list.map((c) => el('li', 'check',
    el('span', `level ${c.level}`, LEVELS[c.level]),
    el('div', '', el('strong', '', c.title), el('p', '', c.detail), el('small', '', `Base: ${BASES[c.basis].toLowerCase()}`)))));
}

function botTable(bots) {
  const state = (b) => (b.allowed === null ? ['unknown', 'Sin comprobar'] : b.allowed ? ['ok', 'Permitido']
    : [b.use === 'entrenamiento' ? 'info' : 'fail', 'Bloqueado']);
  return el('table', '', el('tbody', '', ...bots.map((b) => {
    const th = el('th', '', b.name);
    th.scope = 'row';
    const [cls, label] = state(b);
    return el('tr', '', th, el('td', '', b.owner), el('td', cls, label));
  })));
}

function spine(headings) {
  if (!headings.length) return el('p', 'note', 'Esta página no tiene encabezados.');
  return el('ul', 'spine', ...headings.map((h, i) => {
    const jump = i > 0 && h.level > headings[i - 1].level + 1;
    return el('li', `l${h.level}${jump ? ' jump' : ''}`, el('span', 'bone'), el('span', 'tag', `H${h.level}`),
      el('span', 'txt', (h.text || '(vacío)') + (jump ? ' (salta un nivel)' : '')));
  }));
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
    el('h2', '', 'En Google'),
    el('div', 'serp', el('p', 'where', p.host + (p.path === '/' ? '' : p.path)), el('p', 't', p.title || '(sin título)'),
      el('p', 'd', p.description || 'Google elegirá un fragmento del texto de la página.')),
    el('h2', '', 'Al compartir en redes'), card,
    el('p', 'note', 'Son aproximaciones. Google puede cambiar el título y el resumen según la búsqueda.'),
  ];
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
  let data;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['src/extract.js'] });
    data = res.result;
  } catch (e) {
    console.error(e);
  }
  if (!data || !/^https?:/.test(data.url)) {
    $('summary').textContent = 'Esta página no se puede analizar. Chrome no lo permite en sus propias páginas ni en la Chrome Web Store. Abre una web y prueba otra vez.';
    return;
  }
  if (!/html/.test(data.contentType)) {
    $('summary').textContent = 'Esto no es una página web, sino un archivo. Abre una página y prueba otra vez.';
    return;
  }
  const r = analyze(data);
  const all = [...r.seo, ...r.geo];
  const count = (l) => all.filter((c) => c.level === l).length;
  $('url').textContent = r.url;
  $('url').title = r.url;
  $('summary').replaceChildren(
    el('span', 'fail', `${count('fail')} por corregir`), ', ', el('span', 'warn', `${count('warn')} por revisar`),
    ' y ', el('span', 'ok', `${count('ok')} bien`));

  $('p-seo').append(checks(r.seo));
  $('p-geo').append(checks(r.geo), el('h2', '', 'Quién puede entrar según robots.txt'), botTable(r.bots),
    el('p', 'note', 'Los robots que entran a petición de un usuario pueden no seguir robots.txt.'));
  $('p-tree').append(spine(r.headings));
  $('p-view').append(...preview(r.preview));
  document.querySelector('[role=tablist]').hidden = false;
  select(tabs[0]);

  $('copy').hidden = false;
  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(toMarkdown(r));
      $('copy').textContent = 'Informe copiado';
    } catch { $('copy').textContent = 'No se pudo copiar'; }
    setTimeout(() => { $('copy').textContent = 'Copiar informe'; }, 2000);
  };
}
run();
