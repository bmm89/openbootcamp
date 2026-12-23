// Lleva un texto a la IA elegida: lo copia, abre la IA y lo escribe en su cuadro.
// Nunca pulsa «Enviar»: eso lo decide la persona después de leerlo.

// Se ejecuta dentro de la página de la IA: no puede usar nada definido fuera.
export async function fillInPage(text, wait) {
  const squash = (s) => (s || '').replace(/\s+/g, '');
  const visible = (n) => { const b = n.getBoundingClientRect(); return b.width > 80 && b.height > 8 && getComputedStyle(n).visibility !== 'hidden'; };
  const find = () => [...document.querySelectorAll('#prompt-textarea, [contenteditable="true"], textarea')]
    .find((n) => visible(n) && !n.readOnly && !n.disabled);
  const read = (n) => squash(n instanceof HTMLTextAreaElement ? n.value : n.innerText);
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const end = Date.now() + wait;
  let box;
  while (!(box = find())) {
    if (Date.now() > end) return false;
    await pause(300);
  }
  await pause(500); // Muchas webs aún están activando el editor al aparecer.
  box = find() || box;
  const sample = squash(text).slice(-60);
  box.focus();
  if (box instanceof HTMLTextAreaElement) {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    set.call(box, (box.value ? `${box.value}\n\n` : '') + text);
    box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
  } else {
    const range = document.createRange();
    range.selectNodeContents(box);
    range.collapse(false);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    await pause(50);
    // Los editores modernos ignoran cambios directos: hay que escribir o pegar.
    const data = new DataTransfer();
    data.setData('text/plain', text);
    const taken = !box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    await pause(400);
    if (!taken && !read(box).includes(sample)) document.execCommand('insertText', false, text);
  }
  await pause(500);
  // Algunas IA convierten los textos largos en un adjunto y el cuadro queda vacío.
  return read(find() || box).includes(sample) ? 'escrito' : 'dudoso';
}

async function ready(tabId, origin) {
  for (let i = 0; i < 60; i++) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === 'complete' && tab.url?.startsWith(origin)) return true;
    await new Promise((ok) => setTimeout(ok, 300));
  }
  return false;
}

export async function sendTo(engine, text, say) {
  let copied = true;
  try { await navigator.clipboard.writeText(text); } catch { copied = false; }
  const origin = new URL(engine.open).origin;
  // Chrome pregunta una sola vez por cada IA.
  let allowed = false;
  try { allowed = await chrome.permissions.request({ origins: [`${origin}/*`] }); } catch (e) { console.error(e); }
  const tab = await chrome.tabs.create({ url: engine.open });
  const byHand = copied ? `Está copiado: pulsa en el cuadro de ${engine.name} y pégalo con Ctrl+V (o Cmd+V).` : 'No se pudo copiar el texto. Inténtalo otra vez.';
  if (!allowed) { say(`${byHand} Si das permiso a la extensión, lo escribirá sola.`, false); return tab.id; }
  say(`Abriendo ${engine.name} y escribiendo el texto…`, true);
  let result = false;
  try {
    if (await ready(tab.id, origin)) [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: fillInPage, args: [text, 15000] });
  } catch (e) { console.error(e); }
  if (result === 'escrito') say(`Ya está escrito en ${engine.name}. Léelo y pulsa Enviar.`, true);
  else if (result === 'dudoso') say(`Mira en ${engine.name} si aparece el texto o un adjunto. Si no, ${byHand[0].toLowerCase()}${byHand.slice(1)}`, false);
  else say(`No encuentro dónde escribir. Entra en tu cuenta de ${engine.name} si te lo pide. ${byHand}`, false);
  return tab.id;
}
