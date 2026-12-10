// Vários .json do EARL Forecast (um por contrato) no quadro Forecast: vários de uma vez, um por vez (acumula),
// arquivo inválido no meio, tirar um contrato, versão nova com o mesmo nome substitui, operação repetida entre
// arquivos fica com a do arquivo mais novo, e o snapshot processado junta todos.
const { abrir, checker, SAP, OUT } = require('./base');
const fs = require('fs'), path = require('path');
(async () => {
  const { browser, page, erros } = await abrir();
  const { ok, fim } = checker();
  const job = (id, rigId, well, date, qtyA) => ({ id, rigId, well, tipoOp: 'Cimentação primária', date, contingencia: false, riscoRec: 0, status: 'PLANEJADA', titulo: 'Op ' + well, casingNeeds: [{ sap: SAP.A, name: 'D-Air', unit: 'gal', qty: qtyA }] });
  const arq = (nome, contrato, geradoEm, rigs, jobs, inv) => { const f = path.join(OUT, nome); fs.writeFileSync(f, JSON.stringify({ app: 'EARL Forecast', versao: 'e34', geradoEm, contratos: [{ nome: contrato }], db: { rigs, plannedJobs: jobs, invSondas: inv || [] } })); return f; };
  const r38 = { id: 'r38', name: 'Takatsugu J', nomePetrobras: 'NS-38' }, r60 = { id: 'r60', name: 'Sessenta', nomePetrobras: 'NS-60' }, r44 = { id: 'r44', name: 'Quarenta', nomePetrobras: 'NS-44' };
  // contrato BD II: 3 operações na NS-38 (+ x1, que também aparece no BS, mais novo, com 99)
  const A = arq('contrato_BD-II.json', 'BD II', '2026-11-25T10:00:00Z', [r38], [job('a1', 'r38', 'W1', '2026-12-10', 10), job('a2', 'r38', 'W2', '2026-12-20', 20), job('a3', 'r38', 'W3', '2027-01-10', 30), job('x1', 'r38', 'WX', '2027-01-20', 5)],
    [{ rigId: 'r38', data: '2026-11-20', itens: [{ sap: SAP.A, unid: 'gal', qtd: 40 }] }]);
  const B = arq('contrato_BS.json', 'BS-500', '2026-11-26T10:00:00Z', [r60, r38], [job('b1', 'r60', 'V1', '2026-12-05', 100), job('b2', 'r60', 'V2', '2027-02-05', 200), job('x1', 'r38', 'WX', '2027-01-20', 99)],
    [{ rigId: 'r60', data: '2026-11-22', itens: [{ sap: SAP.A, unid: 'gal', qtd: 70 }] }]);
  const C = arq('contrato_BM.json', 'BM-C', '2026-11-24T10:00:00Z', [r44], [job('c1', 'r44', 'Z1', '2026-12-15', 7)]);
  const B2 = path.join(OUT, 'v2'); fs.mkdirSync(B2, { recursive: true });
  const Bnovo = arq('v2/contrato_BS.json', 'BS-500', '2026-11-27T10:00:00Z', [r60], [job('b1', 'r60', 'V1', '2026-12-05', 150)]);
  const ruim = path.join(OUT, 'nao_e_earl.json'); fs.writeFileSync(ruim, JSON.stringify({ app: 'Outro', db: {} }));

  await page.click("button.tab:has-text('Carregar Dados')");
  const estado = () => page.evaluate(() => { const w = slotWorkbooks.forecast; const el = document.querySelector('.upload-slot[data-slot="forecast"]');
    return { arqs: w && w.arquivos ? w.arquivos.map(a => a.nome) : [], ops: w && w.forecastJson ? w.forecastJson.ops.length : 0, filled: el.classList.contains('filled'), txt: el.querySelector('.slot-status').innerText }; });

  await page.setInputFiles('#f-forecast', [A, B]); await page.waitForTimeout(500);
  let e = await estado();
  ok('Vários de uma vez: 2 contratos, 6 operações (x1 repetida conta uma vez)', e.arqs.length === 2 && e.ops === 6 && e.filled && /BD II/.test(e.txt) && /BS-500/.test(e.txt), e);
  await page.click('.upload-slot[data-slot="forecast"] .slot-remove'); await page.waitForTimeout(200);
  e = await estado();
  ok('✕ do quadro limpa todos os contratos', e.arqs.length === 0 && !e.filled, e);

  await page.setInputFiles('#f-forecast', A); await page.waitForTimeout(400);
  await page.setInputFiles('#f-forecast', B); await page.waitForTimeout(400);
  await page.setInputFiles('#f-forecast', C); await page.waitForTimeout(400);
  e = await estado();
  ok('Um por vez: acumula os 3 contratos (7 operações)', e.arqs.length === 3 && e.ops === 7 && /BM-C/.test(e.txt) && /Clique de novo para acrescentar/.test(e.txt), e);
  await page.setInputFiles('#f-forecast', ruim); await page.waitForTimeout(400);
  e = await estado();
  ok('Arquivo que não é do EARL é avisado e ignorado; os 3 contratos continuam', e.arqs.length === 3 && e.filled && /Ignorado/.test(e.txt) && /nao_e_earl/.test(e.txt), e);
  // clique de verdade no ✕ da linha do BM-C: tira só ele e NÃO abre o seletor de arquivo
  let abriuSeletor = false; const ouvinte = () => { abriuSeletor = true; }; page.on('filechooser', ouvinte);
  await page.click('.upload-slot[data-slot="forecast"] .tag-file:has-text("BM-C") button'); await page.waitForTimeout(500);
  page.off('filechooser', ouvinte);
  e = await estado();
  ok('✕ de um contrato tira só ele (BM-C)', e.arqs.length === 2 && !e.arqs.includes('contrato_BM.json') && e.ops === 6, e);
  ok('Clicar no ✕ de um contrato não abre o seletor de arquivo', !abriuSeletor);
  await page.setInputFiles('#f-forecast', C); await page.waitForTimeout(300);

  await page.fill('#snapMes', '2026-11-26'); await page.dispatchEvent('#snapMes', 'change');
  for (const s of ['zmbl', 'zmqmv', 'zms5']) await page.setInputFiles('#f-' + s, path.join(__dirname, 'ent/2026-11-26', s + '.xlsx'));
  await page.waitForFunction(() => !document.getElementById('btnProcessar').disabled, null, { timeout: 10000 }).catch(() => {});
  await page.click('#btnProcessar'); await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open')));
  const r = await page.evaluate(SAP => { const s = loadSnapshots()['2026-11-26']; const ops = s.raw.operacoes;
    const x1 = ops.jobs.find(j => j.idForecast === 'x1'); const m = s.materiais.find(z => z.sap === SAP.A);
    return { arqs: s.raw.forecastJson.arquivos.map(a => a.nome), contratos: [...new Set(ops.jobs.map(j => j.contrato))], sondas: [...new Set(ops.jobs.map(j => j.sonda))].sort().join(','),
      n: ops.jobs.length, x1: x1 && ops.matrix[SAP.A][x1.col], dar: s.raw.darPorSonda.data[SAP.A], consumo: m && m.total_consumo }; }, SAP);
  ok('Snapshot junta os 3 contratos (7 operações, NS-38/NS-44/NS-60)', r.arqs.length === 3 && r.n === 7 && r.sondas === 'NS-38,NS-44,NS-60', r);
  ok('Operação repetida em dois arquivos fica com a do mais novo (x1 = 99, do BS)', r.x1 === 99, r.x1);
  ok('Inventário das sondas de todos os contratos (NS-38 40, NS-60 70)', r.dar && r.dar['NS-38'] === 40 && r.dar['NS-60'] === 70, r.dar);

  // versão nova do BS com o mesmo nome substitui a anterior (não duplica)
  await page.setInputFiles('#f-forecast', Bnovo); await page.waitForTimeout(400);
  e = await estado();
  const b1 = await page.evaluate(() => { const a = slotWorkbooks.forecast.arquivos.find(x => x.nome === 'contrato_BS.json'); return a && a.dados.db.plannedJobs.length; });
  ok('Mesmo nome: a versão nova substitui (3 arquivos, BS com 1 operação)', e.arqs.length === 3 && b1 === 1, { e, b1 });
  await page.screenshot({ path: path.join(OUT, 'forecast_multi.png') });
  ok('Nenhum erro de JavaScript', erros.length === 0, erros);
  fim(); await browser.close();
})();
