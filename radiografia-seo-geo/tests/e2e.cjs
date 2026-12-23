// Carga la extensión en Chromium y analiza una web local de prueba.
// activeTab exige un clic real en el icono, así que la copia de prueba recibe
// permiso solo para 127.0.0.1 y para un ChatGPT simulado. La extensión que se instala no lo lleva.
const { chromium } = require('playwright');
const https = require('https'), { execFileSync } = require('child_process');
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const assert = require('assert/strict');
const root = path.join(__dirname, '..');
const shots = process.env.SHOTS;

const html = `<!doctype html><html lang="es"><head><title>Guía de rehabilitación energética de viviendas en edificios antiguos</title>
<meta name="viewport" content="width=device-width"><meta property="og:title" content="Rehabilitar un piso antiguo">
<script type="application/ld+json">{"@type":"Article","author":{"@type":"Person","name":"Ana"},}</script></head>
<body><main><h1>Rehabilitar un piso <img src=x onerror="window.pwned=1"></h1><h2>Aislamiento</h2><p>${'El aislamiento reduce la demanda de calefacción en invierno. '.repeat(3)}</p>
<h4>Fachada</h4><p>Cuesta 90 € por metro.</p><h2>&lt;b&gt;Ayudas&lt;/b&gt;</h2><div id="app"></div></main>
<script>document.getElementById('app').innerHTML='<p>'+Array.from({length:400},(_,i)=>'palabra'+i).join(' ')+'</p>'</script></body></html>`;

