// V104 (09/12/2026): sem média depois do 6º mês — Plano de Compra com 12 meses de operações reais; Estratégia e Indicadores
// com TODAS as operações reais lançadas (inclusive além de 12 meses, ex.: até dez/2027), horizonte até a última operação.
const { abrir, checker, SNAP, SAP, OUT } = require('./base');
const path = require('path');
(async () => {
  const { browser, page, erros } = await abrir({ hoje: '2026-11-22T12:00:00' });
  const { ok, fim } = checker();
  ok('Versão no topo e no título; V1 (Casing) no histórico', await page.evaluate(() => document.title.includes(APP_VERSAO) && APP_HISTORICO.some(h => h.v === 'V1')));

  // Operações extras do produto A (D-AIR) em ago, set e out/2027 (meses 10–12 da janela) e em nov e dez/2027 (além de 12 meses).
  const r = await page.evaluate(({ SAP, SNAP }) => {
    localStorage.setItem('casing_periodo_embarque_v1', '0'); localStorage.setItem('casing_periodo_ocioso_v1', '90');
    const s = loadSnapshots(); const ops = JSON.parse(JSON.stringify(s[SNAP].raw.operacoes)); s[SNAP].raw.operacoes = ops; // objeto novo (o cache das operações é por objeto)
    let col = Math.max(...ops.jobs.map(j => j.col)) + 1;
    const extra = [['2027-08-15', 100], ['2027-09-15', 900], ['2027-10-15', 50], ['2027-11-15', 700], ['2027-12-15', 800]];
    extra.forEach(([dt, q], i) => { ops.jobs.push({ col, sonda: 'NS-38', poco: 'X' + i, operacao: 'Extra' + i, data: dt + 'T00:00:00.000Z', mes: Number(dt.slice(5, 7)), contingencia: false, risco: 0, status: 'Previsto' }); ops.matrix[SAP.A][col] = q; col++; });
    ops.matrizBruta = JSON.parse(JSON.stringify(ops.matrix));
    const c = loadCadastro(); const a = c.find(p => p.sap === SAP.A); a.leadtime = 300; a.safety = 500; saveCadastro(c);
    saveSnapshots(s); recalcularSnapshot(SNAP, true); loadSnapshotIntoView(SNAP);
    const m = CURRENT.materiais.find(x => x.sap === SAP.A);
    const e = estrategiaPorCadastro(SAP.A);
    const dia = iso => diaIndexEstrategia(e.asOf, new Date(iso));
    const soma = arr => arr.reduce((x, y) => x + y, 0);
    const chegadas = soma(e.pedidosProjetados.map(p => p.qty)) + soma(e.aceitos.map(p => p.qty)) + e.totalAndamento;
    const I = calcularIndicadoresInventario({});
    const pI = I.porProd[SAP.A];
    return {
      nMeses: Object.keys(m.consumo_mensal).length, horiz: mesRefToHorizon(SNAP).join(','),
      set27: m.consumo_mensal[9], ago27: m.consumo_mensal[8], out27: m.consumo_mensal[10], nov: m.consumo_mensal[11], total: m.total_consumo,
      H: e.H, esperadoH: diaIndexEstrategia(e.asOf, new Date(Date.UTC(2027, 11, 31))) + 1,
      consSet: e.consumoDia[dia('2027-09-15')], consDez: e.consumoDia[dia('2027-12-15')], consDiaSemOp: e.consumoDia[dia('2027-09-20')],
      ppFim: e.pontoPedido[e.H - 1], demFim: e.demanda[e.H - 1], safety: e.safety,
      balanco: Math.abs(e.emMaos + e.estoqueSondasInicial + chegadas - soma(e.consumoDia) - e.estoqueTotal[e.H - 1]),
      ultimaChegada: e.pedidosProjetados.length ? e.pedidosProjetados[e.pedidosProjetados.length - 1].chegadaDia : null,
      minDepFim: Math.min(...e.com.slice(e.pedidosProjetados.length ? e.pedidosProjetados[0].chegadaDia : 0)),
      indSet: pI.cons[dia('2027-09-15')], indSemOp: pI.cons[dia('2027-09-20')], indH: I.H,
      compra: m.quanto_comprar_novo, disponivel: m.disponivel,
    };
  }, { SAP, SNAP });
  ok('Plano de Compra com 12 meses (nov/26 a out/27)', r.nMeses === 12 && r.horiz === '11,12,1,2,3,4,5,6,7,8,9,10', r);
  ok('Plano: meses 10–12 da janela com as operações reais (ago 100, set 900, out 50)', r.ago27 === 100 && r.set27 === 900 && r.out27 === 50, r);
  ok('Plano: operações de nov e dez/2027 (fora dos 12 meses) não entram no mês de nov/26', r.nov === 0 && r.total === 8 * 400 + 1050, r);
  ok('Plano: lead time de 300 d (20/11/26 → 16/09/27) usa as operações reais de nov/26 a set/27 (sem média): consumo − out/27 + mínimo − disponível', Math.abs(r.compra - Math.max(0, r.total - r.out27 + 500 - r.disponivel)) < 1, r);
  ok('Estratégia: horizonte vai até a última operação lançada (31/12/2027)', r.H === r.esperadoH && r.H > 365, r);
  ok('Estratégia: consumo real na data da operação (set/27 900; dez/27 800), sem média nos outros dias', r.consSet === 900 && r.consDez === 800 && r.consDiaSemOp === 0, r);
  ok('Estratégia: ponto de pedido no fim = mínimo + demanda do último dia (sem demanda inventada depois da última operação)', Math.abs(r.ppFim - r.safety - r.demFim) < 0.01, r);
  ok('Estratégia: balanço fecha (inicial + chegadas − consumo = final)', r.balanco < 0.01, r);
  ok('Estratégia: depósito ≥ mínimo da 1ª chegada projetada até o fim', r.minDepFim >= r.safety - 0.5, r);
  ok('Indicadores: consumo real na data (set/27 900), zero nos dias sem operação', r.indSet === 900 && r.indSemOp === 0, r);

  await page.evaluate(sap => abrirEstrategiaProduto(sap), SAP.A); await page.waitForTimeout(500);
  const t = await page.evaluate(() => { const b = document.getElementById('evEstrategiaBody'); const sub = document.getElementById('evEstrategiaSub') || document.querySelector('#estrategiaModalBg .modal-sub, #estrategiaModalBg [id$="Sub"]');
    const txt = document.getElementById('estrategiaModalBg').textContent;
    return { ate: /até 31\/12\/27/.test(txt), semMedia: /sem média/.test(txt), mes: /Dez\/27/.test(b.textContent) }; });
  ok('Tela da Estratégia: "até 31/12/27", "sem média" e eixo até Dez/27', t.ate && t.semMedia && t.mes, t);
  await page.screenshot({ path: path.join(OUT, 'v104_estrategia.png') });
  await page.evaluate(() => fecharEstrategiaModal()); await page.click("button.tab:has-text('Plano de Compra')"); await page.waitForTimeout(400);
  const p = await page.evaluate(() => { const th = Array.from(document.querySelectorAll('th')).some(x => /Consumo \(12 meses\)/.test(x.textContent)); const barras = document.querySelector('.months-spark'); return { th, n: barras ? barras.children.length : 0 }; });
  ok('Plano: coluna "Consumo (12 meses)" e 12 barrinhas', p.th && p.n === 12, p);
  await page.screenshot({ path: path.join(OUT, 'v104_plano.png') });
  // Necessidade a bordo vencida (operação 5 dias depois do snapshot, Período de Embarque 30 d → 26/10, antes do mês do snapshot):
  // tem que cair no mês do snapshot (nov/26), não em "out/27" (bug real: o mês 1-12 "10" era lido como out/27).
  const v = await page.evaluate(({ SAP, SNAP }) => {
    localStorage.setItem('casing_periodo_embarque_v1', '30');
    const s = loadSnapshots(); const ops = JSON.parse(JSON.stringify(s[SNAP].raw.operacoes)); s[SNAP].raw.operacoes = ops;
    const col = Math.max(...ops.jobs.map(j => j.col)) + 1;
    ops.jobs.push({ col, sonda: 'NS-38', poco: 'V', operacao: 'Vencida', data: '2026-11-25T00:00:00.000Z', mes: 11, contingencia: false, risco: 0, status: 'Previsto' });
    ops.matrix[SAP.D] = { [col]: 77 }; ops.matrizBruta = JSON.parse(JSON.stringify(ops.matrix));
    saveSnapshots(s); recalcularSnapshot(SNAP, true); loadSnapshotIntoView(SNAP);
    const m = CURRENT.materiais.find(x => x.sap === SAP.D);
    const pe = calcularLinhasPrevisaoEmbarque().linhas.filter(l => l.sap === SAP.D && l.embarque > 0);
    return { nov: m.consumo_mensal[11], out: m.consumo_mensal[10], meses: pe.map(l => l.mes), emb: pe.reduce((t, l) => t + l.embarque, 0), helper: mesNecessidadeBordo({ data: '2026-11-25T00:00:00.000Z', mes: 11 }, 30, 11) };
  }, { SAP, SNAP });
  ok('Necessidade vencida cai no mês do snapshot: Plano nov/26 = 77, out/27 = 0', v.nov === 77 && v.out === 0 && v.helper === 11, v);
  ok('Previsão de Embarque: o embarque da operação vencida fica em nov/26 (não em out/27)', v.meses.length > 0 && v.meses.every(x => x === 11) && v.emb === 77, v);
  ok('Sem erros de JavaScript', erros.length === 0, erros);
  const tudo = fim(); await browser.close(); process.exit(tudo ? 0 : 1);
})();
