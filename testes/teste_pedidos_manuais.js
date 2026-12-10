// Pedidos em trânsito manuais (sem ZMPOD/ZREC), recebimento, histórico, lead time real, modal preferido,
// Demanda de Compra = pedidos projetados. Pedido do usuário de 26/11/2026.
const { abrir, checker, SNAP, SAP } = require('./base');
const fs = require('fs');
(async () => {
  const { browser, page, erros } = await abrir({ hoje: '2026-11-26T12:00:00' });
  const { ok, fim } = checker();
  const mat = sap => page.evaluate(sap => { const m = CURRENT.materiais.find(x => String(x.sap) === sap); return { ja: m.ja_pedido, c: m.quanto_comprar_novo, on: m.on_order }; }, sap);

  // ---- upload / layout ----
  const slots = await page.$$eval('#uploadGrid .upload-slot', els => els.map(e => e.dataset.slot));
  ok('Upload sem ZMPOD e ZREC (só ZMBL, ZMQMV, ZMS5, Forecast)', JSON.stringify(slots) === JSON.stringify(['zmbl', 'zmqmv', 'zms5', 'forecast']), slots);
  const obrig = await page.evaluate(() => Object.keys(REPORT_DEFS).filter(s => !REPORT_DEFS[s].opcional));
  ok('Botão Processar exige só ZMBL, ZMQMV, ZMS5 e Forecast', JSON.stringify(obrig) === JSON.stringify(['zmbl', 'zmqmv', 'zms5', 'forecast']), obrig);
  const lay = await page.evaluate(() => ({
    transito: !!document.getElementById('tbodyPedidosRealizados'), histAntigo: !!document.getElementById('cardHistoricoChegadas'),
    enviados: !!document.getElementById('tbodyPedidosEnviados'), hist: !!document.getElementById('tbodyHistoricoRecebidos'),
    thPlano: Array.from(document.querySelectorAll('#tbody')[0].closest('table').querySelectorAll('thead th')).map(t => t.textContent.trim()),
  }));
  ok('Card "Pedidos em Trânsito" e histórico do ZMPOD removidos', !lay.transito && !lay.histAntigo);
  ok('Pedidos Enviados e Histórico de pedidos recebidos na tela', lay.enviados && lay.hist);
  ok('Plano de Compra sem a coluna "Em trânsito" (11 colunas)', lay.thPlano.length === 11 && !lay.thPlano.some(t => /Em trânsito/.test(t)), lay.thPlano);
  const a0 = await mat(SAP.A);
  ok('ZMPOD de snapshot antigo (5.000 GAL) não conta mais como em trânsito', a0.on === 0 && a0.c === 300, a0);

  // ---- registrar pedido pela tela ----
  await page.click("button.tab:has-text('Pedidos')");
  await page.click("button:has-text('+ Registrar pedido')");
  await page.selectOption('#rgSap', SAP.A);
  await page.fill('#rgQuantidade', '200');
  await page.selectOption('#rgModal', 'ocean');
  await page.fill('#rgDataPedido', '2026-11-10');
  const prev = await page.inputValue('#rgPrevisao');
  ok('Previsão de chegada sugerida = data do pedido + lead time (10/11 + 60 d = 09/01/27)', prev === '2027-01-09', prev);
  await page.selectOption('#rgModal', 'air');
  ok('Air Consol sugere + 30 d (10/12/26)', (await page.inputValue('#rgPrevisao')) === '2026-12-10');
  await page.selectOption('#rgModal', 'ocean');
  await page.fill('#rgPo', '4540099999');
  await page.click("#registrarPedidoModalBg button:has-text('Registrar')");
  await page.waitForTimeout(200);
  const env1 = await page.evaluate(() => gerarLinhasPedidosEnviados().map(l => ({ sap: String(l.sap), qty: l.qty, dp: l.dataPedido, eta: l.deliveryDate, po: l.poNumero, reg: l.registradoManual })));
  ok('Pedido registrado aparece em Pedidos Enviados com data do pedido, previsão e PO', env1.length === 1 && env1[0].sap === SAP.A && env1[0].qty === 200 && env1[0].dp.startsWith('2026-11-10') && env1[0].eta.startsWith('2027-01-09') && env1[0].po === '4540099999' && env1[0].reg, env1);
  const tr = await page.$eval('#tbodyPedidosEnviados', t => t.textContent);
  ok('Linha na tabela mostra data do pedido, PO e o ETA com os dias que faltam (V99: sem a coluna Status)', /10\/11\/2026/.test(tr) && /4540099999/.test(tr) && /\(\d+d\)/.test(tr), tr.slice(0, 200));
  const a1 = await mat(SAP.A);
  ok('Plano de Compra desconta o pedido registrado (− Pedidos enviados 200 → compra 300 − 200 = 100)', a1.ja === 200 && a1.c === 100, a1);

  // ---- estratégia: pedido enviado com data do pedido e chegada ----
  await page.evaluate(() => { const sel = document.getElementById('rgSap'); });
  await page.click("button:has-text('+ Registrar pedido')");
  await page.selectOption('#rgSap', SAP.A); await page.fill('#rgQuantidade', '50'); await page.selectOption('#rgModal', 'air'); await page.fill('#rgDataPedido', '2026-11-25');
  await page.click("#registrarPedidoModalBg button:has-text('Registrar')");
  await page.waitForTimeout(200);
  const est = await page.evaluate(sap => { const e = estrategiaPorCadastro(sap); return { pend: e.pendentes.map(p => ({ q: p.qty, dp: p.diaPedido, dia: p.dia, origem: p.origem })), svg: svgGraficoEstrategia(Object.assign(e, { ctx: 'ev' })) }; }, SAP.A);
  const pAir = est.pend.find(p => p.q === 50), pOc = est.pend.find(p => p.q === 200);
  ok('Estratégia: pedidos enviados em "andamento" com data do pedido (dia −10 e dia 5) e chegada', pOc && pOc.dp === -10 && pOc.dia === 50 && pAir && pAir.dp === 5 && pAir.dia === 35, est.pend);
  ok('Gráfico: ○ na data do pedido + tracejado até a chegada', (est.svg.match(/<circle /g) || []).length === 1 && /stroke-dasharray="3,3"/.test(est.svg));
  await page.evaluate(sap => abrirEstrategiaProduto(sap), SAP.A);
  await page.waitForTimeout(300);
  const tabAnd = await page.$eval('#evEstrategiaBody', b => b.textContent);
  ok('Tabela "Pedidos em andamento" com coluna Data do pedido (10/11/26 e 25/11/26)', /Data do pedido/.test(tabAnd) && /10\/11\/26/.test(tabAnd) && /25\/11\/26/.test(tabAnd));
  await page.screenshot({ path: require('./base').OUT + '/est_pedidos.png' });
  await page.evaluate(() => fecharEstrategiaModal());

  // ---- recebimento ----
  const ids = await page.evaluate(() => gerarLinhasPedidosEnviados().map(l => [l._id, l.qty]));
  const id200 = ids.find(x => x[1] === 200)[0];
  await page.evaluate(id => abrirRecebimentoPedidos([id]), id200);
  ok('"Confirmar recebimento" abre com a data de hoje', (await page.inputValue('#rcData')) === await page.evaluate(() => new Date().toISOString().slice(0, 10)));
  await page.fill('#rcData', '2026-11-25');
  await page.click("#recebimentoModalBg button:has-text('Confirmar recebimento')");
  await page.waitForTimeout(200);
  const st = await page.evaluate(id => loadPedidos().find(p => p._id === id), id200);
  ok('Pedido vai para "recebido" com a data informada', st.status === 'recebido' && st.dataRecebimento.startsWith('2026-11-25'), st);
  const a2 = await mat(SAP.A);
  ok('Recebido DEPOIS do snapshot (25/11 > 20/11) ainda conta como chegando (ZMBL do snapshot não tem): 200 + 50', a2.ja === 250, a2);
  const hist = await page.evaluate(() => linhasHistoricoRecebidos().map(h => ({ lt: h.ltReal, prev: h.ltPrevisto, at: h.atraso })));
  ok('Histórico: lead time real 15 d, previsto 60 d, atraso −45 d', hist.length === 1 && hist[0].lt === 15 && hist[0].prev === 60 && hist[0].at === -45, hist);
  ok('Pedido sai de Pedidos Enviados', !(await page.evaluate(id => gerarLinhasPedidosEnviados().some(l => l._id === id), id200)));
  await page.click(`#tbodyHistoricoRecebidos button:has-text('Desfazer')`);
  ok('↺ Desfazer volta para Pedidos Enviados', await page.evaluate(id => gerarLinhasPedidosEnviados().some(l => l._id === id), id200));
  await page.evaluate(id => { window._recebimentoIds = [id]; confirmarRecebimentoPedidos('2026-11-19'); }, id200);
  const a3 = await mat(SAP.A);
  ok('Recebido ATÉ a data do snapshot (19/11) já está no inventário: sai da conta (só os 50 do Air)', a3.ja === 50, a3);

  // ---- lead time histórico ----
  await page.evaluate(SAP => {
    const reg = (q, modal, dp, rec) => { abrirRegistrarPedido(); document.getElementById('rgSap').value = SAP.A; document.getElementById('rgQuantidade').value = q; document.getElementById('rgModal').value = modal;
      document.getElementById('rgDataPedido').value = dp; sugerirPrevisaoRegistro(); document.getElementById('rgRecebido').value = rec; return salvarRegistroPedido(); };
    reg(100, 'ocean', '2026-06-01', '2026-07-21'); // 50 d
    reg(100, 'ocean', '2026-08-01', '2026-10-10'); // 70 d
    reg(100, 'air', '2026-09-01', '2026-10-06');   // 35 d (Air)
    reg(100, 'ocean', '2025-01-01', '2025-03-01'); // mais de 12 meses: fora
  }, SAP);
  const lth = await page.evaluate(sap => leadTimeHistorico(sap), SAP.A);
  ok('Lead time real (12 meses): 4 pedidos, Ocean média (9+50+70)/3 = 43, Air 35; o de 2025 fica fora', lth.n === 4 && Math.round(lth.porModal.ocean.media) === 43 && lth.porModal.ocean.n === 3 && lth.porModal.air.media === 35, { n: lth.n, pm: lth.porModal });
  ok('Pedido registrado já recebido entra direto no histórico (não em Enviados)', (await page.evaluate(() => linhasHistoricoRecebidos().length)) === 5 && (await page.evaluate(() => gerarLinhasPedidosEnviados().length)) === 1);
  await page.evaluate(sap => abrirEstrategiaProduto(sap), SAP.A);
  await page.waitForTimeout(300);
  const kpi = await page.$eval('#evEstrategiaBody', b => b.textContent);
  ok('Estratégia mostra "Lead time real médio (12 meses)" com média por modal', /Lead time real médio \(12 meses\)/.test(kpi) && /Ocean 43 d \(3\)/.test(kpi) && /Air Consol 35 d \(1\)/.test(kpi), kpi.slice(0, 600));
  await page.click("#evEstrategiaBody a:has-text('usar 43 d')");
  ok('"usar 43 d" põe 43 no Lead time (simulação)', (await page.inputValue('#evLeadtime')) === '43' && (await page.evaluate(() => window._estrategiaAtual.LT)) === 43);
  await page.fill('#evLeadtime', '60'); await page.dispatchEvent('#evLeadtime', 'input');

  // ---- modal preferido ----
  await page.selectOption('#evModalPreferido', 'air');
  const ea = await page.evaluate(() => { const e = window._estrategiaAtual; return { mp: e.modalPrincipal, lt: e.LT, mods: [...new Set(e.pedidosProjetados.map(p => p.modal))], cards: e.opcoesModal.map(o => o.modal) }; });
  ok('Modal preferido Air Consol: principal = Air, lead time 30 d, pedidos projetados por Air', ea.mp === 'air' && ea.lt === 30 && ea.mods.length === 1 && ea.mods[0] === 'air' && ea.cards.join() === 'air', ea);
  await page.selectOption('#evModalPreferido', 'local');
  ok('Modal preferido Local: projetados por Local', await page.evaluate(() => window._estrategiaAtual.pedidosProjetados.every(p => p.modal === 'local') && window._estrategiaAtual.LT === 60));
  await page.selectOption('#evModalPreferido', 'air');
  await page.click("button:has-text('Salvar parâmetros no Cadastro')");
  await page.waitForTimeout(300);
  ok('"Salvar parâmetros" grava modalPreferido = air no Cadastro', await page.evaluate(sap => loadCadastro().find(p => p.sap === sap).modalPreferido === 'air', SAP.A));
  await page.evaluate(() => fecharEstrategiaModal());
  await page.evaluate(() => { sincronizarPedidosSugeridos(); renderPedidosTab(); });
  const sug = await page.evaluate(SAP => loadPedidos().filter(p => p.origem === 'plano' && p.status === 'a_realizar').map(p => [String(p.sap), p.modal]), SAP);
  ok('Sugestão do Plano usa o modal preferido (D-AIR → Air Consol; WG-17 sem preferência → Ocean)', sug.find(x => x[0] === SAP.A)?.[1] === 'air' && sug.find(x => x[0] === SAP.B)?.[1] === 'ocean', sug);
  ok('Editar produto (Cadastro) abre com o modal preferido salvo', await page.evaluate(sap => { abrirModalProduto(sap); const v = document.getElementById('pmModalPreferido').value; closeProdutoModal(); return v === 'air'; }, SAP.A));

  // ---- Demanda de Compra = pedidos projetados ----
  await page.click("button.tab:has-text('Demanda')");
  await page.click(".demanda-modo-btn[data-modo='compra']");
  await page.waitForTimeout(300);
  const dc = await page.evaluate(() => {
    const d = calcularDemandaCompra();
    let iguais = true, n = 0;
    produtosCompraveis().forEach(p => {
      const esp = linhasProjecaoPedidos(estrategiaPorCadastro(p.sap)).filter(x => x.qty > 0).map(x => fmtDataCurta(new Date(x.data)) + '|' + x.qty + '|' + x.modal + '|' + x.tipo).join(',');
      const got = d.pedidos.filter(x => String(x.sap) === String(p.sap)).map(x => fmtDataCurta(new Date(x.data)) + '|' + x.qty + '|' + x.modal + '|' + x.tipo).join(',');
      if (esp !== got) iguais = false; n += got ? got.split(',').length : 0;
    });
    return { iguais, n, total: d.pedidos.length, tipos: [...new Set(d.pedidos.map(x => x.tipo))] };
  });
  ok('Demanda de Compra = lista de pedidos da Estratégia (enviado do mês / pedido de hoje / projetados)', dc.iguais && dc.n === dc.total && dc.total > 0 && dc.tipos.includes('Pedido enviado') && dc.tipos.includes('Projetado'), dc);

  // ---- exportações ----
  await page.click("button.tab:has-text('Pedidos')");
  const [d1] = await Promise.all([page.waitForEvent('download'), page.click("button:has-text('⬇ Exportar Excel') >> nth=0")]);
  const x1 = fs.readFileSync(await d1.path(), 'utf8');
  ok('Excel de Pedidos Enviados com Data do Pedido e PO', /Data do Pedido/.test(x1) && />PO</.test(x1) && /25\/11\/2026/.test(x1));
  const [d2] = await Promise.all([page.waitForEvent('download'), page.click("#cardHistoricoRecebidos button:has-text('Exportar Excel')")]);
  const x2 = fs.readFileSync(await d2.path(), 'utf8');
  ok('Excel do histórico com lead time real', /Lead time real/.test(x2) && /x:num="70"/.test(x2));
  await page.evaluate(() => document.getElementById('cardHistoricoRecebidos').scrollIntoView());
  await page.screenshot({ path: require('./base').OUT + '/pedidos_tab.png', fullPage: false });
  ok('Nenhum erro de JavaScript', erros.length === 0, erros);
  fim();
  await browser.close();
})();
