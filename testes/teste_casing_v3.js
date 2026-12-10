// Casing V3 (10/12/2026), pedido do usuário: "uma coluna ao lado da coluna 'Sobra liberada' em Previsão de Embarque para
// que o app separe a data que a sobra estará liberada do valor; essa informação também no Excel de 'Exportar embarques por mês'".
// Cenário (o mesmo do teste_v101): D-AIR na NS-38, operação de 15/12/26 com firme 100 + contingência 300, Período de Embarque
// 20 d → a sobra de 200 é liberada em 15/12/2026.
const { abrir, checker, SNAP, SAP, OUT } = require('./base');
const fs = require('fs'), path = require('path');
const XLSX = require(path.resolve(__dirname, '../ferramenta-local/node_modules/xlsx'));
(async () => {
  const { browser, page, erros } = await abrir({ hoje: '2026-11-22T12:00:00' });
  const { ok, fim } = checker();
  ok('Versão V3 no topo, no título e no histórico', await page.evaluate(() => APP_VERSAO === 'V3' && document.title.endsWith('· V3') && APP_HISTORICO[0].v === 'V3' && document.getElementById('appVersaoBadge').textContent === 'V3'));
  await page.evaluate(({ SAP, SNAP }) => {
    localStorage.setItem('casing_periodo_embarque_v1', '20'); localStorage.setItem('casing_periodo_ocioso_v1', '180');
    const ops0 = loadSnapshots()[SNAP].raw.operacoes; const jDez = ops0.jobs.find(j => j.data.startsWith('2026-12-15'));
    const ov = loadOperacoesOverrides(); ov[SNAP] = { [chaveOverrideOp(jDez)]: { qtd: { [SAP.A]: { f: 100, c: 300 } } } };
    saveOperacoesOverrides(ov); recalcularSnapshot(SNAP, true); loadSnapshotIntoView(SNAP);
  }, { SAP, SNAP });
  await page.click("button.tab:has-text('Previsão de Embarque')"); await page.waitForTimeout(400);

  // ---- tela: coluna própria para a data
  const t = await page.evaluate(() => {
    const ths = [...document.getElementById('tbodyEmbarque').closest('table').querySelectorAll('thead th')].map(th => th.textContent.replace(/▾/g, '').trim());
    const iS = ths.indexOf('Sobra liberada');
    const linhas = [...document.querySelectorAll('#tbodyEmbarque tr')].map(tr => [...tr.children].map(td => td.textContent.trim()));
    const comSobra = linhas.filter(l => l[iS] && l[iS] !== '–');
    const semSobra = linhas.filter(l => l[iS] === '–');
    return { ths, iS, nCols: ths.length, comSobra, semSobraOk: semSobra.length > 0 && semSobra.every(l => l[iS + 1] === '–'), larguraOk: linhas.every(l => l.length === ths.length) };
  });
  ok('Previsão de Embarque: coluna "Data da liberação" logo depois de "Sobra liberada" (12 colunas)', t.iS > 0 && t.ths[t.iS + 1] === 'Data da liberação' && t.nCols === 12 && t.larguraOk, t.ths);
  ok('D-AIR / NS-38: "Sobra liberada" só com o valor (200) e a data na coluna ao lado (15/12/2026)', t.comSobra.length === 1 && t.comSobra[0][0] === 'D-AIR 3000L LIQ' && t.comSobra[0][t.iS] === '200' && t.comSobra[0][t.iS + 1] === '15/12/2026', t.comSobra);
  ok('Linhas sem sobra: "–" nas duas colunas', t.semSobraOk);
  // ordenar e filtrar pela data
  await page.evaluate(() => { sortColumnGeneric('embarque', 'devolucaoData'); });
  await page.waitForTimeout(200);
  const ord = await page.evaluate(() => { const tr = document.querySelector('#tbodyEmbarque tr'); return [...tr.children].map(td => td.textContent.trim()); });
  ok('Ordenar por "Data da liberação" põe a linha com data primeiro', ord.includes('15/12/2026'), ord);
  await page.evaluate(() => clearAllFiltersForCtx('embarque'));
  await page.evaluate(() => { const b = document.querySelector("#embarqueContent th button[data-field='devolucaoData']"); b.click(); });
  await page.waitForTimeout(200);
  const filtro = await page.evaluate(() => [...document.querySelectorAll('.col-filter-panel.open label, #colFilterPanel label')].map(l => l.textContent.trim()).filter(Boolean));
  ok('Filtro da coluna lista as datas de liberação', filtro.some(x => /15\/12\/2026/.test(x)), filtro.slice(0, 8));
  await page.keyboard.press('Escape').catch(() => {});
  await page.evaluate(() => { document.querySelectorAll('.col-filter-panel').forEach(p => p.classList.remove('open')); clearAllFiltersForCtx('embarque'); });
  await page.screenshot({ path: OUT + '/casing_v3_embarque.png' });

  // ---- Excel: Exportar embarques por mês
  await page.evaluate(() => abrirExportEmbarque()); await page.waitForTimeout(200);
  const rot = await page.evaluate(() => document.getElementById('expEmbSoComEmbarque').parentElement.textContent.trim());
  ok('Opção do Excel: "Só produtos com embarque necessário ou sobra liberada (> 0)"', /ou sobra liberada/.test(rot), rot);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => { const b = [...document.querySelectorAll('#exportEmbarqueModalBg .btn-red, #exportEmbarqueModalBg button')].find(x => /Exportar/.test(x.textContent) && x.offsetParent); b.click(); })]);
  const arq = path.join(OUT, 'embarques_v3.xls'); await dl.saveAs(arq);
  const xml = fs.readFileSync(arq, 'utf8');
  ok('Excel: cabeçalhos "Sobra liberada" e "Data da liberação" no fim da tabela de cada sonda', /Saldo Final \(Excedente\)<\/Data><\/Cell><Cell ss:StyleID="cab"><Data ss:Type="String">Sobra liberada<\/Data><\/Cell><Cell ss:StyleID="cab"><Data ss:Type="String">Data da liberação/.test(xml));
  ok('Excel: a data vai como DATA de verdade (DateTime 2026-12-15, formato dd/mm/yyyy)', /<Data ss:Type="DateTime">2026-12-15T00:00:00\.000<\/Data>/.test(xml) && /NumberFormat ss:Format="dd\/mm\/yyyy"/.test(xml));
  const wb = XLSX.read(xml, { type: 'string', cellDates: true });
  let achou = null;
  wb.SheetNames.forEach(n => { XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true }).forEach(r => { if (r[1] === 'D-AIR 3000L LIQ' && r[10] === 200) achou = { aba: n, sobra: r[10], data: r[11] instanceof Date ? r[11].toISOString().slice(0, 10) : r[11], emb: r[8] }; }); });
  ok('Excel aberto (SheetJS): D-AIR com Sobra liberada 200 (número) e Data da liberação 15/12/2026 (data)', achou && achou.sobra === 200 && achou.data === '2026-12-15', achou);
  // linha só com sobra (embarque 0) entra com "só com embarque/sobra"; sem nada fica de fora
  const so = await page.evaluate(() => {
    const salvo = window._embarqueRowsCache;
    window._embarqueRowsCache = [
      { sap: '1', nome: 'SO SOBRA', sonda: 'NS-99', backup: false, mes: 1, numOperacoes: 1, consumoTotal: 10, saldoInicial: 60, necessidade: 10, embarque: 0, saldoFinal: 0, devolucao: 50, devolucaoData: '2027-01-20T00:00:00.000Z' },
      { sap: '2', nome: 'NADA', sonda: 'NS-99', backup: false, mes: 1, numOperacoes: 1, consumoTotal: 10, saldoInicial: 10, necessidade: 10, embarque: 0, saldoFinal: 0, devolucao: 0, devolucaoData: null },
    ];
    const x = exportarEmbarquesPorMes({ meses: [1], sondas: ['NS-99'], soComEmbarque: true }); window._embarqueRowsCache = salvo;
    return { so: /SO SOBRA/.test(x), nada: /NADA/.test(x), data: /2027-01-20T00:00:00/.test(x) };
  });
  ok('Excel: produto só com sobra liberada (embarque 0) entra, com a data; produto sem embarque nem sobra fica de fora', so.so && so.data && !so.nada, so);

  // ---- idiomas
  await page.evaluate(() => i18nSetLang('en')); await page.waitForTimeout(300);
  const en = await page.evaluate(() => [...document.getElementById('tbodyEmbarque').closest('table').querySelectorAll('thead th')].map(th => th.textContent.replace(/▾/g, '').trim()));
  ok('Em inglês: "Released surplus" | "Release date"', en.includes('Released surplus') && en[en.indexOf('Released surplus') + 1] === 'Release date', en.slice(-3));
  await page.evaluate(() => i18nSetLang('pt'));
  ok('Sem erros de JavaScript', erros.length === 0, erros);
  await browser.close();
  process.exit(fim() ? 0 : 1);
})();
