// Sistema de idiomas (pt/en/es) como no EARL Forecast: bandeiras no topo, tradução da tela por dicionário,
// volta exata ao português, idioma salvo, tabelas redesenhadas já traduzidas, exportação com cabeçalho traduzido.
const { abrir, checker, OUT } = require('./base');
const path = require('path');
(async () => {
  const { browser, page, erros } = await abrir();
  const { ok, fim } = checker();
  ok('Três bandeiras no topo (pt ativa)', await page.$$eval('#langFlags .lang-flag', l => l.length === 3 && l[0].classList.contains('on')));
  const textoPt = await page.evaluate(() => document.body.innerText);
  await page.click('#langFlags .lang-flag[data-lang="en"]'); await page.waitForTimeout(300);
  const nav = await page.$$eval('button.tab', b => b.map(x => x.textContent.trim()));
  ok('Navegação em inglês', nav.includes('Purchase Plan') && nav.includes('Shipping Forecast') && nav.includes('Database'), nav);
  ok('Cabeçalho da tabela do Plano em inglês (Product, Available Stock)', await page.evaluate(() => /Product/i.test(document.querySelector('#sec-compras')?.innerText || '') && /Available Stock/i.test(document.body.innerText)));
  ok('Placeholder traduzido', await page.evaluate(() => [...document.querySelectorAll('input[placeholder]')].some(i => i.placeholder === 'Search product or SAP...')));
  ok('Idioma salvo (casing_lang_v1 = en)', await page.evaluate(() => localStorage.getItem('casing_lang_v1') === 'en'));
  // tabela redesenhada depois da troca continua traduzida
  await page.click("button.tab:has-text('Shipping Forecast')"); await page.waitForTimeout(300);
  await page.click(".embarque-modo-btn[data-modo='fechar']"); await page.waitForTimeout(300);
  await page.check('#embFecharTodas'); await page.waitForTimeout(300);
  const prev = await page.$eval('#embFecharPrevia', e => e.innerText);
  ok('Prévia do Fechar embarque (redesenhada) em inglês', /Requested/i.test(prev) && /How it was calculated/i.test(prev) && /Rig balance/i.test(prev), prev.slice(0, 200));
  const nota = await page.$eval('#embarqueFecharWrap .note-card', e => e.innerText);
  ok('Nota de ajuda do Fechar embarque traduzida inteira', /Choose the rig and tick the jobs/.test(nota) && /EARL Forecast Handover/.test(nota) && !/Escolha|operações/.test(nota), nota.slice(0, 160));
  const notaPt = await page.evaluate(() => [...document.querySelectorAll('.note-card')].map(n => n.innerText).filter(t => /Pedidos a Realizar|Orders to Place/.test(t)));
  ok('Nota sem tradução completa fica toda em português (sem mistura)', notaPt.every(t => !/\b(Orders to Place|Purchase Plan)\b/.test(t) || !/\b(pedidos|produtos)\b/.test(t)), notaPt.map(t => t.slice(0, 120)));
  ok('Meses traduzidos (Dec/26)', /Dec\/26/.test(await page.$eval('#embFecharMeses', e => e.innerText)));
  await page.screenshot({ path: path.join(OUT, 'idioma_en_embarque.png') });
  // espanhol
  await page.click('#langFlags .lang-flag[data-lang="es"]'); await page.waitForTimeout(300);
  ok('Espanhol: navegação e prévia', await page.evaluate(() => /Previsión de Embarque/.test(document.querySelector('.navbar').innerText) && /Solicitado/i.test(document.getElementById('embFecharPrevia').innerText) && /Dic\/26/.test(document.getElementById('embFecharMeses').innerText)));
  for (const t of ['Plan de Compra', 'Pedidos', 'Consumo por Operación', 'Demanda', 'DAR', 'Radiografía de las Sondas', 'Indicadores', 'Comparación', 'Shop', 'Base de Datos', 'Cargar Datos']) {
    await page.click(`button.tab:has-text('${t}')`, { timeout: 3000 }).catch(() => {}); await page.waitForTimeout(250);
  }
  await page.screenshot({ path: path.join(OUT, 'idioma_es_carregar.png') });
  // clicar fora do modal com a tela traduzida usa o botão próprio do modal (achado na revisão de 07/12: procurava "Fechar" em português)
  await page.evaluate(() => abrirEstrategiaProduto(loadCadastro()[0].sap)); await page.waitForTimeout(400);
  ok('Estratégia aberta em espanhol (contexto ev)', await page.evaluate(() => window._estCtx === 'ev' && document.getElementById('estrategiaModalBg').classList.contains('open')));
  await page.mouse.click(5, 940); await page.waitForTimeout(300);
  ok('Clicar fora em espanhol fecha pelo botão "Cerrar" (fecharEstrategiaModal: contexto volta para pm)', await page.evaluate(() => !document.getElementById('estrategiaModalBg').classList.contains('open') && window._estCtx === 'pm'));
  // exportação com cabeçalho traduzido
  const xml = await page.evaluate(() => baixarExcelMultiAbas([{ nome: 'x', titulo: 'Prévia do embarque', blocos: [{ titulo: 'Embarques fechados', cabecalhos: ['Produto', 'Unidade', 'Solicitado'], linhas: [['WG-17', 'LB', celNum(10)]] }] }], 'x.xls', [10, 10, 10], false));
  ok('Excel: título e cabeçalhos em espanhol, dado intacto', /Vista previa del embarque/.test(xml) && /Producto/.test(xml) && /Unidad/.test(xml) && /WG-17/.test(xml));
  // volta ao português: texto idêntico ao original
  await page.click("button.tab:has-text('Plan de Compra')"); await page.waitForTimeout(200);
  await page.click('#langFlags .lang-flag[data-lang="pt"]'); await page.waitForTimeout(300);
  await page.evaluate(() => { const b = document.querySelector('.embarque-modo-btn[data-modo="resumo"]'); if (b) b.click(); });
  const nav2 = await page.$$eval('button.tab', b => b.map(x => x.textContent.trim()));
  ok('De volta ao português: navegação original', nav2[0] === 'Indicadores' && nav2[1] === 'Plano de Compra' && nav2.includes('Banco de Dados'), nav2);
  const textoPt2 = await page.evaluate(() => document.body.innerText);
  const linhasPt = new Set(textoPt.split('\n')); const novas = textoPt2.split('\n').filter(l => l.trim() && !linhasPt.has(l));
  const inglesSobrando = novas.filter(l => /\b(Purchase|Product|Rig|Shipment|Requested|Producto)\b/.test(l));
  ok('Nenhum texto em inglês/espanhol sobrando depois de voltar', inglesSobrando.length === 0, inglesSobrando.slice(0, 5));
  // reabrir já em inglês (idioma salvo)
  await page.evaluate(() => localStorage.setItem('casing_lang_v1', 'en')); await page.reload(); await page.waitForTimeout(1500);
  ok('Ao recarregar, abre no idioma salvo', await page.evaluate(() => document.querySelector('.navbar').innerText.includes('Purchase Plan') && document.querySelector('#langFlags .lang-flag.on')?.dataset.lang === 'en'));
  const t0 = Date.now(); await page.evaluate(() => renderAll()); const dt = Date.now() - t0;
  ok('Redesenhar tudo em inglês continua rápido (< 3 s)', dt < 3000, dt);
  await page.evaluate(() => localStorage.setItem('casing_lang_v1', 'pt'));
  ok('Nenhum erro de JavaScript', erros.length === 0, erros);
  fim(); await browser.close();
})();
