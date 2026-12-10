// Regressão geral (dados sintéticos): abas, Plano, Pedidos a Realizar → Fechar Pedido, Projeção, Demanda,
// Embarque, Comparação, Hub, importação do .json sem ZMPOD, exportações.
const { abrir, checker, SNAP, SAP } = require('./base');
const fs = require('fs');
(async () => {
  const { browser, page, erros } = await abrir();
  const { ok, fim } = checker();
  // ---- todas as abas abrem sem erro ----
  for (const t of ['Plano de Compra', 'Pedidos', 'Consumo por Operação', 'Previsão de Embarque', 'Demanda', 'DAR', 'Raio-X das Sondas', 'Indicadores', 'Comparação', 'Shop', 'Banco de Dados', 'Carregar Dados']) {
    await page.click(`button.tab:has-text('${t}')`); await page.waitForTimeout(150);
  }
  ok('Todas as 12 abas abrem sem erro de JavaScript', erros.length === 0, erros);
  // ---- Plano ----
  const pl = await page.evaluate(SAP => { const m = CURRENT.materiais.find(x => x.sap === SAP.A); return { disp: m.disponivel, c: m.quanto_comprar_novo, base: m.quanto_comprar_base }; }, SAP);
  ok('Plano: D-AIR disponível 1.000 (só SL 1111), consumo dez+jan 800, mínimo 500 → compra 300', pl.disp === 1000 && pl.c === 300 && pl.base === 300, pl);
  await page.click("button.tab:has-text('Plano de Compra')");
  const linhas = await page.$$eval('#tbody tr.mat-row', trs => trs.map(tr => tr.children.length));
  ok('Linhas do Plano com 11 células (bate com o cabeçalho)', linhas.length > 0 && linhas.every(n => n === 11), linhas);
  // ---- Pedidos a Realizar = Plano; Fechar Pedido → Enviados ----
  await page.click("button.tab:has-text('Pedidos')");
  const ar = await page.evaluate(() => loadPedidos().filter(p => p.status === 'a_realizar').map(p => [String(p.sap), p.quantidade, p.modal]));
  ok('Pedidos a Realizar refletem o Plano (D-AIR 300, WG-17 3.500, Ocean)', ar.length === 2 && ar.some(x => x[0] === SAP.A && x[1] === 300) && ar.some(x => x[0] === SAP.B && x[1] === 3500), ar);
  await page.evaluate(SAP => { const p = loadPedidos().find(x => x.sap === SAP.B && x.status === 'a_realizar'); togglePedidoSelecionado(p._id, true); }, SAP);
  await page.click("button:has-text('Fechar Pedido')");
  await page.click("#confirmModalBg button:has-text('Confirmar')").catch(async () => { await page.click('#confirmModalBg .btn-red'); });
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open'))); // aviso "Pedidos fechados"
  const env = await page.evaluate(SAP => gerarLinhasPedidosEnviados().map(l => ({ sap: String(l.sap), q: l.qty, dp: l.dataPedido, eta: l.deliveryDate })), SAP);
  const hoje = new Date().toISOString().slice(0, 10);
  const etaEsp = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  ok('Fechar Pedido: WG-17 vai para Pedidos Enviados com data do pedido = hoje e chegada = hoje + 30 d', env.length === 1 && env[0].sap === SAP.B && env[0].dp.slice(0, 10) === hoje && env[0].eta.slice(0, 10) === etaEsp, { env, hoje, etaEsp });
  const b = await page.evaluate(SAP => { const m = CURRENT.materiais.find(x => x.sap === SAP.B); return { ja: m.ja_pedido, c: m.quanto_comprar_novo }; }, SAP);
  // V107 (bug relatado pelo usuário): a janela do lead time conta da data do pedido quando ele foi feito depois do snapshot
  // (hoje + 31 d) — o pedido fechado agora entra em "− Pedidos enviados" e zera a compra (antes: 0 e 3.500)
  ok('Pedido fechado depois do snapshot entra em "− Pedidos enviados" (3.500) e zera a compra', b.ja === 3500 && b.c === 0, b);
  await page.evaluate(SAP => { const ps = loadPedidos(); const p = ps.find(x => x.sap === SAP.B && x.status === 'realizado'); p.dataPrevisao = '2026-12-15T12:00:00.000Z'; savePedidos(ps); recalcularSnapshot(loadSnapAtual(), true); }, SAP);
  const b2 = await page.evaluate(SAP => { const m = CURRENT.materiais.find(x => x.sap === SAP.B); return { ja: m.ja_pedido, c: m.quanto_comprar_novo }; }, SAP);
  ok('Com chegada em 15/12 (dentro do horizonte) o Plano desconta: − 3.500 e compra 0', b2.ja === 3500 && b2.c === 0, b2);
  // ---- Projeção de Pedidos ----
  await page.selectOption('#projProdutoSelect', SAP.A);
  await page.evaluate(() => renderProjecaoPedidosCard());
  const proj = await page.$eval('#tbodyProjecaoPedidos', t => t.textContent);
  ok('Projeção de Pedidos mostra o pedido de hoje (Plano) e os projetados', /Pedido de hoje \(Plano de Compra\)/.test(proj) && /Projetado/.test(proj));
  // ---- Demanda: 3 sub-abas e exportações ----
  await page.click("button.tab:has-text('Demanda')");
  for (const modo of ['embarque', 'consumo', 'compra']) { await page.click(`.demanda-modo-btn[data-modo='${modo}']`); await page.waitForTimeout(150); }
  const dem = await page.evaluate(SAP => ({ emb: (window._demandaEmbarqueLinhas || []).find(l => l.sap === SAP.A)?.total, con: (window._demandaConsumoLinhas || []).find(l => l.sap === SAP.A)?.total, comp: calcularDemandaCompra().linhas.length, cad: loadCadastro().length }), SAP);
  ok('Demanda Embarque/Consumo do D-AIR = 8 × 400 = 3.200; Compra lista todo o Cadastro', dem.emb === 3200 && dem.con === 3200 && dem.comp === dem.cad, dem);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click("button:has-text('Exportar Demanda de Compra')")]);
  ok('Exportar Demanda de Compra baixa o Excel', /demanda_compra_/.test(dl.suggestedFilename()));
  // ---- Embarque ----
  await page.click("button.tab:has-text('Previsão de Embarque')");
  const emb = await page.evaluate(() => (window._embarqueRowsCache || []).length);
  ok('Previsão de Embarque com linhas', emb > 0, emb);
  // ---- Comparação com 2 snapshots ----
  await page.evaluate(SNAP => { const s = loadSnapshots(); s['2026-11-01'] = JSON.parse(JSON.stringify(s[SNAP])); saveSnapshots(s); recalcularSnapshot('2026-11-01', true); loadSnapshotIntoView(SNAP); }, SNAP);
  await page.click("button.tab:has-text('Comparação')");
  await page.evaluate(() => compararSnapshotsMulti());
  ok('Comparação de 2 snapshots roda', await page.evaluate(() => !!(window.comparacaoMultiCache && window.comparacaoMultiCache.keys.length === 2)));
  // ---- Hub sem ZMPOD/ZREC ----
  const hub = await page.evaluate(SNAP => { openReportHub(SNAP); const t = document.getElementById('hubTiles') || document.querySelector('#hubModalBg'); const txt = t.textContent; closeHubModal(); return txt; }, SNAP);
  ok('Hub de Relatórios sem ZMPOD/ZREC', !/ZMPOD|ZREC/.test(hub) && /ZMBL/.test(hub));
  // ---- importar .json da ferramenta local sem ZMPOD ----
  const imp = await page.evaluate(async (SNAP) => {
    const s = loadSnapshots()[SNAP];
    const raw = JSON.parse(JSON.stringify(s.raw)); delete raw.zmpod; delete raw.zrec;
    const data = { mesRef: '2026-11-22', generated_at: new Date().toISOString(), divergencia: [], raw };
    const file = new File([JSON.stringify(data)], '2026-11-22.json', { type: 'application/json' });
    const input = document.createElement('input'); input.type = 'file';
    Object.defineProperty(input, 'files', { value: [file] });
    importarSnapshotJson(input);
    await new Promise(r => setTimeout(r, 800));
    document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open'));
    return { tem: !!loadSnapshots()['2026-11-22'], msg: document.getElementById('importarSnapshotMsg').textContent };
  }, SNAP);
  ok('Importar .json sem ZMPOD/ZREC funciona', imp.tem, imp);
  ok('Nenhum erro de JavaScript', erros.length === 0, erros);
  fim();
  await browser.close();
})();
