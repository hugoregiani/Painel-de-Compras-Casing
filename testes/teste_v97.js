// V97 (07/12/2026): versão no topo; Consumo por Operação com filtro de Contrato, linha amarela de contingência dentro de
// operação firme, editor da operação (clique no nome da sonda), edições presas ao id da operação (não à coluna);
// química sem SAP ("XXX") casada pelo nome; cascata do embarque com firme/contingência (regra do Handover);
// Demanda: clicar no mês/Total filtra valores > 0.
const { abrir, checker, SAP, OUT } = require('./base');
const fs = require('fs'), path = require('path');
(async () => {
  const { browser, page, erros } = await abrir();
  const { ok, fim } = checker();
  // Cadastro: D-AIR com Back Up = Sim + FLUORESCEINA com SAP "XXX" (como no Cadastro real)
  await page.evaluate(SAP => { const c = loadCadastro(); c.find(p => p.sap === SAP.A).backup = true; c.push({ sap: 'XXX', nome: 'FLUORESCEINA', unidade: 'GAL', leadtime: 30, safety: 0, baroid: false, backup: false, fabricacaoInterna: false }); saveCadastro(c); resetVariantCache(); resetConversaoCache(); }, SAP);
  const chem = (sap, name, unit, qty, cont) => Object.assign({ sap, name, unit, qty }, cont ? { cont: true, chance: 50 } : {});
  const job = (id, rigId, well, date, chems, extra) => Object.assign({ id, rigId, well, tipoOp: 'Cimentação primária', date, contingencia: false, riscoRec: 0, status: 'PLANEJADA', titulo: 'Op ' + well, contratoId: 'c1', casingNeeds: chems }, extra || {});
  const arq = (nome, contrato, cid, rigs, jobs) => { const f = path.join(OUT, nome); fs.writeFileSync(f, JSON.stringify({ app: 'EARL Forecast', geradoEm: '2026-11-25T10:00:00Z', contratos: [{ id: cid, nome: contrato }], db: { rigs, plannedJobs: jobs.map(j => Object.assign(j, { contratoId: cid })), invSondas: [] } })); return f; };
  const A = arq('v97_BD-II.json', 'BD II', 'c1', [{ id: 'r38', name: 'Takatsugu', nomePetrobras: 'NS-38' }], [
    job('j1', 'r38', 'W1', '2026-12-10', [chem(SAP.A, 'D-Air', 'gal', 50), chem(SAP.A, 'D-Air', 'gal', 80, true), chem(SAP.B, 'WG-17', 'lb', 1000), chem('XXX', 'FLUORESCEINA', 'gal', 35)]),
    job('j2', 'r38', 'W2', '2026-12-20', [chem(SAP.A, 'D-Air', 'gal', 80)], { contingencia: true }),
    job('j3', 'r38', 'W3', '2027-01-10', [chem(SAP.A, 'D-Air', 'gal', 50)]),
  ]);
  const B = arq('v97_BS.json', 'BS-500', 'c2', [{ id: 'r60', name: 'Sessenta', nomePetrobras: 'NS-60' }], [job('k1', 'r60', 'V1', '2026-12-15', [chem(SAP.A, 'D-Air', 'gal', 30)])]);
  ok('Versão no topo e no título (a atual, APP_VERSAO)', await page.evaluate(() => /^V\d+$/.test(APP_VERSAO) && document.getElementById('appVersaoBadge').textContent === APP_VERSAO && document.title.includes(APP_VERSAO) && APP_HISTORICO.some(h => h.v === 'V1')));
  await page.click('#appVersaoBadge'); await page.waitForTimeout(200);
  ok('Clicar na versão abre o histórico', await page.evaluate(() => /Versões do painel/.test(document.body.innerText) && /Painel de Compras de Casing Equipment/.test(document.body.innerText)));
  await page.evaluate(() => document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open')));

  await page.click("button.tab:has-text('Carregar Dados')");
  await page.setInputFiles('#f-forecast', [A, B]); await page.waitForTimeout(500);
  for (const s of ['zmbl', 'zmqmv', 'zms5']) await page.setInputFiles('#f-' + s, path.join(__dirname, 'ent/2026-11-26', s + '.xlsx'));
  await page.fill('#snapMes', '2026-11-26'); await page.dispatchEvent('#snapMes', 'change');
  await page.waitForFunction(() => !document.getElementById('btnProcessar').disabled, null, { timeout: 10000 }).catch(() => {});
  await page.click('#btnProcessar'); await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open')));
  const K = '2026-11-26';

  let r = await page.evaluate(({ SAP, K }) => { const s = loadSnapshots()[K]; const m = sap => s.materiais.find(x => x.sap === sap);
    return { flu: m('XXX') && m('XXX').total_consumo, a: m(SAP.A).total_consumo, contratos: [...new Set(s.raw.operacoes.jobs.map(j => j.contrato))].sort().join(',') }; }, { SAP, K });
  ok('FLUORESCEINA ("XXX" no .json) casada pelo nome: 35 GAL no Plano', r.flu === 35, r);
  ok('Consumo do D-AIR = só o firme (V101): 50 + 0 (operação em contingência) + 50 + 30 = 130', Math.abs(r.a - 130) < 0.01, r);
  ok('Contrato pelo nome (BD II, BS-500)', r.contratos === 'BD II,BS-500', r.contratos);

  // cascata do embarque com firme/contingência (Back Up = Sim): Dez = máx(50×2; 50+80) = 130 (antes: 160); Jan = 100
  await page.click("button.tab:has-text('Previsão de Embarque')"); await page.waitForTimeout(300);
  const emb = await page.evaluate(SAP => (window._embarqueRowsCache || []).filter(l => l.sap === SAP.A && l.sonda === 'NS-38').map(l => [l.mes, l.necessidade, l.embarque, l.consumoTotal]), SAP);
  ok('Previsão de Embarque NS-38 D-AIR: dez necessidade 130 (pior cenário, como o Handover), consumo só o firme 50, jan 100', emb.some(x => x[0] === 12 && x[1] === 130 && x[2] === 130 && x[3] === 50) && emb.some(x => x[0] === 1 && x[1] === 100), emb);

  // Consumo por Operação: linha amarela
  await page.click("button.tab:has-text('Consumo por Operação')"); await page.waitForTimeout(400);
  const t = await page.evaluate(SAP => {
    const linhas = [...document.querySelectorAll('#operacoesTbody tr')].filter(tr => tr.children[0] && tr.children[0].textContent.trim() === SAP.A);
    const cols = [...document.querySelectorAll('#operacoesThead tr:first-child th')].slice(3).map(th => th.textContent.trim());
    return { n: linhas.length, cont: linhas.map(tr => tr.classList.contains('ops-row-cont')), vals: linhas.map(tr => [...tr.querySelectorAll('td.ops-val')].map(td => td.textContent.trim())), cols,
      colAmarela: [...document.querySelectorAll('#operacoesThead th.ops-col-contingencia')].length > 0 };
  }, SAP);
  ok('D-AIR com 2 linhas: a do produto (firme) e a duplicada amarela (contingência)', t.n === 2 && t.cont[0] === false && t.cont[1] === true, t);
  ok('Valores: firme 50 / cont. 80 na W1; operação W2 inteira em contingência na linha do produto (80)', t.vals[0][0] === '50' && t.vals[1][0] === '80' && t.vals[0][1] === '80' && t.vals[1][1] === '–' && t.colAmarela, t);

  // edição gravada pela COLUNA (antiga) não pode marcar a operação do .json
  const colJ3 = await page.evaluate(K => loadSnapshots()[K].raw.operacoes.jobs.find(j => j.idForecast === 'j3').col, K);
  await page.evaluate(({ K, colJ3 }) => { const o = loadOperacoesOverrides(); o[K] = { [String(colJ3)]: { contingencia: true } }; saveOperacoesOverrides(o); recalcularSnapshot(K, true); }, { K, colJ3 });
  r = await page.evaluate(K => opsComOverrides(K, loadSnapshots()[K].raw.operacoes).jobs.find(j => j.idForecast === 'j3').contingencia, K);
  ok('Marcação antiga gravada pela posição da coluna NÃO vira contingência na operação do .json', r === false, r);
  await page.evaluate(K => { const o = loadOperacoesOverrides(); o[K] = {}; saveOperacoesOverrides(o); recalcularSnapshot(K, true); }, K);
  // pelo <select> da tela: grava pelo id
  await page.evaluate(() => renderConsumoOperacoes());
  const idxJ3 = t.cols.findIndex(c => /NS-38/.test(c)) + 2; // W1, W2, W3 na ordem
  await page.selectOption(`#operacoesThead tr:nth-child(5) th:nth-child(${idxJ3 + 1}) select`, '1'); await page.waitForTimeout(500);
  r = await page.evaluate(K => ({ chaves: Object.keys(loadOperacoesOverrides()[K] || {}), cont: opsComOverrides(K, loadSnapshots()[K].raw.operacoes).jobs.find(j => j.idForecast === 'j3').contingencia }), K);
  ok('Contingência marcada na tela fica gravada pelo id da operação (id:j3)', r.chaves.includes('id:j3') && r.cont === true, r);
  await page.evaluate(K => limparOverrideOperacao(K, 'id:j3'), K); await page.waitForTimeout(300);

  // editor da operação: clicar no nome da sonda da W1
  await page.evaluate(() => renderConsumoOperacoes());
  await page.click('#operacoesThead .ops-edit-op >> nth=0'); await page.waitForTimeout(300);
  ok('Clicar no nome da sonda abre o editor da operação com as químicas', await page.evaluate(() => document.getElementById('editorOperacaoModalBg').classList.contains('open') && document.querySelectorAll('#eoLinhas tr').length === 3));
  await page.fill(`#eoLinhas input.eo-f[data-sap="${SAP.B}"]`, '1.200'); await page.dispatchEvent(`#eoLinhas input.eo-f[data-sap="${SAP.B}"]`, 'change');
  await page.fill(`#eoLinhas input.eo-c[data-sap="${SAP.B}"]`, '300'); await page.dispatchEvent(`#eoLinhas input.eo-c[data-sap="${SAP.B}"]`, 'change');
  await page.fill('#eoRisco', '10');
  await page.click("#editorOperacaoModalBg button:has-text('Salvar e recalcular')"); await page.waitForTimeout(600);
  r = await page.evaluate(({ K, SAP }) => { const ops = opsComOverrides(K, loadSnapshots()[K].raw.operacoes); const j = ops.jobs.find(x => x.idForecast === 'j1');
    return { m: ops.matrix[SAP.B][j.col], risco: j.risco, ov: loadOperacoesOverrides()[K]['id:j1'], b: loadSnapshots()[K].materiais.find(x => x.sap === SAP.B).total_consumo }; }, { K, SAP });
  ok('Editor: WG-17 firme 1.200 + cont. 300, risco 10% → matriz 1.200 × 0,9 = 1.080, recalculado no Plano', Math.abs(r.m - 1080) < 0.01 && r.risco === 0.1 && r.ov.qtd[SAP.B].f === 1200 && r.ov.qtd[SAP.B].c === 300 && Math.abs(r.b - 1080) < 0.01, r);
  const wg = await page.evaluate(SAP => [...document.querySelectorAll('#operacoesTbody tr')].filter(tr => tr.children[0].textContent.trim() === SAP.B).map(tr => [tr.classList.contains('ops-row-cont'), tr.querySelector('td.ops-val').textContent.trim()]), SAP);
  ok('Consumo por Operação mostra WG-17 1.080 e a linha amarela 270 (com o risco)', wg.length === 2 && wg[0][1] === '1.080' && wg[1][0] === true && wg[1][1] === '270', wg);
  await page.click('#operacoesThead .ops-edit-op >> nth=0'); await page.waitForTimeout(300);
  await page.click("#editorOperacaoModalBg button:has-text('Voltar ao original')"); await page.waitForTimeout(600);
  r = await page.evaluate(({ K, SAP }) => { const ops = opsComOverrides(K, loadSnapshots()[K].raw.operacoes); const j = ops.jobs.find(x => x.idForecast === 'j1'); return { m: ops.matrix[SAP.B][j.col], ov: (loadOperacoesOverrides()[K] || {})['id:j1'] }; }, { K, SAP });
  ok('"Voltar ao original" restaura (WG-17 1.000, sem edição gravada)', r.m === 1000 && !r.ov, r);

  // filtro de contrato
  await page.evaluate(() => { operacoesColState.filters.contrato = new Set(['BS-500']); renderConsumoOperacoes(); refreshOperacoesColFilterToolbar(); });
  const cc = await page.evaluate(() => ({ cols: [...document.querySelectorAll('#operacoesThead tr:first-child th')].slice(3).map(th => th.textContent.trim()), info: document.getElementById('operacoesContratoInfo').textContent }));
  ok('Filtro de Contrato (BS-500): só a operação da NS-60', cc.cols.length === 1 && /NS-60/.test(cc.cols[0]) && /BS-500/.test(cc.info), cc);
  await page.evaluate(() => setOperacoesViewMode('mes'));
  const tot = await page.evaluate(SAP => { const tr = [...document.querySelectorAll('#operacoesTbody tr')].find(tr => tr.children[0].textContent.trim() === SAP.A && !tr.classList.contains('ops-row-cont')); return tr && tr.lastElementChild.textContent.trim(); }, SAP);
  ok('Contrato vale também no modo Por Mês (D-AIR total 30 na BS-500)', tot === '30', tot);
  await page.evaluate(() => { operacoesColState.filters = {}; setOperacoesViewMode('operacao'); });

  // Demanda: clicar no mês filtra > 0
  await page.click("button.tab:has-text('Demanda')"); await page.waitForTimeout(300);
  await page.click(".demanda-modo-btn[data-modo='consumo']"); await page.waitForTimeout(200);
  const antes = await page.$$eval('#tbodyDemandaConsumo tr', l => l.length);
  await page.click('#theadDemandaConsumo th.th-filtro-col:has-text("Jan/27")'); await page.waitForTimeout(200);
  const dj = await page.evaluate(() => ({ n: document.querySelectorAll('#tbodyDemandaConsumo tr').length, nomes: [...document.querySelectorAll('#tbodyDemandaConsumo tr td:first-child')].map(t => t.textContent.trim()), on: !!document.querySelector('#theadDemandaConsumo th.th-filtro-col.on') }));
  ok('Demanda: clicar em Jan/27 mostra só os produtos com valor em janeiro (D-AIR)', dj.on && dj.n === 1 && /D-AIR/.test(dj.nomes[0]) && antes > 1, { antes, dj });
  await page.click('#theadDemandaConsumo th.th-filtro-col:has-text("Jan/27")'); await page.waitForTimeout(200);
  ok('Clicar de novo desliga o filtro', await page.$$eval('#tbodyDemandaConsumo tr', l => l.length) === antes);
  await page.click('#theadDemandaConsumo th.th-filtro-col:has-text("Total")'); await page.waitForTimeout(200);
  ok('Clicar no Total filtra os produtos com total > 0', await page.evaluate(() => [...document.querySelectorAll('#tbodyDemandaConsumo tr')].every(tr => Number(tr.lastElementChild.textContent.replace(/\./g, '').replace(',', '.')) > 0)));
  const xml = await page.evaluate(() => exportarDemandaExcel('consumo'));
  ok('Exportação respeita o filtro da coluna e leva a versão na faixa "Gerado em"', /Painel V\d+/.test(xml || '') && !/BOOST/.test(xml || ''));

  // inglês
  await page.evaluate(() => i18nSetLang('en')); await page.click("button.tab:has-text('Consumption by Job')"); await page.waitForTimeout(300);
  ok('Inglês: botão Contract ▾ e tag "contingency"', await page.evaluate(() => /Contract ▾/.test(document.getElementById('operacoesContratoBar').innerText) && /contingency/i.test(document.getElementById('operacoesTbody').innerText)));
  await page.evaluate(() => i18nSetLang('pt'));
  await page.screenshot({ path: path.join(OUT, 'v97_consumo_operacao.png'), fullPage: false });
  ok('Nenhum erro de JavaScript', erros.length === 0, erros);
  fim(); await browser.close();
})();
