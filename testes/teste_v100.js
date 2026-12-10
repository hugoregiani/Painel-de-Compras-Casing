// V100 (08/12/2026): Estratégia com o ESTOQUE TOTAL (depósito + sondas) como linha principal — cai só com o consumo real
// das operações (na data de cada uma) e sobe com as chegadas; os pedidos continuam decididos pelo depósito × embarque.
const { abrir, checker, SNAP, SAP, OUT } = require('./base');
const path = require('path');
(async () => {
  const { browser, page, erros } = await abrir({ hoje: '2026-11-22T12:00:00' });
  const { ok, fim } = checker();
  ok('Versão no topo e no título; V1 (Casing) no histórico', await page.evaluate(() => document.title.includes(APP_VERSAO) && APP_HISTORICO.some(h => h.v === 'V1')));
  const r = await page.evaluate(({ SAP, SNAP }) => {
    localStorage.setItem('casing_periodo_ocioso_v1', '180'); localStorage.setItem('casing_periodo_embarque_v1', '0');
    const s = loadSnapshots(); s[SNAP].raw.darPorSonda = { rigs: ['NS-38', 'NS-99'], data: { [SAP.A]: { 'NS-38': 600, 'NS-99': 250 } } }; saveSnapshots(s);
    recalcularSnapshot(SNAP, true); loadSnapshotIntoView(SNAP);
    const e = estrategiaPorCadastro(SAP.A);
    const soma = a => a.reduce((x, y) => x + y, 0);
    const chegadas = soma(e.pedidosProjetados.map(p => p.qty)) + soma(e.aceitos.map(p => p.qty)) + e.totalAndamento;
    const d1512 = diaIndexEstrategia(e.asOf, new Date(Date.UTC(2026, 11, 15)));
    const projetadosAntes = e.pedidosProjetados.map(p => p.dia + ':' + p.qty).join(',');
    return { ini: e.emMaos + e.estoqueSondasInicial, t0: e.estoqueTotal[0], cons0: e.consumoDia[0],
      fim: e.estoqueTotal[e.H - 1], balanco: e.emMaos + e.estoqueSondasInicial + chegadas - soma(e.consumoDia),
      consOp: e.consumoDia[d1512], dLib: e.diaLiberaOcioso,
      saltoLib: e.estoqueTotal[e.diaLiberaOcioso] - e.estoqueTotal[e.diaLiberaOcioso - 1] + e.consumoDia[e.diaLiberaOcioso],
      depo: e.com[0], sond: e.estoqueSondas[0], projetadosAntes,
      somaOk: e.estoqueTotal.every((v, i) => Math.abs(v - (e.com[i] + e.estoqueSondas[i])) < 0.01 || e.estoqueSondas[i] === 0) };
  }, { SAP, SNAP });
  ok('Estoque total começa com depósito + sondas (1.000 + 850 = 1.850)', r.ini === 1850 && Math.abs(r.t0 - (1850 - r.cons0)) < 0.01, r);
  ok('Consumo baixa o total na DATA da operação (15/12: 400)', Math.abs(r.consOp - 400) < 0.01, r);
  ok('Ocioso liberado não muda o total (só passa da sonda para o depósito)', Math.abs(r.saltoLib) < 0.01, r);
  ok('Balanço: total final = inicial + chegadas − consumo', Math.abs(r.fim - r.balanco) < 0.01, r);
  ok('Total = depósito + sondas em todos os dias', r.somaOk, r);
  ok('Pedidos continuam pela demanda de embarque no depósito (projeta pedidos)', r.projetadosAntes.length > 0, r);
  await page.evaluate(sap => abrirEstrategiaProduto(sap), SAP.A); await page.waitForTimeout(500);
  const t = await page.evaluate(() => { const b = document.getElementById('evEstrategiaBody'); return { kpi: /Estoque total hoje\s*1\.850/.test(b.textContent), leg: /Estoque total — almoxarifado \+ sondas/.test(b.textContent) && /Estoque no almoxarifado \(atende os embarques/.test(b.textContent), linha: !!b.querySelector('polyline[stroke-width="2.4"]') }; });
  ok('Tela: KPI "Estoque total hoje 1.850", legenda e linha principal do total', t.kpi && t.leg && t.linha, t);
  await page.screenshot({ path: path.join(OUT, 'v100_estrategia.png') });
  ok('Sem erros de JavaScript', erros.length === 0, erros);
  const tudo = fim(); await browser.close(); process.exit(tudo ? 0 : 1);
})();
