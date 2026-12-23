// Todo el texto de la web analizada entra con textContent, nunca como HTML.
export function el(tag, cls, ...children) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  n.append(...children);
  return n;
}
export function link(url) {
  const a = el('a', '', shortUrl(url));
  if (/^https?:\/\//i.test(url)) { a.href = url; a.target = '_blank'; a.rel = 'noreferrer'; }
  return a;
}
export function shortUrl(url) {
  let s = url;
  try { s = decodeURI(url); } catch { /* se muestra tal cual */ }
  return s.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
}
