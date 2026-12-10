// V103 (09/12/2026): Estratégia — (1) estoque total nunca abaixo do depósito (estoque a bordo ≥ 0; do 7º mês em diante o
// depósito embarca a média do consumo); (2) último pedido com a janela cortada pelo fim dos 12 meses (depósito ≥ mínimo até
// o fim); (3) Fabricação Interna: fabricações projetadas na LBP (lead time 0) + solicitadas na LBP, e a química base baixa
// o estoque nas datas das fabricações (÷ rendimento).
const { abrir, checker, SNAP, SAP, OUT } = require('./base');
const path = require('path');
(async () => {
  const { browser, page, erros } = await abrir({ hoje: '2026-11-22T12:00:00' });
  const { ok, fim } = checker();
  ok('Versão no topo e no título; V1 (Casing) no histórico', await page.evaluate(() => document.title.includes(APP_VERSAO) && APP_HISTORICO.some(h => h.v === 'V1')));

  // ---- (1) e (2): produto comprado com estoque nas sondas e sobras liberadas
  const r = await page.evaluate(({ SAP, SNAP }) => {
    localStorage.setItem('casing_periodo_ocioso_v1', '90'); localStorage.setItem('casing_periodo_embarque_v1', '30');
    const s = loadSnapshots(); s[SNAP].raw.darPorSonda = { rigs: ['NS-38', 'NS-99'], data: { [SAP.A]: { 'NS-38': 600, 'NS-99': 250 } } }; saveSnapshots(s);
    const c = loadCadastro(); const a = c.find(p => p.sap === SAP.A); a.leadtime = 90; a.safety = 500; a.backup = true; saveCadastro(c);
    recalcularSnapshot(SNAP, true); loadSnapshotIntoView(SNAP);
    const e = estrategiaPorCadastro(SAP.A);
    const aBordo = e.estoqueTotal.map((t, i) => t - e.com[i]);
    const primeira = e.pedidosProjetados.length ? e.pedidosProjetados[0].chegadaDia : e.H;
    let minDep = Infinity; for (let i = primeira; i < e.H; i++) minDep = Math.min(minDep, e.com[i]);
    const ultimo = e.pedidosProjetados[e.pedidosProjetados.length - 1];
    const devForaJanela = (e.devolucoes || []).some(d => d.data.getUTCFullYear() * 12 + d.data.getUTCMonth() - (e.asOf.getUTCFullYear() * 12 + e.asOf.getUTCMonth()) >= 6);
    return { minABordo: Math.min(...aBordo), minTotalDepois: Math.min(...e.estoqueTotal.slice(primeira)), minDep, safety: e.safety,
      dem300: e.demanda[300], cons300: e.consumoDia[300], ultimoChega: ultimo ? ultimo.chegadaDia : null, limiteAntigo: e.H - e.cobertura - e.LT,
      fimDep: e.com[e.H - 1], devForaJanela, nProj: e.pedidosProjetados.length };
  }, { SAP, SNAP });
  ok('Estoque a bordo (total − depósito) nunca negativo — o total não fica abaixo do depósito', r.minABordo > -0.01, r);
  ok('Depois da última operação (dia 300): sem demanda nem consumo inventados (V104: operações reais, sem média)', r.dem300 === 0 && r.cons300 === 0, r);
  ok('Pedidos projetados até cobrir a última operação; depósito termina ≥ mínimo', r.nProj > 0 && r.fimDep >= r.safety - 0.5, r);
  ok('Depósito ≥ mínimo da 1ª chegada projetada até o fim; total ≥ mínimo', r.minDep >= r.safety - 0.5 && r.minTotalDepois >= r.safety - 0.5 && r.fimDep >= r.safety - 0.5, r);
  ok('Sobras liberadas de todas as operações reais, inclusive depois do 6º mês (V104)', r.devForaJanela, r);

  // ---- (3) Fabricação Interna: HALAD-413 LIQ (FI) ← HALAD-413 (BASE), rendimento 0,5 (1 base rende 0,5 final)
  const f = await page.evaluate(({ SAP, SNAP }) => {
    const c = loadCadastro();
    if (!c.some(p => p.sap === SAP.BASE)) c.push({ sap: SAP.BASE, nome: 'HALAD-413', unidade: 'LB', leadtime: 30, safety: 0, baroid: false, backup: false, fabricacaoInterna: false, coberturaPedidoDias: 30 });
    const fi = c.find(p => p.sap === SAP.FI); fi.safety = 100; fi.coberturaPedidoDias = 30; fi.leadtime = 45; saveCadastro(c);
    localStorage.setItem('casing_lbp_v1', JSON.stringify([{ _id: 'l1', tipo: 'liquido', sapBase: SAP.BASE, quimicaBase: 'HALAD-413', unBase: 'LB', sapFinal: SAP.FI, produtoFinal: 'HALAD-413 LIQ', unFinal: 'GAL', rendimento: 0.5 }]));
    // solicitação de fabricação na LBP depois do snapshot (21/11) e uma antiga (antes do snapshot — não conta)
    localStorage.setItem('casing_lbp_solicitacoes_v1', JSON.stringify([
      { _id: 's1', produto: 'HALAD-413 LIQ', volume: 80, unidade: 'GAL', lote: '901', criadoEm: '2026-11-21T10:00:00.000Z' },
      { _id: 's0', produto: 'HALAD-413 LIQ', volume: 999, unidade: 'GAL', lote: '900', criadoEm: '2026-11-10T10:00:00.000Z' }]));
    const s = loadSnapshots(); const ops = s[SNAP].raw.operacoes;
    ops.matrix[SAP.FI] = {}; ops.jobs.forEach(j => { ops.matrix[SAP.FI][j.col] = 150; }); ops.matrizBruta = JSON.parse(JSON.stringify(ops.matrix));
    saveSnapshots(s); recalcularSnapshot(SNAP, true); loadSnapshotIntoView(SNAP);
    const e = estrategiaPorCadastro(SAP.FI), b = estrategiaPorCadastro(SAP.BASE);
    const fabs = e.pedidosProjetados.filter(p => p.modal === 'fab');
    let minDep = Infinity; const ini = fabs.length ? fabs[0].chegadaDia : e.H; for (let i = ini; i < e.H; i++) minDep = Math.min(minDep, e.com[i]);
    const solic = e.pendentes.filter(p => p.modal === 'fab');
    const esperadoBase = fabs.reduce((t, p) => t + p.qty, 0) / 0.5 + solic.reduce((t, p) => t + p.qty, 0) / 0.5;
    const somaBase = b.fabricacoesBase.reduce((t, x) => t + x.qtyBase, 0);
    const diaFab = fabs.length ? fabs[0].chegadaDia : -1;
    const demNoDia = diaFab >= 0 ? b.demanda[diaFab] : 0, consNoDia = diaFab >= 0 ? b.consumoDia[diaFab] : 0;
    const qBaseDia = b.fabricacoesBase.filter(x => x.dia === diaFab).reduce((t, x) => t + x.qtyBase, 0);
    const linhas = linhasProjecaoPedidos(e).map(l => l.tipo);
    const compraveis = produtosCompraveis().map(p => String(p.sap));
    return { modal: e.modalPrincipal, LT: e.LT, nFabs: fabs.length, leadZero: fabs.every(p => p.chegadaDia === p.dia), minDep, safety: e.safety,
      nSolic: solic.length, qSolic: solic.map(p => p.qty), diaSolic: solic.map(p => p.dia),
      nBase: b.fabricacoesBase.length, somaBase, esperadoBase, demNoDia, consNoDia, qBaseDia,
      linhas, fiCompravel: compraveis.includes(SAP.FI), baseProj: b.pedidosProjetados.length };
  }, { SAP, SNAP });
  ok('Fabricação Interna: modal Fabricação (LBP) com lead time 0', f.modal === 'fab' && f.LT === 0, f);
  ok('Fabricações projetadas na data da necessidade (lead time 0)', f.nFabs > 0 && f.leadZero, f);
  ok('Depósito do produto fabricado ≥ mínimo a partir da 1ª fabricação', f.minDep >= f.safety - 0.5, f);
  ok('Fabricação solicitada na LBP depois do snapshot entra (80 GAL); a de antes do snapshot não', f.nSolic === 1 && f.qSolic[0] === 80 && f.diaSolic[0] === 1, f);
  ok('Química base: uma baixa por fabricação, ÷ rendimento (soma = fabricações ÷ 0,5)', f.nBase === f.nFabs + f.nSolic && Math.abs(f.somaBase - f.esperadoBase) < 0.05, f);
  ok('Química base: demanda do depósito e consumo incluem a fabricação no próprio dia', f.qBaseDia > 0 && f.demNoDia >= f.qBaseDia - 0.01 && f.consNoDia >= f.qBaseDia - 0.01, f);
  ok('Lista de pedidos do produto fabricado = fabricações (solicitada + projetadas); não é comprável', f.linhas.includes('Montagem solicitada (Shop)') && f.linhas.includes('Montagem projetada') && !f.fiCompravel, f);
  ok('A química base projeta pedidos de compra para cobrir as fabricações', f.baseProj > 0, f);

  // ---- Tela
  await page.evaluate(sap => abrirEstrategiaProduto(sap), SAP.FI); await page.waitForTimeout(500);
  const t1 = await page.evaluate(() => { const b = document.getElementById('evEstrategiaBody'); return { leg: /Montagem projetada \(Shop\)/.test(b.textContent), alerta: /projeta as montagens no Shop/.test(b.textContent), titulo: /Montagens — solicitadas e projetadas/.test(b.textContent), legSem: /Estoque total só com os pedidos já feitos \(sem os projetados\)/.test(b.textContent), setaMarrom: !!b.querySelector('path[fill="#8c564b"]') }; });
  ok('Tela do produto fabricado: legenda, aviso, lista de fabricações e ▲ marrom', t1.leg && t1.alerta && t1.titulo && t1.setaMarrom, t1);
  ok('Legenda renomeada: "Estoque total só com os pedidos já feitos (sem os projetados)"', t1.legSem, t1);
  await page.screenshot({ path: path.join(OUT, 'v103_fabricado.png') });
  await page.evaluate(sap => abrirEstrategiaProduto(sap), SAP.BASE); await page.waitForTimeout(500);
  const t2 = await page.evaluate(() => { const b = document.getElementById('evEstrategiaBody'); return { tabela: /Montagens que consomem este componente/.test(b.textContent), linhas: b.querySelectorAll('table')[2] ? b.querySelectorAll('table')[2].querySelectorAll('tbody tr').length : 0, marca: !!b.querySelector('path[fill="#8c564b"]') }; });
  ok('Tela da química base: tabela das fabricações e ▼ marrom no gráfico', t2.tabela && t2.linhas === f.nBase && t2.marca, t2);
  await page.screenshot({ path: path.join(OUT, 'v103_base.png') });
  const t3 = await page.evaluate(() => { i18nSetLang('en'); const b = document.getElementById('evEstrategiaBody'); const r = /Assemblies that use this component/.test(b.textContent); i18nSetLang('pt'); return r; });
  ok('Tradução (en) dos textos novos', t3);
  ok('Sem erros de JavaScript', erros.length === 0, erros);
  const tudo = fim(); await browser.close(); process.exit(tudo ? 0 : 1);
})();
