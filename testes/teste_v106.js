// V106 (10/12/2026): Pedidos a Realizar — alterar a quantidade atualiza o Valor Total na hora; total em US$ (visíveis e selecionados)
// em Pedidos a Realizar e Pedidos Enviados (+ linha de total na exportação dos enviados); aba DAR com exportação em Excel.
const { abrir, checker, SNAP, SAP, OUT } = require('./base');
const path = require('path');
(async () => {
  const { browser, page, erros } = await abrir({ hoje: '2026-11-22T12:00:00' });
  const { ok, fim } = checker();
  ok('Versão no topo e no título; V1 (Casing) no histórico', await page.evaluate(() => document.title.includes(APP_VERSAO) && APP_HISTORICO.some(h => h.v === 'V1')));
  await page.evaluate(SAP => {
    const p = loadPedidos().filter(x => x.status !== 'a_realizar');
    p.push({ _id: 'r1', sap: SAP.A, nome: 'D-AIR 3000L LIQ', unidade: 'GAL', quantidade: 100, modal: 'ocean', status: 'a_realizar', origem: 'manual' });
    p.push({ _id: 'r2', sap: SAP.B, nome: 'WG-17', unidade: 'LB', quantidade: 1000, modal: 'air', status: 'a_realizar', origem: 'manual' });
    p.push({ _id: 'e1', sap: SAP.A, nome: 'D-AIR 3000L LIQ', unidade: 'GAL', quantidade: 50, modal: 'ocean', status: 'realizado', origem: 'manual', dataPedido: '2026-11-01T00:00:00.000Z', dataPrevisao: '2026-12-15T00:00:00.000Z', poNumero: '4500001' });
    p.push({ _id: 'e2', sap: SAP.B, nome: 'WG-17', unidade: 'LB', quantidade: 2000, modal: 'air', status: 'realizado', origem: 'manual', dataPedido: '2026-11-10T00:00:00.000Z', dataPrevisao: '2026-12-10T00:00:00.000Z', poNumero: '4500002' });
    savePedidos(p);
  }, SAP);
  await page.click("button.tab:has-text('Pedidos')"); await page.evaluate(() => renderPedidosTab()); await page.waitForTimeout(400);
  const cogs = await page.evaluate(SAP => { const c = buildCogsPorCanonico(); return { a: c[SAP.A], b: c[SAP.B] }; }, SAP);
  const ler = () => page.evaluate(() => {
    const linha = id => { const tr = [...document.querySelectorAll('#tbodyPedidosARealizar tr')].find(t => t.querySelector(`[data-pedido-id="${id}"]`)); return tr ? tr.children[6].textContent.trim() : null; };
    return { v1: linha('r1'), tot: (document.getElementById('totalPedidosARealizar') || {}).textContent, pe: (document.getElementById('totalPedidosEnviados') || {}).textContent,
      rodapeARealizar: document.getElementById('tfootPedidosARealizar').textContent, rodapeEnv: document.getElementById('tfootPedidosEnviados').textContent };
  });
  const usd = v => 'US$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  let r = await ler();
  ok('Total do pedido a realizar = Σ quantidade × COGS', r.tot === usd(100 * cogs.a + 1000 * cogs.b), { r, cogs });
  // altera a quantidade pela tela (input + change)
  await page.evaluate(() => { const tr = [...document.querySelectorAll('#tbodyPedidosARealizar tr')].find(t => t.querySelector('[data-pedido-id="r1"]')); const inp = tr.querySelector('input[type="number"]'); inp.value = '250'; inp.dispatchEvent(new Event('change')); });
  await page.waitForTimeout(300);
  r = await ler();
  ok('Alterar a quantidade atualiza o Valor Total da linha na hora (250 × COGS)', r.v1 === usd(250 * cogs.a), { r, cogs });
  ok('...e o total do pedido a realizar', r.tot === usd(250 * cogs.a + 1000 * cogs.b), r);
  // seleção
  await page.evaluate(() => { const c = document.querySelector('#tbodyPedidosARealizar [data-pedido-id="r2"]'); c.checked = true; c.dispatchEvent(new Event('change')); });
  r = await ler();
  ok('Total dos selecionados no rodapé (só WG-17)', r.rodapeARealizar.includes('Selecionados (1): ' + usd(1000 * cogs.b)), r.rodapeARealizar);
  // enviados
  ok('Total dos pedidos enviados = Σ Custo Total', r.pe === usd(50 * cogs.a + 2000 * cogs.b), { pe: r.pe, cogs });
  await page.evaluate(() => toggleSelecaoEnviado(applyTableCtx('enviados', window._enviadosRowsCache).find(l => l.sap === loadPedidos().find(p => p._id === 'e1').sap)._id, true));
  r = await ler();
  ok('Total dos enviados selecionados no rodapé', r.rodapeEnv.includes('Selecionados (1): ' + usd(50 * cogs.a)), r.rodapeEnv);
  const html = await page.evaluate(() => exportarPedidosEnviadosExcel());
  ok('Exportação dos Pedidos Enviados com a linha de Total', />Total<\/td>/.test(html) && html.includes('x:num="' + (50 * cogs.a + 2000 * cogs.b) + '"'), html.slice(-600));
  await page.screenshot({ path: path.join(OUT, 'v106_pedidos.png'), fullPage: false });
  await page.evaluate(() => i18nSetLang('en')); await page.waitForTimeout(300);
  ok('[en] rodapé traduzido', await page.evaluate(() => /Total of orders to place \(2 items\)/.test(document.getElementById('tfootPedidosARealizar').textContent) && /Total of orders sent \(2 items\)/.test(document.getElementById('tfootPedidosEnviados').textContent)));
  await page.evaluate(() => i18nSetLang('pt'));

  // DAR
  await page.evaluate(({ SAP, SNAP }) => {
    const s = loadSnapshots(); s[SNAP].raw.darPorSonda = { rigs: ['NS-38', 'NS-99'], data: { [SAP.A]: { 'NS-38': 600 }, [SAP.B]: { 'NS-99': 120.5 } } }; saveSnapshots(s);
    recalcularSnapshot(SNAP, true); loadSnapshotIntoView(SNAP);
  }, { SAP, SNAP });
  await page.click("button.tab:has-text('DAR')"); await page.waitForTimeout(300);
  const temBotao = await page.evaluate(() => [...document.querySelectorAll('#sec-dar button')].some(b => /Exportar Excel/.test(b.textContent)));
  ok('Aba DAR com o botão "⬇ Exportar Excel"', temBotao);
  const dar = await page.evaluate(() => exportarDarExcel());
  ok('Exportação do DAR: colunas por sonda (DAR, Saldo SAP, Delta) e os valores', />NS-38 — DAR</.test(dar) && />NS-99 — Saldo SAP</.test(dar) && dar.includes('x:num="600"') && dar.includes('x:num="120.5"') && dar.includes('x:num="-600"'), dar.slice(0, 900));
  await page.evaluate(() => toggleDarRigFilter('NS-38'));
  const dar2 = await page.evaluate(() => exportarDarExcel());
  ok('Com o filtro de sonda: só a sonda escolhida e os produtos com DAR ou SAP nela', />NS-38 — DAR</.test(dar2) && !/NS-99/.test(dar2) && dar2.includes('x:num="600"') && !dar2.includes('x:num="120.5"'), dar2.slice(0, 600));
  ok('Sem erros de JavaScript', erros.length === 0, erros);
  const tudo = fim(); await browser.close(); process.exit(tudo ? 0 : 1);
})();
