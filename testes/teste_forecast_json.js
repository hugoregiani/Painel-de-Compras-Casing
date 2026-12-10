// .json do EARL Forecast (offline) como fonte das operações/químicos + conta do Handover no "Fechar embarque por operação".
// Arquivo .json SINTÉTICO (mesma estrutura do exportado pelo EARL Forecast V21: db.rigs, db.plannedJobs[].casingNeeds, db.invSondas),
// enviado pela tela (slot Forecast) junto com ZMBL/ZMQMV/ZMS5 de testes/ent/2026-11-26.
const { abrir, checker, SAP, OUT } = require('./base');
const fs = require('fs'), path = require('path');
(async () => {
  const { browser, page, erros } = await abrir();
  const { ok, fim } = checker();
  const J = path.join(OUT, 'EARL_FORECAST_teste.json');
  const chem = (sap, name, unit, qty, cont) => Object.assign({ sap, name, unit, qty }, cont ? { cont: true } : {});
  const job = (id, rigId, well, date, chems, extra) => Object.assign({ id, rigId, well, tipoOp: 'Cimentação primária', tipoOutro: '', casing: '', date, contingencia: false, riscoRec: 0, status: 'PLANEJADA', titulo: 'Op ' + well, casingNeeds: chems }, extra || {});
  fs.writeFileSync(J, JSON.stringify({ app: 'EARL Forecast', versao: 'e34 (base v115)', geradoEm: '2026-11-26T10:00:00Z', por: 'teste', contratos: [{ nome: 'BD-II' }],
    db: {
      rigs: [{ id: 'r38', name: 'Takatsugu J', nomePetrobras: 'NS-38', rigManager: 'Constellation' }, { id: 'r60', name: 'Sonda Sessenta', nomePetrobras: 'NS-60', rigManager: 'Foresea' }],
      plannedJobs: [
        job('j1', 'r38', 'W1', '2026-12-10', [chem(SAP.A, 'D-Air', 'gal', 50), chem(SAP.A, 'D-Air', 'gal', 80, true), chem(SAP.B, 'WG-17', 'lb', 1000), chem('XXX', 'FLUORESCEINA', 'gal', 35)]),
        job('j2', 'r38', 'W2', '2026-12-20', [chem(SAP.A, 'D-Air', 'gal', 80)], { contingencia: true, riscoRec: 30 }),
        job('j3', 'r38', 'W3', '2027-01-05', [chem(SAP.A, 'D-Air', 'gal', 50), chem(SAP.B, 'WG-17', 'kg', 100)], { riscoRec: 99 }), // 99%: risco parcial não pondera o handover (100% não conta desde a V98, ver teste_v98)
        job('j4', 'r38', 'W4', '2026-12-12', [chem(SAP.A, 'D-Air', 'gal', 999)], { status: 'CANCELADA' }),
        job('j6', 'r38', 'W6', '2026-12-03', [chem(SAP.A, 'D-Air', 'gal', 500)], { ppuCons: true }),
        job('j7', 'r60', 'W7', '2027-02-01', [chem(SAP.A, 'D-Air', 'gal', 10)]),
      ],
      invSondas: [
        { id: 'i0', rigId: 'r38', data: '2026-10-01', itens: [{ sap: SAP.A, nome: 'D-Air', unid: 'gal', qtd: 999 }] },
        { id: 'i1', rigId: 'r38', data: '2026-11-25', itens: [{ sap: SAP.A, nome: 'D-Air', unid: 'gal', qtd: 43 }, { sap: SAP.B, nome: 'WG-17', unid: 'lb', qtd: 630 }] },
      ],
    } }));
  // tabela de conversões do WG-17: 1 LB = 0,453592 KG (a linha em kg vira LB)
  await page.evaluate(SAP => saveConversoesProduto(loadConversoesProduto().filter(t => !t.saps.includes(SAP.B)).concat([{ _id: 'tB', saps: [SAP.B], unidadeSap: 'LB', unidades: [{ unidade: 'KG', fator: 0.453592 }] }])), SAP);

  const D = path.join(__dirname, 'ent/2026-11-26/');
  await page.click("button.tab:has-text('Carregar Dados')");
  for (const s of ['zmbl', 'zmqmv', 'zms5']) await page.setInputFiles('#f-' + s, D + s + '.xlsx');
  await page.setInputFiles('#f-forecast', J);
  await page.waitForTimeout(600);
  const slot = await page.$eval('.upload-slot[data-slot="forecast"] .slot-status', e => e.textContent);
  ok('Slot Forecast reconhece o .json do EARL (5 operações sem a cancelada, 2 sondas)', /EARL Forecast · 1 arquivo\(s\) · 5 operação/.test(slot) && /2 sonda/.test(slot), slot);
  await page.fill('#snapMes', '2026-11-26'); await page.dispatchEvent('#snapMes', 'change');
  await page.waitForFunction(() => !document.getElementById('btnProcessar').disabled, null, { timeout: 10000 }).catch(() => {});
  await page.click('#btnProcessar'); await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open')));

  const r = await page.evaluate(SAP => {
    const s = loadSnapshots()['2026-11-26']; const ops = s.raw.operacoes; const ef = opsComOverrides('2026-11-26', ops);
    const colDe = id => (ops.jobs.find(j => j.idForecast === id) || {}).col;
    const m = s.materiais.find(x => x.sap === SAP.A);
    return { n: ops.jobs.length, ids: ops.jobs.map(j => j.idForecast).join(','), ef: ef.jobs.map(j => j.idForecast).join(','),
      sondas: [...new Set(ops.jobs.map(j => j.sonda))].join(','),
      a1: ops.matrix[SAP.A][colDe('j1')], a2: ops.matrix[SAP.A][colDe('j2')], a3: ops.matrix[SAP.A][colDe('j3')], a2b: ops.matrizBruta[SAP.A][colDe('j2')],
      cen1: ops.cenarios[SAP.A][colDe('j1')], b3: ops.matrizBruta[SAP.B][colDe('j3')], xxx: Object.keys(ops.matrix).includes('XXX'),
      risco2: (ops.jobs.find(j => j.idForecast === 'j2') || {}).risco, concl: (ops.jobs.find(j => j.idForecast === 'j6') || {}).status,
      dar: s.raw.darPorSonda.data[SAP.A], darB: s.raw.darPorSonda.data[SAP.B], temJson: !!s.raw.forecastJson, consumoA: m && m.total_consumo };
  }, SAP);
  ok('Operações: CANCELADA fora (5 de 6), sondas pelo nome Petrobras', r.n === 5 && !r.ids.includes('j4') && r.sondas === 'NS-38,NS-60', r);
  ok('Concluída (consumo lançado) fica como "Concluído" e sai dos cálculos', r.concl === 'Concluído' && !r.ef.includes('j6'), r.ef);
  ok('Linha em contingência = cenário alternativo: consumo = máx(firme 50, cont. 80) = 80; cenários guardados', r.a1 === 80 && r.cen1 && r.cen1.f === 50 && r.cen1.c === 80, r);
  ok('Risco de não acontecer: 30% → 80 × 0,7 = 56; 99% → 50 × 0,01 = 0,5 (bruto guardado)', Math.abs(r.a2 - 56) < 1e-6 && r.a2b === 80 && Math.abs(r.a3 - 0.5) < 1e-9 && r.risco2 === 0.3, r);
  ok('Unidade da linha convertida pela tabela do produto: 100 kg de WG-17 = 220,46 LB', Math.abs(r.b3 - 220.46) < 0.01, r.b3);
  ok('SAP "XXX" (sem número) fica fora', !r.xxx);
  ok('Inventário das sondas = contagem mais recente (D-AIR 43, WG-17 630 na NS-38)', r.dar && r.dar['NS-38'] === 43 && r.darB && r.darB['NS-38'] === 630, [r.dar, r.darB]);
  ok('Snapshot guarda o .json (recalcula com conversões novas) e o Plano soma só o consumo firme (V101: 50 + 0 + 0,5 + 10 = 60,5)', r.temJson && Math.abs(r.consumoA - 60.5) < 0.01, r.consumoA);

  // recalcular depois de mudar a conversão: 1 LB = 0,5 KG → 100 kg = 200 LB
  const rec = await page.evaluate(SAP => { saveConversoesProduto(loadConversoesProduto().map(t => t.saps.includes(SAP.B) ? { ...t, unidades: [{ unidade: 'KG', fator: 0.5 }] } : t)); recalcularSnapshot('2026-11-26', true);
    const ops = loadSnapshots()['2026-11-26'].raw.operacoes; const c = ops.jobs.find(j => j.idForecast === 'j3').col; return ops.matrizBruta[SAP.B][c]; }, SAP);
  ok('Recalcular refaz as operações do .json com a conversão nova (100 kg = 200 LB)', rec === 200, rec);
  await page.evaluate(SAP => { saveConversoesProduto(loadConversoesProduto().map(t => t.saps.includes(SAP.B) ? { ...t, unidades: [{ unidade: 'KG', fator: 0.453592 }] } : t)); recalcularSnapshot('2026-11-26', true); loadSnapshotIntoView('2026-11-26'); }, SAP);

  // ---- Fechar embarque por operação: conta do Handover ----
  await page.click("button.tab:has-text('Previsão de Embarque')");
  await page.click(".embarque-modo-btn[data-modo='fechar']"); await page.waitForTimeout(300);
  await page.selectOption('#embFecharSonda', 'NS-38'); await page.waitForTimeout(200);
  await page.check('#embFecharTodas'); await page.waitForTimeout(200);
  const nOps = await page.$$eval('#embFecharOps input[type=checkbox]', l => l.length);
  ok('Lista de operações da NS-38 (j1, j2, j3; a concluída não aparece)', nOps === 3, nOps);
  let e = await page.evaluate(() => embarqueEmMontagem());
  let A = e.itens.find(i => i.sap === SAP.A), B = e.itens.find(i => i.sap === SAP.B);
  ok('Sem Back Up no Cadastro: backup 0% → necessidade D-AIR = máx(80; 50+80; 50+50) = 130, consumo só o firme 100 (V101)', A && A.bu === 0 && A.necessidade === 130 && A.consumo === 100, A);
  await page.check('#embFecharBuTodos'); await page.waitForTimeout(200);
  e = await page.evaluate(() => embarqueEmMontagem());
  A = e.itens.find(i => i.sap === SAP.A); B = e.itens.find(i => i.sap === SAP.B);
  ok('Backup 100%: D-AIR = máx(100; 50+80; 50+100) = 150, consumo 100, previsto sem backup 130', A.necessidade === 150 && A.consumo === 100 && A.necSemBu === 130, A);
  ok('Saldo na sonda 43 → diferença 107 = sugerido = solicitado', A.saldo === 43 && A.diferenca === 107 && A.sugerido === 107 && A.solicitado === 107, A);
  ok('Texto do cálculo (pico na 3ª operação: só o firme conta como consumido)', /50 consumido nas operações anteriores \+ firme 50 \+ backup 100% = 100/.test(A.calc) && /→ 150/.test(A.calc), A.calc);
  ok('WG-17: nec 2.000 − saldo 630 = 1.370 → embalagem 50 → sugerido 1.400', B.necessidade === 2000 && B.diferenca === 1370 && B.sugerido === 1400, B);
  // só j1 + j2 → exemplo do Forecast: 130
  const r2 = await page.evaluate(SAP => { const { ops, jobs } = jobsExportEmbarque(); const sel = jobs.filter(j => ['W1', 'W2'].includes(j.poco)); return calcularItensEmbarque(ops, 'NS-38', sel, false, null, 100, true).find(i => i.sap === SAP.A); }, SAP);
  ok('Exemplo do Forecast: op 1 com 50 firme + op 2 inteira em contingência com 80 → máx(100; 50+80) = 130', r2.necessidade === 130, r2);
  // edita backup e solicitado na tela
  await page.fill(`#embFecharPrevia .emb-bu[data-sap="${SAP.A}"]`, '50'); await page.dispatchEvent(`#embFecharPrevia .emb-bu[data-sap="${SAP.A}"]`, 'change'); await page.waitForTimeout(150);
  await page.fill(`#embFecharPrevia .emb-sol[data-sap="${SAP.B}"]`, '1.500'); await page.dispatchEvent(`#embFecharPrevia .emb-sol[data-sap="${SAP.B}"]`, 'change'); await page.waitForTimeout(150);
  e = await page.evaluate(() => embarqueEmMontagem());
  A = e.itens.find(i => i.sap === SAP.A); B = e.itens.find(i => i.sap === SAP.B);
  ok('Backup da linha editado para 50%: D-AIR = máx(80; 50+80; 50+75) = 130', A.bu === 50 && A.necessidade === 130, A);
  ok('Solicitado editado ("1.500" com separador) vale 1.500', B.solicitado === 1500 && B.embarque === 1500, B);
  await page.click("button:has-text('Copiar previsto → solicitado')"); await page.waitForTimeout(150);
  e = await page.evaluate(() => embarqueEmMontagem());
  ok('Copiar previsto → solicitado: D-AIR 130, WG-17 1.220,46', e.itens.find(i => i.sap === SAP.A).solicitado === 130 && e.itens.find(i => i.sap === SAP.B).solicitado === 1220.46, e.itens.map(i => i.solicitado));
  await page.click("button:has-text('Recalcular linhas')"); await page.waitForTimeout(150);
  // fechar
  const reg = await page.evaluate(() => { const r = confirmarFecharEmbarque({ para: '', cc: '', observacao: 'teste' }); document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open')); return r; });
  const ex = await page.evaluate(id => excelEmbarque(loadEmbarquesFechados().find(x => x._id === id), false).xml, reg._id);
  ok('Fechar embarque grava a regra e os itens (D-AIR 107, WG-17 1.400)', reg.regra === 'handover' && reg.itens.find(i => i.sap === SAP.A).embarque === 107 && reg.itens.find(i => i.sap === SAP.B).embarque === 1400, reg.itens.map(i => [i.sap, i.embarque]));
  ok('Excel com Necessidade, Sugerido, Solicitado e "Como foi calculado"', /Solicitado/.test(ex) && /Como foi calculado/.test(ex) && /Handover do EARL Forecast/.test(ex));
  await page.screenshot({ path: path.join(OUT, 'fechar_embarque_handover.png'), fullPage: false });
  ok('Nenhum erro de JavaScript', erros.length === 0, erros);
  fim(); await browser.close();
})();
