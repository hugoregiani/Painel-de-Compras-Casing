// V98 (08/12/2026): arrastar o arquivo sobre a zona do relatório; barrinhas de consumo do Plano em ordem cronológica;
// operação com 100% de risco não conta no Fechar embarque; Estratégia com o estoque das sondas (a bordo × ocioso liberado
// depois do Período de Ociosidade); Demanda de Compra do mês de hoje = Pedidos a Realizar (projetados só do mês seguinte).
const { abrir, checker, SNAP, SAP, OUT } = require('./base');
const fs = require('fs'), path = require('path');
(async () => {
  const { browser, page, erros } = await abrir({ hoje: '2026-11-22T12:00:00' });
  const { ok, fim } = checker();
  const fechar = () => page.evaluate(() => document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open')));
  ok('Versão no topo e no título; V1 (Casing) no histórico', await page.evaluate(() => document.title.includes(APP_VERSAO) && APP_HISTORICO.some(h => h.v === 'V1')));

  // ---------- 1. Barrinhas de consumo do Plano (snapshot 20/11: Nov, Dez, Jan, Fev, Mar, Abr) ----------
  await page.click("button.tab:has-text('Plano de Compra')"); await page.waitForTimeout(300);
  let r = await page.evaluate(SAP => {
    const tr = [...document.querySelectorAll('#tbodyCompras tr, #sec-compras tbody tr')].find(t => t.textContent.includes(SAP.A));
    const sp = tr && tr.querySelector('.months-spark-wrap');
    return sp ? { titulos: [...sp.querySelectorAll('.months-spark .m')].map(b => b.getAttribute('title')), rot: [...sp.querySelectorAll('.months-spark-lbl span')].map(s => s.textContent).join('') } : null;
  }, SAP);
  ok('Barrinhas em ordem cronológica a partir do mês do snapshot (Nov/26 … Abr/27)', r && /^Nov\/26/.test(r.titulos[0]) && /^Dez\/26: 400/.test(r.titulos[1]) && /^Jan\/27/.test(r.titulos[2]) && /^Abr\/27/.test(r.titulos[5]), r);
  ok('Rótulo do mês embaixo de cada barra (12 meses desde a V104: N D J F M A M J J A S O)', r && r.rot === 'NDJFMAMJJASO', r && r.rot);
  r = await page.evaluate(() => { const m = { sap: 'x', unidade: 'GAL', consumo_mensal: { 1: 10, 2: 20, 11: 0, 12: 30, 3: 0, 4: 5 } }; const d = document.createElement('div'); d.innerHTML = monthsBar(m); return [...d.querySelectorAll('.m')].map(b => b.getAttribute('title').split(':')[0]); });
  ok('monthsBar não depende da ordem das chaves (12 antes de 1)', r.join(',') === 'Nov/26,Dez/26,Jan/27,Fev/27,Mar/27,Abr/27', r);

  // ---------- 2. Arrastar e soltar nas zonas de upload ----------
  await page.click("button.tab:has-text('Carregar Dados')"); await page.waitForTimeout(200);
  const b64 = fs.readFileSync(path.join(__dirname, 'ent/2026-11-26/zmbl.xlsx')).toString('base64');
  const earl = (nome, cid) => JSON.stringify({ app: 'EARL Forecast', contratos: [{ id: cid, nome }], db: { rigs: [{ id: 'r38', name: 'T', nomePetrobras: 'NS-38' }],
    plannedJobs: [{ id: 'j' + cid, rigId: 'r38', well: 'W' + cid, tipoOp: 'Cimentação', date: '2026-12-10', contingencia: false, riscoRec: 0, status: 'PLANEJADA', contratoId: cid, casingNeeds: [{ sap: SAP.A, name: 'D-Air', unit: 'gal', qty: 10 }] }], invSondas: [] } });
  r = await page.evaluate(async ({ b64, j1, j2 }) => {
    const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const soltar = (slot, files) => { const el = document.querySelector('.upload-slot[data-slot="' + slot + '"]'); const dt = new DataTransfer(); files.forEach(f => dt.items.add(f));
      el.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true })); const realce = el.classList.contains('drag-over');
      el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); return realce; };
    const out = {};
    out.realce = soltar('zmbl', [new File([bin], 'zmbl.xlsx')]);
    await new Promise(r => setTimeout(r, 1500));
    out.zmbl = document.querySelector('.upload-slot[data-slot="zmbl"]').classList.contains('filled') && !!slotFiles.zmbl;
    out.semRealce = !document.querySelector('.upload-slot[data-slot="zmbl"]').classList.contains('drag-over');
    soltar('forecast', [new File([j1], 'BD.json')]); await new Promise(r => setTimeout(r, 600));
    soltar('forecast', [new File([j2], 'BS.json')]); await new Promise(r => setTimeout(r, 600));
    out.json = (slotWorkbooks.forecast && slotWorkbooks.forecast.arquivos || []).map(a => a.nome).sort().join(',');
    out.texto = document.querySelector('.upload-slot[data-slot="zms5"] .tag-empty').textContent;
    // fora de uma zona: o navegador não abre o arquivo (default cancelado)
    const ev = new DragEvent('drop', { dataTransfer: (() => { const d = new DataTransfer(); d.items.add(new File(['x'], 'a.txt')); return d; })(), bubbles: true, cancelable: true });
    document.body.dispatchEvent(ev); out.foraCancelado = ev.defaultPrevented;
    return out;
  }, { b64, j1: earl('BD II', 'c1'), j2: earl('BS-500', 'c2') });
  ok('Arrastar sobre a zona realça a borda', r.realce, r);
  ok('Soltar o ZMBL na zona carrega e valida o arquivo', r.zmbl && r.semRealce, r);
  ok('Soltar .json no Forecast acumula os contratos (um por vez)', r.json === 'BD.json,BS.json', r.json);
  ok('Texto da zona: "clique ou arraste o arquivo aqui"', r.texto === 'clique ou arraste o arquivo aqui', r.texto);
  ok('Arquivo solto fora de uma zona não abre no navegador', r.foraCancelado, r);
  await page.evaluate(() => clearSlot({ stopPropagation(){} }, 'forecast'));

  // ---------- 3. Fechar embarque: operação com 100% de risco não conta ----------
  r = await page.evaluate(({ SAP, SNAP }) => {
    const ops0 = opsComOverrides(SNAP, CURRENT.raw.operacoes);
    const jobs = ops0.jobs.filter(j => j.sonda === 'NS-38').slice(0, 2);
    const antes = calcularItensEmbarque(ops0, 'NS-38', jobs, false, { bu: {}, sol: {} }, 0, false).find(i => i.sap === SAP.A);
    atualizarOverrideOperacao(SNAP, chaveOverrideOp(jobs[0]), 'risco', 1);
    loadSnapshotIntoView(SNAP);
    const ops = opsComOverrides(SNAP, CURRENT.raw.operacoes);
    const js = ops.jobs.filter(j => j.sonda === 'NS-38').slice(0, 2);
    const depois = calcularItensEmbarque(ops, 'NS-38', js, false, { bu: {}, sol: {} }, 0, false).find(i => i.sap === SAP.A);
    const lista = jobsExportEmbarque().jobs.some(j => j.col === js[0].col);
    embFechar.sonda = 'NS-38'; embFechar.meses = null; renderEmbarqueFechar();
    const badge = /risco 100% — não conta/.test(document.getElementById('embFecharOps').textContent);
    limparOverrideOperacao(SNAP, chaveOverrideOp(js[0])); loadSnapshotIntoView(SNAP);
    return { antes: antes && antes.necessidade, depois: depois && depois.necessidade, firme0: depois && depois.firme[0], lista, badge };
  }, { SAP, SNAP });
  await page.click("button.tab:has-text('Previsão de Embarque')"); await page.evaluate(() => mudarModoEmbarque('fechar')); await page.waitForTimeout(300);
  ok('Sem risco: 2 operações de 400 → necessidade 800', r.antes === 800, r);
  ok('1ª operação com risco 100%: consumo dela = 0 → necessidade 400', r.depois === 400 && r.firme0 === 0, r);
  ok('A operação continua na lista do Fechar embarque, marcada "risco 100% — não conta"', r.lista && r.badge, r);
  await fechar();

  // ---------- 4. Estratégia com o estoque das sondas ----------
  const estr = (ocioso, embarque) => page.evaluate(({ SAP, SNAP, ocioso, embarque }) => {
    localStorage.setItem('casing_periodo_ocioso_v1', String(ocioso)); localStorage.setItem('casing_periodo_embarque_v1', String(embarque));
    const s = loadSnapshots(); s[SNAP].raw.darPorSonda = { rigs: ['NS-38', 'NS-99'], data: { [SAP.A]: { 'NS-38': 600, 'NS-99': 250 } } }; saveSnapshots(s);
    recalcularSnapshot(SNAP, true); loadSnapshotIntoView(SNAP);
    const e = estrategiaPorCadastro(SAP.A);
    return { emMaos: e.emMaos, bordo: e.aBordoSonda, ocioso: e.ociosoSonda, lib: e.diaLiberaOcioso, s0: e.estoqueSondas[0],
      salto: Math.round((e.semPedidos[e.diaLiberaOcioso] - e.semPedidos[e.diaLiberaOcioso - 1] + e.demanda[e.diaLiberaOcioso]) * 100) / 100,
      dez: Math.round(e.demandaMes[1] * 100) / 100, jan: Math.round(e.demandaMes[2] * 100) / 100,
      sondas: e.sondas.map(x => x.rig + ':' + x.retido + '/' + x.ocioso).join(' ') };
  }, { SAP, SNAP, ocioso, embarque });
  r = await estr(180, 0);
  ok('Em mãos = Estoque Disponível do depósito (1.000; a SL 1005 e o estoque das sondas não entram aqui)', r.emMaos === 1000, r);
  ok('Período de Ociosidade 180 d: NS-38 usa os 600 nas operações do período (a bordo); NS-99 sem operação = 250 ocioso', r.bordo === 600 && r.ocioso === 250 && r.sondas === 'NS-38:600/0 NS-99:0/250', r);
  ok('Ocioso entra no depósito no dia 180 (+250), não no dia 0', r.lib === 180 && r.salto === 250, r);
  ok('Embarque necessário abate o estoque a bordo: Dez 400 − 600 = 0; a sobra de 200 fica a bordo (há operação no mês seguinte, dentro do Período de Ociosidade — V105) e Jan pede só 200', r.dez === 0 && r.jan === 200, r);
  ok('Linha "Estoque nas sondas" começa com 850 (600 + 250)', Math.abs(r.s0 - 850) < 0.01, r);
  r = await estr(30, 0);
  ok('Período de Ociosidade 30 d: NS-38 retém só a operação de 15/12 (400) e 200 viram ociosos (+250 da NS-99)', r.bordo === 400 && r.ocioso === 450 && r.lib === 30, r);
  r = await estr(30, 20);
  ok('Período de Embarque 20 d: a op. de 15/01 precisa estar a bordo em 26/12, 11 d depois da op. de 15/12 — a ociosidade recomeça na data da operação (V105), então os 600 ficam a bordo', r.bordo === 600 && r.ocioso === 250, r);
  await page.evaluate(SAP => { localStorage.setItem('casing_periodo_ocioso_v1', '180'); localStorage.setItem('casing_periodo_embarque_v1', '0'); }, SAP);
  await page.evaluate(sap => abrirEstrategiaProduto(sap), SAP.A); await page.waitForTimeout(500);
  r = await page.evaluate(() => { const b = document.getElementById('evEstrategiaBody'); return { kpi: /Estoque nas sondas/.test(b.textContent), linha: !!b.querySelector('polyline[stroke="#17becf"]'), leg: /Estoque nas sondas \(a bordo\)/.test(b.textContent), seta: [...b.querySelectorAll('title')].some(t => /Ocioso em sonda liberado/.test(t.textContent)) }; });
  ok('Estratégia mostra o KPI "Estoque nas sondas", a linha das sondas, a legenda e a seta do ocioso liberado', r.kpi && r.linha && r.leg && r.seta, r);
  await page.screenshot({ path: path.join(OUT, 'v98_estrategia.png') });
  await fechar();

  // ---------- 5. Demanda de Compra: mês de hoje = Pedidos a Realizar ----------
  r = await page.evaluate(({ SAP }) => {
    sincronizarPedidosSugeridos && sincronizarPedidosSugeridos();
    const p = loadPedidos(); p.push({ _id: 'man1', sap: SAP.FI, nome: 'HALAD-413 LIQ', unidade: 'GAL', quantidade: 5600, modal: 'local', status: 'a_realizar', origem: 'manual', criadoEm: new Date().toISOString() });
    localStorage.setItem('casing_pedidos_v1', JSON.stringify(p));
    window._demandaCompraCache = null; const d = calcularDemandaCompra(); const k = '2026-11';
    const ar = {}; loadPedidos().filter(x => x.status === 'a_realizar').forEach(x => { const s = sapCanonicoPedido(x.sap); ar[s] = (ar[s] || 0) + Number(x.quantidade); });
    const dem = {}; d.linhas.forEach(l => { if (l.porMes[k]) dem[l.sap] = l.porMes[k]; });
    const dif = []; new Set([...Object.keys(ar), ...Object.keys(dem)]).forEach(s => { if (Math.abs((ar[s] || 0) - (dem[s] || 0)) > 0.01) dif.push(s); });
    const projNov = d.pedidos.filter(l => l.tipo === 'Projetado' && chaveMesAbs(l.data) === k).length;
    const primeiroProj = d.pedidos.filter(l => l.tipo === 'Projetado').map(l => new Date(l.data).toISOString().slice(0, 10)).sort()[0];
    return { nAR: Object.keys(ar).length, dif, projNov, primeiroProj, fi: dem[SAP.FI], obs: (d.linhas.find(l => l.sap === SAP.FI) || {}).obs };
  }, { SAP });
  ok('Mês de hoje (Nov/26) da Demanda de Compra = Pedidos a Realizar, produto a produto', r.nAR >= 2 && r.dif.length === 0, r);
  ok('Nenhum pedido projetado no mês de hoje; o 1º projetado é a partir de 01/12', r.projNov === 0 && r.primeiroProj >= '2026-12-01', r);
  ok('Pedido manual de produto de Fabricação Interna (HALAD-413 LIQ 5.600) entra no mês de hoje, com observação', r.fi === 5600 && /pedido manual/.test(r.obs), r);
  await page.click("button.tab:has-text('Demanda')"); await page.waitForTimeout(300);
  await page.evaluate(() => mudarModoDemanda('compra')); await page.waitForTimeout(500);
  ok('Sub-aba Demanda de Compra desenha sem erro', await page.evaluate(() => document.querySelectorAll('#tbodyDemandaCompra tr').length > 0));

  // ---------- 6. Idioma ----------
  await page.evaluate(() => i18nSetLang('en')); await page.click("button.tab:has-text('Load Data')").catch(() => {}); await page.waitForTimeout(300);
  ok('[en] zona de upload traduzida ("click or drop the file here")', await page.evaluate(() => /click or drop the file here/.test(document.getElementById('uploadGrid').textContent)));
  await page.evaluate(() => i18nSetLang('pt'));
  ok('Sem erros de JavaScript', erros.length === 0, erros);
  const tudo = fim(); await browser.close(); process.exit(tudo ? 0 : 1);
})();