let fixedPage = false;
(async () => {
  const server = http.createServer((q, r) => {
    if (q.url === '/robots.txt') return r.end('User-agent: OAI-SearchBot\nDisallow: /\n\nUser-agent: GPTBot\nDisallow: /');
    if (q.url === '/sitemap.xml') { r.setHeader('content-type', 'application/xml'); return r.end(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/guia', '/rival', '/copia', '/rota'].map((u) => `<url><loc>http://${q.headers.host}${u}</loc></url>`).join('')}</urlset>`); }
    if (q.url === '/rival' || q.url === '/copia') { r.setHeader('content-type', 'text/html'); return r.end('<!doctype html><title>Rival</title><main><h1>Rival</h1><h2>Precios 2026</h2><p>Texto de la competencia con varias palabras.</p></main>'); }
    if (q.url !== '/guia') { r.statusCode = 404; return r.end('no'); }
    r.setHeader('content-type', 'text/html; charset=utf-8');
    // Una CSP estricta no debe impedir el análisis.
    r.setHeader('content-security-policy', "connect-src 'none'");
    r.end(fixedPage ? html.replace('<head>', '<head><meta name="description" content="Guía breve">') : html);
  }).listen(0, '127.0.0.1');
  await new Promise((ok) => server.once('listening', ok));
  const site = `http://127.0.0.1:${server.address().port}/guia`;

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'radiografia-'));
  const ext = path.join(tmp, 'ext');
  for (const f of ['manifest.json', 'background.js', 'panel.html', 'panel.css', 'panel.js', 'report.html', 'report.css', 'report.js', 'auditoria.html', 'auditoria.css', 'auditoria.js', 'vendor', 'src', 'icons', 'fonts']) fs.cpSync(path.join(root, f), path.join(ext, f), { recursive: true });
  const m = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json')));
  m.host_permissions = ['http://127.0.0.1/*', 'https://chatgpt.com/*'];
  fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify(m));

  // ChatGPT simulado: chatgpt.com apunta a este servidor local, también en las pestañas que abre la extensión.
  const [key, cert] = [path.join(tmp, 'k.pem'), path.join(tmp, 'c.pem')];
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=chatgpt.com', '-keyout', key, '-out', cert], { stdio: 'ignore' });
  const fakeAi = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, r) => {
    r.setHeader('content-type', 'text/html; charset=utf-8');
    r.end(`<main>
      <div data-message-author-role="user">¿Cómo aíslo un piso? <a href="https://no-cuenta.es">x</a></div>
      <p>Según <a href="https://www.idae.es/guia?utm_source=chatgpt.com">IDAE</a> y <a href="https://blog.miweb.es/aislar">Mi Estudio</a>.</p>
      <a href="https://openai.com/policies">Condiciones</a>
      <div id="prompt-textarea" contenteditable="true" style="min-height:40px;white-space:pre-wrap"></div></main>`);
  }).listen(0, '127.0.0.1');
  await new Promise((ok) => fakeAi.once('listening', ok));

  const ctx = await chromium.launchPersistentContext(path.join(tmp, 'profile'), {
    channel: 'chromium', headless: true, deviceScaleFactor: 2, viewport: { width: 440, height: 590 },
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-proxy-server', '--ignore-certificate-errors',
      `--host-resolver-rules=MAP chatgpt.com 127.0.0.1:${fakeAi.address().port}`],
  });
  ctx.setDefaultTimeout(8000);
  try {
    const manager = await ctx.newPage();
    await manager.goto('chrome://extensions');
    const id = await manager.evaluate(async () => (await chrome.developerPrivate.getExtensionsInfo())[0].id);
    const page = await ctx.newPage();
    await page.goto(site);

    const open = async (match) => {
      const p = await ctx.newPage();
      p.on('pageerror', (e) => { throw e; });
      await p.addInitScript((u) => {
        const query = chrome.tabs.query.bind(chrome.tabs);
        chrome.tabs.query = async () => (await query({})).filter((t) => t.url?.startsWith(u) || (u === 'chrome:' && t.index === 1));
      }, match);
      await p.goto(`chrome-extension://${id}/panel.html`);
      return p;
    };
    const p = await open(site);
    await p.waitForSelector('#p-home:not([hidden])');
    const shot = (n) => shots && p.screenshot({ path: path.join(shots, `${n}.png`) });
    await shot('resumen');
    assert.match(await p.innerText('#p-home'), /No todos[\s\S]*Empieza por aquí/);
    const seo = await p.textContent('#p-all');
    assert.match(seo, /Título largo/);
    assert.match(seo, /Falta la descripción para Google/);
    assert.match(seo, /1 de 1 imagen sin texto alternativo/);
    const marked = () => page.evaluate(() => getComputedStyle(document.querySelector('img')).outlineStyle);
    await p.focus('#t-home');
    await p.keyboard.press('ArrowRight');
    await p.keyboard.press('ArrowRight');
    await p.click('#p-all summary:has-text("sin texto alternativo")');
    await shot('avisos');
    await p.click('#p-all >> text=Marcar en la página');
    await p.waitForSelector('text=Quitar marcas');
    assert.equal(await marked(), 'solid');
    await p.click('text=Quitar marcas');
    await p.waitForSelector('text=Marcar en la página');
    assert.equal(await marked(), 'none');
    const geo = await p.textContent('#p-all');
    assert.match(geo, /No deja entrar a 1 buscador/);
    assert.match(geo, /Sin JavaScript solo se ve el \d+ % del texto/);
    assert.match(geo, /datos estructurados con errores/);
    assert.match(geo, /GPTBot.*Bloqueado/s);
    await p.click('text=Ver quién puede entrar'); await p.locator('.bots').scrollIntoViewIfNeeded(); await shot('bots');
    await p.click('text=Ver el esqueleto de titulares'); await p.click('text=Ver cómo aparece en Google'); await p.locator('.serp').scrollIntoViewIfNeeded();
    assert.match(await p.innerText('#p-all'), /Fachada \(salta un nivel\)[\s\S]*<b>Ayudas<\/b>/);
    assert.equal(await p.evaluate(() => window.pwned), undefined);
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    await p.click('#t-all');
    await p.click('#p-all summary:has-text("Falta la descripción")');
    await p.click('#p-all details[open] >> text=Copiar código');
    await p.waitForSelector('text="Copiado"');
    await p.locator('#p-all .check:has-text("Falta la descripción")').scrollIntoViewIfNeeded(); await shot('codigo');
    assert.match(await p.evaluate(() => navigator.clipboard.readText()), /^<meta name="description" content="El aislamiento/);

    await p.click('#t-site');
    await p.click('text=Revisar el sitio');
    await p.waitForSelector('text=Qué falla y en cuántas');
    const siteText = await p.textContent('#p-site');
    assert.match(siteText, /con error: 2/); // la portada y /rota
    assert.match(siteText, /título repetido: 2/);
    // Cada página sale con su estado.
    assert.match(siteText, /0 de 5 páginas están bien/);
    assert.match(siteText, /\/rota[\s\S]*?No carga/);
    await shot('sitio');

    // Citas: respuesta simulada; no prueba la página real de ChatGPT.
    await (await ctx.newPage()).goto('https://chatgpt.com/c/1');
    const ai = await open('https://chatgpt.com');
    await ai.waitForSelector('text=¿Cuál es tu web?');
    await ai.fill('.two label:nth-child(1) input', 'https://www.miweb.es/');
    await ai.fill('.two label:nth-child(2) input', 'Mi estudio');
    await ai.waitForSelector('text=puesto 2 de 2');
    assert.doesNotMatch(await ai.innerText('#p-chat'), /no-cuenta|openai/);
    if (shots) await ai.screenshot({ path: path.join(shots, 'citas-chat.png') });
    // Se guarda a nombre de la web local para verla después en su pestaña.
    await ai.fill('.two label:nth-child(1) input', '127.0.0.1');
    await ai.waitForSelector('text=Esta vez no te citan');
    await ai.click('text=Guardar resultado');
    await ai.waitForSelector('text="Guardado"');

    await p.click('#t-home');
    await p.click('text=Seguir esta página');
    await p.waitForSelector('text=Nada arreglado todavía');
    fixedPage = true;
    await page.reload();

    const rivalUrl = site.replace('/guia', '/rival');
    await (await ctx.newPage()).goto(rivalUrl);
    const rival = await open(rivalUrl);
    await rival.click('#t-vs');
    await rival.click('text=Guardar esta página');
    await rival.waitForSelector('text=Esta página está guardada');
    const again = await open(site);
    await again.waitForSelector('text=Arreglado: Falta la descripción para Google');
    await again.locator('#follow').scrollIntoViewIfNeeded();
    if (shots) await again.screenshot({ path: path.join(shots, 'seguimiento.png') });
    await again.click('text=Mejorar esta página');
    await again.fill('#p-better textarea', 'Estudio de reformas');
    if (shots) await again.screenshot({ path: path.join(shots, 'mejorar.png') });
    // El correo sale redactado en el panel, sin pasar por ninguna IA.
    await again.click('text=Redactar el correo');
    const mail = await again.inputValue('.mail textarea');
    assert.match(mail, /Hola \[NOMBRE\]:[\s\S]*Esto es lo que mejoraría primero[\s\S]*Un saludo,\nBerta Mallenco/);
    assert.doesNotMatch(mail, /robots|noindex|JSON|H1|undefined/);
    await again.locator('.mail').scrollIntoViewIfNeeded();
    if (shots) await again.screenshot({ path: path.join(shots, 'correo.png') });
    const [aiTab] = await Promise.all([ctx.waitForEvent('page'), again.click('text=Comparar contenidos')]);
    await again.waitForSelector('text=Ya está escrito en ChatGPT');
    const pasted = await aiTab.innerText('#prompt-textarea');
    assert.match(pasted, /Estudio de reformas[\s\S]*## Aislamiento\n[\s\S]*## Precios 2026/);
    await again.bringToFront();
    await again.locator('.done:visible').last().scrollIntoViewIfNeeded();
    if (shots) await again.screenshot({ path: path.join(shots, 'mejorar2.png') });
    assert.match(await again.innerText('#p-better'), /Ir a Sitio|Pedir el plan/);
    await aiTab.close();
    await again.click('#t-ia');
    assert.match(await again.innerText('#p-ia'), /Te citan 0 de 1 vez[\s\S]*¿Cómo aíslo un piso\?[\s\S]*idae\.es/);
    await again.click('text=Entrar en mis cuentas de IA');
    assert.equal(await again.getAttribute('#p-ia a:has-text("Abrir Claude")', 'href'), 'https://claude.ai/new');
    if (shots) await again.screenshot({ path: path.join(shots, 'cuentas.png') });
    await again.click('text=Entrar en mis cuentas de IA');
    await again.click('#p-ia >> text="Preguntar"');
    await again.waitForSelector('text=Escribe antes la pregunta');
    await again.fill('#p-ia .steps textarea', '¿Quién aísla pisos en Madrid?');
    const [asked] = await Promise.all([ctx.waitForEvent('page'), again.click('#p-ia >> text="Preguntar"')]);
    await again.waitForSelector('#p-ia >> text=Ya está escrito en ChatGPT');
    assert.equal(await asked.innerText('#prompt-textarea'), '¿Quién aísla pisos en Madrid?');
    await again.click('text=Leer la respuesta');
    await again.waitForSelector('.answer >> text=Esta vez no te citan');
    if (shots) await again.screenshot({ path: path.join(shots, 'citas.png') });
    await again.click('.answer >> text=Guardar resultado');
    await again.waitForSelector('text=Te citan 0 de 2 veces');
    await again.click('#t-vs');
    assert.match(await again.innerText('#p-vs'), /\/rival[\s\S]*Texto sin JavaScript\s+\d+ %\s+100 %[\s\S]*Precios 2026/);
    if (shots) await again.screenshot({ path: path.join(shots, 'comparar.png') });
    await again.click('#t-home');
    const [report] = await Promise.all([ctx.waitForEvent('page'), again.click('#report')]);
    await again.click('#t-vs');
    await report.setViewportSize({ width: 900, height: 1200 });
    await report.waitForSelector('text=Informe elaborado por Berta Mallenco');
    await report.fill('#brand', 'Estudio <Demo>');
    await report.fill('#client', 'Cliente de prueba');
    await report.fill('#note', 'Primera revisión. Empezaría por las dos primeras mejoras.');
    await report.setInputFiles('#logo', path.join(root, 'icons/128.png'));
    await report.waitForSelector('.who img');
    const text = await report.innerText('#report');
    for (const re of [/Para Cliente de prueba/, /Qué mejorar/, /hay 2 páginas que no cargan/, /Qué ha cambiado/, /Citada en 0 de 2 comprobaciones/, /El resto del sitio/, /Frente a otra página/, /Lo que ya está bien/]) assert.match(text, re);
    await report.click('#copy');
    await report.waitForSelector('text=Informe copiado');
    assert.match(await report.evaluate(() => navigator.clipboard.readText()), /## El resto del sitio[\s\S]*## Comparación/);
    if (shots) {
      await report.screenshot({ path: path.join(shots, 'informe.png'), fullPage: true });
      await report.pdf({ path: path.join(shots, 'informe.pdf'), preferCSSPageSize: true, format: 'A4' });
    }
    await report.reload();
    await report.waitForSelector('#report h1');
    assert.equal(await report.inputValue('#brand'), 'Estudio <Demo>');
    await again.click('#p-vs >> text="Borrar"');
    await again.waitForSelector('text=Guardar esta página');

    // Auditoría: leer, pedir informe y PPT a la IA, y descargar la PPT propia.
    const last = await open(site);
    const [audit] = await Promise.all([ctx.waitForEvent('page'), last.click('#audit')]);
    audit.on('pageerror', (e) => { throw e; });
    await audit.setViewportSize({ width: 1200, height: 850 });
    await audit.waitForSelector('#setup:not([hidden])');
    await audit.fill('#client', 'Cliente <b>Demo</b>');
    await audit.setInputFiles('#logo-client input', path.join(root, 'icons/128.png'));
    await audit.waitForSelector('#logo-client img');
    // Search Console: un ZIP como el que descarga Google, y la auditoría se hace sola al pedir el informe.
    const gsc = path.join(tmp, 'gsc');
    fs.mkdirSync(gsc);
    const days = Array.from({ length: 28 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
    fs.writeFileSync(path.join(gsc, 'Gráfico.csv'), `Fecha,Clics,Impresiones,CTR,Posición\n${days.map((d) => `${d},50,1000,5%,9`).join('\n')}`);
    fs.writeFileSync(path.join(gsc, 'Páginas.csv'), `Páginas principales,Clics,Impresiones,CTR,Posición\n${site},900,20000,4%,9\n${site.replace('guia', 'rival')},500,8000,6%,7`);
    fs.writeFileSync(path.join(gsc, 'Consultas.csv'), 'Consultas principales,Clics,Impresiones,CTR,Posición\naislar piso antiguo,120,6000,2%,8.4\nayudas rehabilitación,40,3500,1.1%,12.6');
    execFileSync('zip', ['-qj', path.join(tmp, 'web.zip'), ...fs.readdirSync(gsc).map((f) => path.join(gsc, f))]);
    fs.writeFileSync(path.join(tmp, 'ia.csv'), `Fecha,Clics,Impresiones,CTR\n${days.map((d) => `${d},14,300,4.6%`).join('\n')}`);
    await audit.click('#gsc summary');
    await audit.setInputFiles('#gsc-web', path.join(tmp, 'web.zip'));
    await audit.waitForSelector('text=1400 clics de Google leídos');
    await audit.setInputFiles('#gsc-ai', path.join(tmp, 'ia.csv'));
    await audit.waitForSelector('text=Son el 28 % de los clics');
    if (shots) await audit.screenshot({ path: path.join(shots, 'auditoria0.png'), fullPage: true });
    const [chat1] = await Promise.all([ctx.waitForEvent('page'), audit.click('#ai-report')]);
    await audit.waitForSelector('#result:not([hidden])');
    const seen = await audit.innerText('#result');
    for (const re of [/Hay páginas que no cargan/, /Plan de 90 días/, /Todas las páginas revisadas/, /Velocidad/, /Accesibilidad/, /Páginas con visitas y algo que arreglar/, /28 %/]) assert.match(seen, re);
    if (shots) await audit.screenshot({ path: path.join(shots, 'auditoria.png'), fullPage: true });
    await audit.waitForSelector('#say-report:has-text("Ya está escrito en ChatGPT")');
    const asked1 = await chat1.innerText('#prompt-textarea');
    assert.match(asked1, /llega de la IA: 28 % \(392 de 1400/);
    assert.match(asked1, /informe de auditoría extenso[\s\S]*<material nombre="datos de la auditoría">[\s\S]*## Prioridades calculadas[\s\S]*<\/material>\s*$/);
    // En la misma conversación ya no hace falta repetir los datos; el logo va como imagen.
    await chat1.evaluate(() => { window.files = []; const b = document.getElementById('prompt-textarea'); b.textContent = ''; b.addEventListener('paste', (e) => { for (const f of e.clipboardData.files) { window.files.push([f.name, f.size]); e.preventDefault(); } }); });
    await audit.bringToFront();
    await audit.click('#ai-deck');
    await audit.waitForSelector('#say-deck:has-text("logo")');
    const asked2 = await chat1.innerText('#prompt-textarea');
    assert.match(asked2, /Con el informe y los datos de esta conversación, crea una presentación/);
    assert.doesNotMatch(asked2, /<material nombre/);
    const sent = await chat1.evaluate(() => window.files);
    assert.ok(sent.some(([n, size]) => n === 'logo-cliente.png' && size > 500), JSON.stringify(sent));
    await audit.bringToFront();
    const [file] = await Promise.all([audit.waitForEvent('download'), audit.click('#pptx')]);
    const saved = path.join(tmp, 'deck.pptx');
    await file.saveAs(saved);
    const bytes = fs.readFileSync(saved);
    assert.equal(bytes.subarray(0, 2).toString(), 'PK');
    assert.ok(bytes.length > 50_000);
    // La marca de prueba lleva símbolos: todo el XML tiene que seguir siendo válido.
    const xml = execFileSync('unzip', ['-p', saved, 'docProps/app.xml', 'docProps/core.xml'], { encoding: 'utf8' });
    assert.match(xml, /Estudio &lt;Demo&gt;/);
    assert.doesNotMatch(xml, /<Demo>|<b>/);
    if (shots) fs.copyFileSync(saved, path.join(shots, 'deck.pptx'));

    const bad = await open('chrome:');
    await bad.waitForFunction(() => /Pulsa el icono en la web/.test(document.getElementById('verdict').textContent));
    if (shots) await bad.screenshot({ path: path.join(shots, 'error.png') });
    assert.ok(await bad.isVisible('footer >> text=Creado por Berta Mallenco'));
    console.log('E2E correcto');
  } finally {
    await ctx.close(); server.close(); fakeAi.close(); fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
