// V101 (08/12/2026): consumo = só o cenário firme; a contingência entra só no embarque (pior cenário); a sobra a bordo fica
// na sonda e é liberada para outras sondas se não houver operação com o produto nos próximos X dias (Período de Embarque).
const { abrir, checker, SNAP, SAP } = require('./base');
(async () => {
  const { browser, page, erros } = await abrir({ hoje: '2026-11-22T12:00:00' });
  const { ok, fim } = checker();
  ok('Versão no topo e no título; V1 (Casing) no histórico', await page.evaluate(() => document.title.includes(APP_VERSAO) && APP_HISTORICO.some(h => h.v === 'V1')));
  // D-AIR (sem Back Up) na NS-38: 400/mês firme. A operação de 15/12 passa a ter firme 100 + contingência 300.
  const prep = (diasEmbarque, contJan) => page.evaluate(({ SAP, SNAP, diasEmbarque, contJan }) => {
    localStorage.setItem('casing_periodo_embarque_v1', String(diasEmbarque)); localStorage.setItem('casing_periodo_ocioso_v1', '180');
    const ops0 = loadSnapshots()[SNAP].raw.operacoes; const jDez = ops0.jobs.find(j => j.data.startsWith('2026-12-15')), jJan = ops0.jobs.find(j => j.data.startsWith('2027-01-15'));
    const ov = loadOperacoesOverrides(); ov[SNAP] = {}; ov[SNAP][chaveOverrideOp(jDez)] = { qtd: { [SAP.A]: { f: 100, c: 300 } } };
    if (contJan) ov[SNAP][chaveOverrideOp(jJan)] = { contingencia: true };
    saveOperacoesOverrides(ov); recalcularSnapshot(SNAP, true); loadSnapshotIntoView(SNAP);
    const m = CURRENT.materiais.find(x => x.sap === SAP.A);
    const linhas = calcularLinhasPrevisaoEmbarque().linhas.filter(l => l.sap === SAP.A && l.sonda === 'NS-38');
    const L = mes => linhas.find(l => l.mes === mes) || {};
    const ops = opsComOverrides(SNAP, CURRENT.raw.operacoes);
    const e = estrategiaPorCadastro(SAP.A);
    const dDev = diaIndexEstrategia(e.asOf, new Date(Date.UTC(2026, 11, 15)));
    // meses da Previsão de Embarque / do Plano = mês da NECESSIDADE A BORDO (data da operação − Período de Embarque):
    // com 20 ou 40 dias, a operação de 15/12 cai em novembro e a de 15/01 em dezembro
    return { consDez: m.consumo_mensal[11], consJan: m.consumo_mensal[12], dez: L(11), jan: L(12),
      demCons: (buildDemandaMensal(ops, [12, 1], j => j.mes)[SAP.A] || {}),
      devEst: (e.devolucoes || []).map(d => d.qty + '@' + d.data.toISOString().slice(0, 10)).join(','),
      totalSalto: Math.round((e.estoqueTotal[dDev] - e.estoqueTotal[dDev - 1] + e.consumoDia[dDev]) * 100) / 100,
      depSalto: Math.round((e.semPedidos[dDev] - e.semPedidos[dDev - 1] + e.demanda[dDev]) * 100) / 100 };
  }, { SAP, SNAP, diasEmbarque, contJan });
  let r = await prep(20, false);
  ok('Consumo do Plano em dez = só o firme (100, não 300 da contingência)', Math.abs(r.consDez - 100) < 0.01, r);
  ok('Demanda Consumo em dez = 100', Math.abs((r.demCons[12] || 0) - 100) < 0.01, r.demCons);
  ok('Previsão de Embarque dez: necessidade = pior cenário 300 (contingência), consumo do mês 100', r.dez.necessidade === 300 && r.dez.embarque === 300 && r.dez.consumoTotal === 100, r.dez);
  ok('Período de Embarque 20 d: próxima operação 31 d depois → sobra de 200 liberada em 15/12, saldo da sonda 0', r.dez.devolucao === 200 && r.dez.saldoFinal === 0 && /2026-12-15/.test(r.dez.devolucaoData || ''), r.dez);
  ok('Jan pede o embarque inteiro de novo (400)', r.jan.saldoInicial === 0 && r.jan.embarque === 400, r.jan);
  ok('Estratégia: sobra de 200 entra no depósito em 15/12 (seta), sem mudar o estoque total', r.devEst.includes('200@2026-12-15') && Math.abs(r.totalSalto) < 0.01, r);
  r = await prep(40, false);
  ok('Período de Embarque 40 d: a próxima operação (31 d) está dentro — a sobra fica a bordo e Jan pede só 200', !r.dez.devolucao && r.dez.saldoFinal === 200 && r.jan.saldoInicial === 200 && r.jan.embarque === 200, { dez: r.dez, jan: r.jan });
  r = await prep(40, true);
  ok('Operação inteira em contingência (jan): consumo 0, mas o embarque continua cobrindo os 400', Math.abs(r.consJan || 0) < 0.01 && r.jan.necessidade === 400 && r.jan.consumoTotal === 0, { consJan: r.consJan, jan: r.jan });
  // Plano de Compra: o consumo à frente = embarque líquido da janela (pior cenário − sobra liberada), não só o firme
  r = await page.evaluate(({ SAP, SNAP }) => {
    const ops = opsComOverrides(SNAP, CURRENT.raw.operacoes);
    const nec = calcularNecessidadeComBackup(SAP.A, ops, [11, 12, 1], {}, false);
    return { nec };
  }, { SAP, SNAP });
  ok('Plano de Compra: embarque da janela = 300 (contingência de 15/12) + 200 (jan em contingência: 400 − 200 a bordo) + 0 (fev usa os 400 de jan não consumidos) = 500', Math.abs(r.nec - 500) < 0.01, r);
  // tela
  await page.click("button.tab:has-text('Previsão de Embarque')"); await page.waitForTimeout(300);
  ok('Colunas "Sobra liberada" e "Data da liberação" (Casing V3) na Previsão de Embarque', await page.evaluate(() => /Sobra liberada/.test(document.querySelector('#embarqueResumoWrap thead').textContent) && /Data da liberação/.test(document.querySelector('#embarqueResumoWrap thead').textContent) && document.querySelector('#tbodyEmbarque tr').children.length === 12));
  ok('Sem erros de JavaScript', erros.length === 0, erros);
  const tudo = fim(); await browser.close(); process.exit(tudo ? 0 : 1);
})();
