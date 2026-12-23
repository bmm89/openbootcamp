// Compara los avisos de hoy con los del primer día.

// Un mismo aviso cambia de texto con las cifras («3 de 9 imágenes…», «1 de 9
// imágenes…»). Aquí se le da un nombre fijo.
const FAMILIES = [
  [/^Sin JavaScript (solo )?se ve/, 'js'], [/^Sin JavaScript no aparece/, 'js-meta'], [/texto alternativo$/, 'alt'],
  [/^No deja entrar/, 'robots'], [/datos estructurados con errores$/, 'json-ld'], [/^Al artículo le faltan/, 'respaldo'],
  [/en el artículo$/, 'firma'], [/^Al compartirla/, 'redes'], [/^(Falta la descripción|Descripción larga)/, 'descripcion'],
  [/^(Falta el título|Título largo)/, 'titulo'],
];
export const issueId = (title) => FAMILIES.find(([re]) => re.test(title))?.[1] || title.replace(/\d+/g, '#');

export function pageKey(url) {
  const u = new URL(url);
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|gclid|fbclid)/.test(k)) u.searchParams.delete(k);
  u.hash = '';
  return `sigue-${u.href}`;
}

export function snapshot(r, date) {
  return {
    date,
    issues: r.todo.map((c) => ({ id: issueId(c.title), title: c.title })),
    // Con datos a medias, que un aviso falte no significa que esté arreglado.
    complete: ![...r.seo, ...r.geo].some((c) => c.level === 'unknown'),
  };
}

export function progress(first, now) {
  if (!first.complete || !now.complete) return null;
  const has = (s, id) => s.issues.some((i) => i.id === id);
  return {
    since: first.date,
    fixed: first.issues.filter((i) => !has(now, i.id)).map((i) => i.title),
    added: now.issues.filter((i) => !has(first, i.id)).map((i) => i.title),
    pending: now.issues.filter((i) => has(first, i.id)).length,
  };
}
export const progressText = (p) => [
  p.fixed.length ? `${p.fixed.length} ${p.fixed.length === 1 ? 'arreglado' : 'arreglados'}` : 'Nada arreglado todavía',
  `${p.pending} ${p.pending === 1 ? 'pendiente' : 'pendientes'}`,
  ...(p.added.length ? [`${p.added.length} ${p.added.length === 1 ? 'nuevo' : 'nuevos'}`] : []),
].join(', ');
