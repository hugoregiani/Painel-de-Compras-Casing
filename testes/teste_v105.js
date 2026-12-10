// V105 (10/12/2026): estoque a bordo da sonda — retido × ocioso pela cadeia de operações (firme OU contingência), com a conta da
// ociosidade recomeçando na data de cada operação; fica a bordo só o necessário (opção 2, igual à Estratégia). Contingência continua
// fora do consumo. Mesma regra no Plano de Compra, na Estratégia e na Previsão de Embarque.
const { abrir, checker, SNAP, SAP, OUT } = require('./base');
const path = require('path');
(async () => {
  const { browser, page, erros } = await abrir({ hoje: '2026-11-22T12:00:00' });
  const { ok, fim } = checker();
  ok('Versão no topo e no título; V1 (Casing) no histórico', await page.evaluate(() => document.title.includes(APP_VERSAO) && APP_HISTORICO.some(h => h.v === 'V1')));

  // Cenário 1 — D-AIR (A) só com contingência (400 por operação, todo mês) na NS-38, 600 a bordo, ociosidade 60 d, embarque 30 d
  const r1 = await page.evaluate(({ SAP, SNAP }) => {
    localStorage.setItem('casing_periodo_ocioso_v1', '60'); localStorage.setItem('casing_periodo_embarque_v1', '30');
    const s = loadSnapshots(); const ops = JSON.parse(JSON.stringify(s[SNAP].raw.operacoes)); s[SNAP].raw.operacoes = ops;
    ops.cenarios = {}; ops.cenarios[SAP.A] = {};
    ops.jobs.forEach(j => { if (ops.matrix[SAP.A][j.col]) ops.cenarios[SAP.A][j.col] = { f: 0, c: 400 }; });
    s[SNAP].raw.darPorSonda = { rigs: ['NS-38'], data: { [SAP.A]: { 'NS-38': 600 } } };
    saveSnapshots(s); recalcularSnapshot(SNAP, true); loadSnapshotIntoView(SNAP);
    const m = CURRENT.materiais.find(x => x.sap === SAP.A);
    const so = sondasEstrategia(SAP.A, SNAP);
    const pe = calcularLinhasPrevisaoEmbarque().linhas.filter(l => l.sap === SAP.A);
    const ultimaOp = Math.max(...ops.jobs.filter(j => ops.matrix[SAP.A][j.col]).map(j => new Date(j.data).getTime()));
    const lib = so.devolucoes.find(d => d.ociosidade);
    return { ocioso: m.idle_total, alocado: m.active_total, consumo: m.total_consumo, aBordo: so.aBordo, ociosoE: so.ocioso,
      embarqueTab: pe.reduce((t, l) => t + l.embarque, 0), saldoIni: pe.length ? pe[0].saldoInicial : null,
      lib: lib ? { qty: lib.qty, data: lib.data.toISOString().slice(0, 10) } : null, esperadoLib: new Date(ultimaOp + 60 * 86400000).toISOString().slice(0, 10) };
  }, { SAP, SNAP });
  ok('Só contingência: Plano deixa 400 a bordo (alocado) e 200 ocioso (antes: 600 ocioso)', r1.alocado === 400 && r1.ocioso === 200, r1);
  ok('Só contingência: continua fora do consumo (consumo 0)', r1.consumo === 0, r1);
  ok('Plano = Estratégia (a bordo 400 / ocioso 200)', r1.aBordo === 400 && r1.ociosoE === 200, r1);
  ok('Previsão de Embarque: saldo inicial = 400 retidos; nenhum embarque (a contingência não consome)', r1.saldoIni === 400 && r1.embarqueTab === 0, r1);
  ok('Sobra liberada na data da última operação + Período de Ociosidade', r1.lib && r1.lib.qty === 400 && r1.lib.data === r1.esperadoLib, r1);

  // Cenário 2 — BOOST (D), 500 a bordo da NS-38: contingência 300 em 10/12/26, firme 100 em 20/01/27 (dentro de 60 d da anterior),
  // firme 200 em 15/06/27 (fora: necessidade 16/05 > 20/01 + 60 d). Cadeia = as 2 primeiras: retido 300, ocioso 200; sobra 200 liberada
  // em 21/03/27 (20/01 + 60); a operação de junho pede embarque de 200.
  const r2 = await page.evaluate(({ SAP, SNAP }) => {
    const s = loadSnapshots(); const ops = JSON.parse(JSON.stringify(s[SNAP].raw.operacoes)); s[SNAP].raw.operacoes = ops;
    let col = Math.max(...ops.jobs.map(j => j.col)) + 1; ops.matrix[SAP.D] = {}; ops.cenarios = ops.cenarios || {}; ops.cenarios[SAP.D] = {};
    [['2026-12-10', 0, 300], ['2027-01-20', 100, 0], ['2027-06-15', 200, 0]].forEach(([dt, f, c], i) => {
      ops.jobs.push({ col, sonda: 'NS-38', poco: 'D' + i, operacao: 'D' + i, data: dt + 'T00:00:00.000Z', mes: Number(dt.slice(5, 7)), contingencia: false, risco: 0, status: 'Previsto' });
      ops.matrix[SAP.D][col] = Math.max(f, c); ops.cenarios[SAP.D][col] = { f, c }; col++;
    });
    ops.matrizBruta = JSON.parse(JSON.stringify(ops.matrix));
    s[SNAP].raw.darPorSonda.data[SAP.D] = { 'NS-38': 500 };
    saveSnapshots(s); recalcularSnapshot(SNAP, true); loadSnapshotIntoView(SNAP);
    const m = CURRENT.materiais.find(x => x.sap === SAP.D);
    const so = sondasEstrategia(SAP.D, SNAP);
    const pe = calcularLinhasPrevisaoEmbarque().linhas.filter(l => l.sap === SAP.D);
    const lib = so.devolucoes.find(d => d.ociosidade);
    const e = estrategiaPorCadastro(SAP.D);
    return { alocado: m.active_total, ocioso: m.idle_total, consumo: m.total_consumo, aBordo: so.aBordo, ociosoE: so.ocioso,
      lib: lib ? { qty: lib.qty, data: lib.data.toISOString().slice(0, 10) } : null,
      embMai: pe.filter(l => l.mes === 5).reduce((t, l) => t + l.embarque, 0), embTotal: pe.reduce((t, l) => t + l.embarque, 0),
      devTab: pe.filter(l => l.devolucao > 0).map(l => ({ mes: l.mes, q: l.devolucao, d: String(l.devolucaoData).slice(0, 10), oc: !!l.devolucaoOciosidade })),
      diaLib: e ? e.devolucoesDia[diaIndexEstrategia(e.asOf, new Date(Date.UTC(2027, 2, 21)))] : null };
  }, { SAP, SNAP });
  ok('Cadeia (contingência reinicia a ociosidade): Plano alocado 300, ocioso 200', r2.alocado === 300 && r2.ocioso === 200, r2);
  ok('Consumo = só o firme (100 + 200)', r2.consumo === 300, r2);
  ok('Estratégia igual ao Plano (a bordo 300 / ocioso 200)', r2.aBordo === 300 && r2.ociosoE === 200, r2);
  ok('Sobra da cadeia (200) liberada em 21/03/27 = última operação (20/01) + 60 d', r2.lib && r2.lib.qty === 200 && r2.lib.data === '2027-03-21' && r2.diaLib === 200, r2);
  ok('Operação fora da cadeia (jun/27) pede embarque de 200 em mai/27; nada mais embarca', r2.embMai === 200 && r2.embTotal === 200, r2);
  ok('Previsão de Embarque mostra a sobra liberada pela ociosidade com a data 21/03/27', r2.devTab.some(d => d.q === 200 && d.d === '2027-03-21' && d.oc), r2);

  await page.click("button.tab:has-text('Previsão de Embarque')"); await page.waitForTimeout(500);
  const t = await page.evaluate(() => { const td = Array.from(document.querySelectorAll('#tbodyEmbarque td')).find(x => /a bordo para as operações/.test(x.getAttribute('title') || '')); return { tip: !!td }; });
  ok('Tela: o saldo inicial mostra no título quanto fica a bordo e quanto é ocioso', t.tip, t);
  await page.screenshot({ path: path.join(OUT, 'v105_embarque.png') });
  ok('Sem erros de JavaScript', erros.length === 0, erros);
  const tudo = fim(); await browser.close(); process.exit(tudo ? 0 : 1);
})();
