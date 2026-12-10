// Casing V2 (10/12/2026), pedidos do usuário:
// (1) Air Consol pelo estoque ZERO no almoxarifado (não pelo estoque mínimo) — Plano de Compra, Pedidos a Realizar e Estratégia;
// (2) "Depósito" → "Almoxarifado" (e "almacén" em espanhol);
// (3) Cadastro: "⬇ Exportar Excel" e a planilha volta por "⬆ Inserir dados (Excel)" (inclusive origem/cobertura/embalagem/modal);
// (4) aba Indicadores em primeiro;
// (5) barra superior: exportar/importar vários snapshots de uma vez (o formato do painel e o da ferramenta local);
// (6) itens do Cadastro copiados para as Variantes (classificados neles mesmos).
const { abrir, checker, SNAP, SAP, OUT } = require('./base');
const fs = require('fs'), path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const RAIZ = path.resolve(__dirname, '..');
const XLSX = require(path.join(RAIZ, 'ferramenta-local/node_modules/xlsx'));
const XLSX_JS = path.join(RAIZ, 'ferramenta-local/node_modules/xlsx/dist/xlsx.full.min.js');
const fecharModais = page => page.evaluate(() => document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open')));
const HOJE = '2026-11-26T12:00:00Z';

(async () => {
  const { ok, fim } = checker();
  const { browser, page, erros } = await abrir({ hoje: HOJE });

  // ---------------- (4) Indicadores em primeiro
  const abas = await page.$$eval('button.tab', b => b.map(x => ({ t: x.textContent.trim(), a: x.classList.contains('active') })));
  ok('Indicadores é a primeira aba da barra (o painel continua abrindo no Plano de Compra)', abas[0].t === 'Indicadores' && abas[1].t === 'Plano de Compra' && abas[1].a, abas.slice(0, 3));

  // ---------------- (1) Air Consol pelo estoque zero no almoxarifado
  // D-AIR: 1.000 GAL no almoxarifado, mínimo 500, 400 GAL/mês a partir de 15/12/26 (NS-38). Snapshot 20/11, hoje 26/11.
  const air60 = await page.evaluate((SAP) => {
    const e = estrategiaPorCadastro(SAP.A);
    const air = e.opcoesModal.find(o => o.modal === 'air');
    // regra antiga (mínimo): o que o card pediria para não ficar abaixo do mínimo entre a chegada do Air e a do Ocean
    let mn = Infinity; for (let j = e.dHoje + 30; j <= e.dHoje + e.LT - 1; j++) mn = Math.min(mn, e.semPedidos[j]);
    const ped = loadPedidos().find(p => p.status === 'a_realizar' && p.origem === 'plano' && p.sap === SAP.A);
    return { LT: e.LT, airInd: e.airIndicado, zero: e.diaZeroAlmox, dHoje: e.dHoje, adicional: air.adicional, antigo: Math.max(0, e.safety - mn), modalPlano: ped && ped.modal, info: window._airAlmox[SAP.A] };
  }, SAP);
  ok('D-AIR (lead time 60 d): o almoxarifado fica abaixo do mínimo antes do Ocean chegar (a regra antiga pediria Air), mas NÃO zera → sem Air', air60.antigo > 0 && air60.adicional === 0 && air60.airInd === false && air60.zero > air60.dHoje + air60.LT, air60);
  ok('Plano de Compra / Pedidos a Realizar: sugestão do D-AIR vai por Ocean', air60.modalPlano === 'ocean' && air60.info && air60.info.airIndicado === false, air60);

  await page.evaluate((SAP) => { const c = loadCadastro(); c.find(p => p.sap === SAP.A).leadtime = 120; saveCadastro(c); recalcularSnapshot(loadSnapAtual(), true); }, SAP);
  await page.waitForTimeout(300);
  const air120 = await page.evaluate((SAP) => {
    const e = estrategiaPorCadastro(SAP.A);
    const ped = loadPedidos().find(p => p.status === 'a_realizar' && p.origem === 'plano' && p.sap === SAP.A);
    const m = CURRENT.materiais.find(x => x.sap === SAP.A);
    // dia em que o almoxarifado zera, conferido à mão: 1.000 − embarques (400/mês espalhados no mês) < 0
    let zero = null; for (let j = e.dHoje; j < e.H; j++) if (e.semNovos[j] < -1e-6) { zero = j; break; }
    let mn = Infinity; for (let j = e.dHoje + 30; j <= e.dHoje + e.LT - 1; j++) mn = Math.min(mn, e.semNovos[j]);
    return { airInd: e.airIndicado, zero: e.diaZeroAlmox, zeroMao: zero, dHoje: e.dHoje, LT: e.LT, ponte: e.qtdPonteAir, ponteMao: Math.ceil(-mn - 1e-9), modalPlano: ped && ped.modal, qtdPlano: ped && ped.quantidade, compra: m.quanto_comprar_novo, zeraEm: fmtDataCurta(window._airAlmox[SAP.A].zeraEm) };
  }, SAP);
  ok('D-AIR (lead time 120 d): o almoxarifado zera em 15/02/27 (dia 87), antes do Ocean feito hoje chegar (26/03/27) → Air indicado', air120.airInd && air120.zero === air120.zeroMao && air120.zeraEm === '15/02/27' && air120.zero < air120.dHoje + air120.LT, air120);
  ok('Ponte Air = o que falta para o almoxarifado não zerar até a chegada do Ocean (sem o estoque mínimo)', air120.ponte > 0 && air120.ponte === air120.ponteMao, air120);
  ok('Plano de Compra: a sugestão do D-AIR em Pedidos a Realizar vai por Air Consol, com a quantidade do Plano', air120.modalPlano === 'air' && air120.qtdPlano === air120.compra && air120.compra > 0, air120);
  await page.click("button.tab:has-text('Plano de Compra')"); await page.waitForTimeout(300);
  const selo = await page.evaluate((SAP) => { const tr = [...document.querySelectorAll('#tbody tr, table tbody tr')].find(t => t.textContent.includes('D-AIR')); const b = tr && [...tr.querySelectorAll('.badge')].find(x => /Air Consol/.test(x.textContent)); return b ? b.title : null; }, SAP);
  ok('Plano de Compra: selo "✈ Air Consol" na linha, com a data em que o almoxarifado zera', !!selo && /zera em 15\/02\/27/.test(selo), selo);
  await page.click("button.tab:has-text('Pedidos')"); await page.waitForTimeout(300);
  const seloPed = await page.evaluate(() => { const tr = [...document.querySelectorAll('#tbodyPedidosARealizar tr')].find(t => t.textContent.includes('D-AIR')); return tr ? tr.textContent : ''; });
  ok('Pedidos a Realizar: a linha do D-AIR mostra "✈ Air Consol" (e não mais "Urgente — recomenda-se Air Consol")', /✈ Air Consol/.test(seloPed) && !/recomenda-se Air Consol/.test(seloPed), seloPed.slice(0, 200));
  // usuário troca a sugestão para Ocean: a Estratégia passa a pedir a ponte aérea "a mais" (só até não zerar)
  const ponteCard = await page.evaluate((SAP) => {
    const p = loadPedidos().find(x => x.status === 'a_realizar' && x.origem === 'plano' && x.sap === SAP.A);
    atualizarPedido(p._id, 'modal', 'ocean');
    const e = estrategiaPorCadastro(SAP.A); const air = e.opcoesModal.find(o => o.modal === 'air');
    return { adicional: air.adicional, ponte: e.qtdPonteAir, modal: loadPedidos().find(x => x._id === p._id).modal };
  }, SAP);
  ok('Com a sugestão trocada para Ocean, o card do Air na Estratégia pede só a ponte até o Ocean chegar (= ponte do almoxarifado zerado)', ponteCard.modal === 'ocean' && ponteCard.adicional > 0 && Math.abs(ponteCard.adicional - ponteCard.ponte) < 0.01, ponteCard);
  await page.evaluate((SAP) => abrirEstrategiaProduto(SAP.A), SAP); await page.waitForTimeout(500);
  const est = await page.evaluate(() => document.getElementById('evEstrategiaBody').textContent);
  ok('Estratégia: aviso "Air Consol indicado — … o almoxarifado zera em 15/02/27" e KPIs com "almoxarifado"', /Air Consol indicado/.test(est) && /almoxarifado zera em 15\/02\/27/.test(est) && /Em mãos \(almoxarifado\)/.test(est), est.slice(0, 120));
  await page.screenshot({ path: OUT + '/casing_v2_estrategia_air.png' });
  await fecharModais(page);

  // ---------------- (2) Almoxarifado
  const dep = await page.evaluate(() => (document.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g, '').match(/ep[óÓ]sito/g) || []).length
    + Object.keys(I18N_DIC).filter(k => /ep[óÓ]sito/.test(k)).length);
  ok('Nenhum "Depósito/depósito" sobrou na tela nem no dicionário de idiomas', dep === 0, dep);
  await page.evaluate(() => i18nSetLang('es')); await page.waitForTimeout(300);
  await page.evaluate((SAP) => abrirEstrategiaProduto(SAP.A), SAP); await page.waitForTimeout(500);
  const es = await page.evaluate(() => document.getElementById('evEstrategiaBody').textContent);
  ok('Em espanhol: "En mano (almacén)"', /En mano \(almacén\)/.test(es), es.slice(0, 150));
  await fecharModais(page);
  await page.evaluate(() => i18nSetLang('pt')); await page.waitForTimeout(200);

  // ---------------- (6) Cadastro → Variantes
  const v0 = await page.evaluate(() => ({ n: loadVariantes().length, faltavam: loadCadastro().filter(p => !loadVariantes().some(v => String(v.sap) === String(p.sap))).map(p => String(p.sap)) }));
  const compraAntes = await page.evaluate((SAP) => CURRENT.materiais.find(m => m.sap === SAP.A).quanto_comprar_novo, SAP);
  await page.click("button.tab:has-text('Banco de Dados')"); await page.waitForTimeout(200);
  await page.evaluate(() => mostrarDbSecao ? mostrarDbSecao('variantes') : null).catch(() => {});
  await page.evaluate(() => copiarCadastroParaVariantesTela()); await page.waitForTimeout(200);
  const v1 = await page.evaluate((faltavam) => { const vs = loadVariantes(); return { n: vs.length,
    todos: loadCadastro().every(p => vs.some(v => String(v.sap) === String(p.sap) && String(v.classificacao) === String(p.sap))),
    novos: faltavam.every(sap => { const p = loadCadastro().find(x => String(x.sap) === sap), v = vs.find(x => String(x.sap) === sap); return v && v.descricaoSap === p.nome && v.unidadeSap === p.unidade && Number(v.fator) === 1; }) }; }, v0.faltavam);
  ok('"⇣ Copiar do Cadastro": cada item do Cadastro passa a ter a sua linha nas Variantes, classificada nele mesmo (os novos com descrição/unidade do Cadastro, fator 1)', v1.todos && v1.novos && v0.faltavam.length > 0 && v1.n === v0.n + v0.faltavam.length, { v0, v1 });
  await fecharModais(page);
  const v2 = await page.evaluate(() => { const n0 = loadVariantes().length; const add = copiarCadastroParaVariantes(); return { add, igual: loadVariantes().length === n0 }; });
  ok('Copiar de novo não duplica nem altera as linhas existentes', v2.add === 0 && v2.igual, v2);
  const compraDepois = await page.evaluate((SAP) => { recalcularSnapshot(loadSnapAtual(), true); return CURRENT.materiais.find(m => m.sap === SAP.A).quanto_comprar_novo; }, SAP);
  ok('Variantes próprias não mudam o cálculo (Compra do D-AIR igual)', Math.abs(compraAntes - compraDepois) < 0.001, { compraAntes, compraDepois });
  const inc = await page.evaluate(() => { const r = incluirCasingNoCadastro([{ sap: '999001', nome: 'PECA TESTE V2', unidade: 'EA' }]); const v = loadVariantes().find(x => x.sap === '999001'); return { novos: r.novos, v: v && v.classificacao }; });
  ok('Item de Casing incluído do EARL também entra nas Variantes', inc.novos === 1 && inc.v === '999001', inc);

  // ---------------- (3) Exportar Cadastro (Excel) e trazer de volta
  await page.evaluate((SAP) => { const c = loadCadastro(); const p = c.find(x => x.sap === SAP.B); Object.assign(p, { leadtime: 45, origem: 'local', modalPreferido: 'air', embalagemMinima: 50, coberturaPedidoDias: 60, backup: true }); saveCadastro(c); renderCadastro(); }, SAP);
  await page.evaluate(() => { const b = [...document.querySelectorAll('.db-pill, .pill-toggle button, button')].find(x => /^Cadastro/.test(x.textContent.trim()) && x.offsetParent); if (b) b.click(); });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.getElementById('btnExportarCadastroExcel').click())]);
  const arqCad = path.join(OUT, 'cadastro_v2.xls'); await dl.saveAs(arqCad);
  const wb = XLSX.readFile(arqCad); const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 });
  const cab = rows[2] || []; const wg = rows.find(r => String(r[0]) === SAP.B) || [];
  ok('Exportar Excel: planilha com os ' + 6 + ' itens do Cadastro e as colunas do Cadastro', /cadastro_casing_\d{4}-\d{2}-\d{2}\.xls/.test(dl.suggestedFilename()) && cab.join('|') === 'SAP|Descrição|Unidade|Lead Time (dias)|Estoque Mínimo|Fornecedor Interno|Fabricação Interna|Backup|Origem|Cobertura por pedido (dias)|Embalagem mínima|Modal preferido' && rows.length - 3 === 6, { cab, n: rows.length - 3, nome: dl.suggestedFilename() });
  ok('Exportar Excel: WG-17 com lead time 45, mínimo 2.000, Backup Sim, Local, 60 d, embalagem 50, Air Consol', Number(wg[3]) === 45 && Number(wg[4]) === 2000 && wg[7] === 'Sim' && wg[8] === 'Local' && Number(wg[9]) === 60 && Number(wg[10]) === 50 && wg[11] === 'Air Consol', wg);
  await page.evaluate((SAP) => { const c = loadCadastro(); const p = c.find(x => x.sap === SAP.B); Object.assign(p, { leadtime: 0, origem: 'manufatura', modalPreferido: '', embalagemMinima: 0, coberturaPedidoDias: 30, backup: false }); saveCadastro(c); }, SAP);
  await page.setInputFiles('#cadImportInput', arqCad); await page.waitForTimeout(800);
  const volta = await page.evaluate((SAP) => { const p = loadCadastro().find(x => x.sap === SAP.B); return { lt: p.leadtime, o: p.origem, m: p.modalPreferido, e: p.embalagemMinima, c: p.coberturaPedidoDias, b: p.backup, msg: document.getElementById('cadImportMsg').textContent, n: loadCadastro().length }; }, SAP);
  ok('A planilha exportada volta por "⬆ Inserir dados (Excel)" com todos os campos (6 atualizados, nenhum novo)', volta.lt === 45 && volta.o === 'local' && volta.m === 'air' && volta.e === 50 && volta.c === 60 && volta.b === true && volta.n === 6 && /0 produto\(s\) novo\(s\), 6 atualizado\(s\)/.test(volta.msg), volta);

  // ---------------- (5) Exportar / importar snapshots
  await page.evaluate((SNAP) => {
    const s = loadSnapshots(); const c = JSON.parse(JSON.stringify(s[SNAP])); s['2026-12-01'] = c; saveSnapshots(s); recalcularSnapshot('2026-12-01', true);
    const ov = loadOperacoesOverrides(); const col = s[SNAP].raw.operacoes.jobs[0].col; ov[SNAP] = { [col]: { risco: 0.5 } }; saveOperacoesOverrides(ov);
  }, SNAP);
  await fecharModais(page);
  await page.click('#btnExportarSnapshots'); await page.waitForTimeout(200);
  const lista = await page.$$eval('#snapExportLista input', l => l.map(x => ({ v: x.value, c: x.checked })));
  ok('Barra superior: "⬇ Exportar snapshots" lista os snapshots salvos, todos marcados', lista.length === 2 && lista.every(x => x.c) && lista[0].v === SNAP, lista);
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#snapExportBtn')]);
  const arqSnap = path.join(OUT, dl2.suggestedFilename()); await dl2.saveAs(arqSnap);
  const exp = JSON.parse(fs.readFileSync(arqSnap, 'utf8'));
  ok('Arquivo exportado: um .json com os 2 snapshots e as edições de risco/contingência', exp.tipo === 'snapshots' && Object.keys(exp.snapshots).join(',') === SNAP + ',2026-12-01' && exp.overridesOperacoes[SNAP] && /snapshots_casing_2026-11-20_a_2026-12-01_\(2\)\.json/.test(dl2.suggestedFilename()), { nome: dl2.suggestedFilename(), keys: Object.keys(exp.snapshots), ov: Object.keys(exp.overridesOperacoes) });
  // só um marcado
  await fecharModais(page);
  await page.click('#btnExportarSnapshots'); await page.waitForTimeout(200);
  await page.evaluate(() => marcarTodosSnapshotsIO('snapExportLista', false));
  await page.check('#snapExportLista input[value="2026-12-01"]');
  const [dl3] = await Promise.all([page.waitForEvent('download'), page.click('#snapExportBtn')]);
  ok('Exportar só um snapshot: snapshot_casing_2026-12-01.json', dl3.suggestedFilename() === 'snapshot_casing_2026-12-01.json', dl3.suggestedFilename());
  const ref = await page.evaluate((SAP) => ({ compra: CURRENT.materiais.find(m => m.sap === SAP.A).quanto_comprar_novo }), SAP);
  // ferramenta local (formato antigo) + arquivo inválido + EARL
  const arqLocal = path.join(OUT, 'local_2026-10-15.json'); fs.writeFileSync(arqLocal, JSON.stringify({ mesRef: '2026-10-15', generated_at: '2026-10-15T00:00:00Z', divergencia: [], raw: exp.snapshots[SNAP].raw }));
  const arqRuim = path.join(OUT, 'ruim.json'); fs.writeFileSync(arqRuim, '{"x":');
  const arqEarl = path.join(OUT, 'earl_fake.json'); fs.writeFileSync(arqEarl, JSON.stringify({ app: 'EARL Forecast', db: { plannedJobs: [], rigs: [] } }));
  const cadSint = await page.evaluate(() => loadCadastro());
  await browser.close();

  // navegador novo (outro computador): importa vários arquivos de uma vez
  {
    const b2 = await chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
    const p2 = await b2.newPage({ viewport: { width: 1440, height: 950 } });
    const er2 = []; p2.on('pageerror', e => er2.push(e.message));
    await p2.clock.setFixedTime(new Date(HOJE));
    await p2.route('**/xlsx.full.min.js', r => r.fulfill({ path: XLSX_JS, contentType: 'application/javascript' }));
    await p2.goto('file://' + path.join(RAIZ, 'painel_compras_casing.html'));
    await p2.waitForFunction(() => typeof window.loadCadastro === 'function'); await p2.waitForTimeout(800);
    await p2.evaluate(cad => { saveCadastro(cad); savePlantFilterList(['163B']); }, cadSint);
    const antes = await p2.evaluate(() => ({ n: Object.keys(loadSnapshots()).length, hdr: document.getElementById('hdrSnapshot').textContent }));
    await p2.setInputFiles('#snapImportTopo', [arqSnap, arqLocal, arqRuim, arqEarl]); await p2.waitForTimeout(600);
    const modal = await p2.evaluate(() => ({ aberto: document.getElementById('snapImportModalBg').classList.contains('open'), itens: [...document.querySelectorAll('#snapImportLista .snap-io-item')].map(x => x.querySelector('.mono').textContent), erros: document.getElementById('snapImportErros').textContent, btn: document.getElementById('snapImportBtn').textContent }));
    ok('"⬆ Importar snapshots" com 4 arquivos de uma vez: acha os 3 snapshots (2 do painel + 1 da ferramenta local) e avisa o inválido e o do EARL', antes.n === 0 && modal.aberto && modal.itens.join(',') === '2026-10-15,2026-11-20,2026-12-01' && /ruim\.json: não é um arquivo \.json válido/.test(modal.erros) && /earl_fake\.json: é o arquivo do EARL Forecast/.test(modal.erros) && modal.btn === '⬆ Importar (3)', { antes, modal });
    await p2.click('#snapImportBtn'); await p2.waitForTimeout(1200);
    const dep = await p2.evaluate((SAP) => { const s = loadSnapshots(); return { keys: Object.keys(s).sort(), atual: loadSnapAtual(), hdr: document.getElementById('hdrSnapshot').textContent, compra: (CURRENT.materiais.find(m => m.sap === SAP.A) || {}).quanto_comprar_novo, mats: s['2026-10-15'].materiais.length, ov: !!loadOperacoesOverrides()['2026-11-20'], lista: document.getElementById('snapList').textContent }; }, SAP);
    ok('Importados e recalculados com o Cadastro deste navegador: 3 snapshots, o mais recente em uso', dep.keys.join(',') === '2026-10-15,2026-11-20,2026-12-01' && dep.atual === '2026-12-01' && /2026-12-01/.test(dep.hdr) && dep.mats === 6 && /2026-10-15/.test(dep.lista), dep);
    ok('Mesmo resultado do navegador de origem (Compra do D-AIR) e edições de risco/contingência trazidas junto', Math.abs(dep.compra - ref.compra) < 0.001 && dep.ov, { dep: dep.compra, ref: ref.compra, ov: dep.ov });
    await p2.evaluate(() => document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open'))); // fecha o aviso do resultado
    await p2.setInputFiles('#snapImportTopo', [arqLocal]); await p2.waitForTimeout(500);
    const subst = await p2.evaluate(() => document.getElementById('snapImportLista').textContent);
    ok('Importar de novo uma data já salva avisa "substitui o salvo"', /substitui o salvo/.test(subst), subst);
    await p2.screenshot({ path: OUT + '/casing_v2_importar_snapshots.png' });
    await p2.click('#snapImportModalBg .btn-ghost:has-text("Cancelar")');
    ok('Cancelar não grava nada (continua com os 3 snapshots)', await p2.evaluate(() => Object.keys(loadSnapshots()).length === 3 && !document.getElementById('snapImportModalBg').classList.contains('open')));
    ok('Sem erros de JavaScript no navegador novo', er2.length === 0, er2);
    await b2.close();
  }
  ok('Sem erros de JavaScript', erros.length === 0, erros);
  process.exit(fim() ? 0 : 1);
})();
