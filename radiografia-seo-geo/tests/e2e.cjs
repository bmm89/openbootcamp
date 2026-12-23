// Carga la extensión en Chromium y analiza una web local de prueba.
// activeTab exige un clic real en el icono, así que la copia de prueba recibe
// permiso solo para 127.0.0.1. La extensión que se instala no lo lleva.
const { chromium } = require('playwright');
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

(async () => {
  const server = http.createServer((q, r) => {
    if (q.url === '/robots.txt') return r.end('User-agent: OAI-SearchBot\nDisallow: /\n\nUser-agent: GPTBot\nDisallow: /');
    if (q.url !== '/guia') { r.statusCode = 404; return r.end('no'); }
    r.setHeader('content-type', 'text/html; charset=utf-8');
    // Una CSP estricta no debe impedir el análisis.
    r.setHeader('content-security-policy', "connect-src 'none'");
    r.end(html);
  }).listen(0, '127.0.0.1');
  await new Promise((ok) => server.once('listening', ok));
  const site = `http://127.0.0.1:${server.address().port}/guia`;

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'radiografia-'));
  const ext = path.join(tmp, 'ext');
  for (const f of ['manifest.json', 'popup.html', 'popup.css', 'popup.js', 'src', 'icons']) fs.cpSync(path.join(root, f), path.join(ext, f), { recursive: true });
  const m = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json')));
  m.host_permissions = ['http://127.0.0.1/*'];
  fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify(m));

  const ctx = await chromium.launchPersistentContext(path.join(tmp, 'profile'), {
    channel: 'chromium', headless: true, deviceScaleFactor: 2, viewport: { width: 440, height: 580 },
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  });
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
      await p.goto(`chrome-extension://${id}/popup.html`);
      return p;
    };
    const p = await open(site);
    await p.waitForSelector('#p-seo:not([hidden])');
    const shot = (n) => shots && p.screenshot({ path: path.join(shots, `${n}.png`) });
    await shot('seo');
    const seo = await p.textContent('#p-seo');
    assert.match(seo, /Título largo/);
    assert.match(seo, /Falta la metadescripción/);
    assert.match(seo, /1 de 1 imagen sin atributo alt/);
    await p.focus('#t-seo');
    await p.keyboard.press('ArrowRight');
    await shot('geo');
    const geo = await p.innerText('#p-geo');
    assert.match(geo, /bloquea 1 robot/);
    assert.match(geo, /Solo el \d+ % del texto llega sin JavaScript/);
    assert.match(geo, /datos estructurados con errores/);
    assert.match(geo, /GPTBot.*Bloqueado/s);
    await p.locator('table').scrollIntoViewIfNeeded(); await shot('bots');
    await p.click('#t-tree'); await shot('estructura');
    assert.match(await p.innerText('#p-tree'), /Fachada \(salta un nivel\)[\s\S]*<b>Ayudas<\/b>/);
    await p.click('#t-view'); await shot('vista');
    assert.equal(await p.evaluate(() => window.pwned), undefined);
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    await p.click('#copy');
    await p.waitForFunction(() => document.getElementById('copy').textContent === 'Informe copiado');

    const bad = await open('chrome:');
    await bad.waitForFunction(() => /no se puede analizar/.test(document.getElementById('summary').textContent));
    console.log('E2E correcto');
  } finally {
    await ctx.close(); server.close(); fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
