// Casing V1 (10/12/2026): painel de Compras de Casing Equipment criado a partir do de Químicos V107.
// (1) app limpo: Cadastro padrão = banco de Casing do EARL (101 itens em EA), dados com chaves casing_, aba Shop, versão V1;
// (2) .json do EARL Forecast: lê casingNeeds (não chems), inventário das sondas (invSondas) com os itens de Casing,
//     aviso dos itens de Casing fora do Cadastro + "Incluir no Cadastro", e "⬆ Importar JSON" do Banco de Dados;
// (3) Shop: conjunto = soma de 1 a 3 componentes, necessidade do conjunto vira demanda dos componentes (× qtd por conjunto),
//     Sugestão de Montagem, Solicitar Montagem (e-mail, referência única, ajuste com histórico) e a Estratégia do conjunto.
const { abrir, checker, OUT } = require('./base');
const fs = require('fs'), path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const RAIZ = path.resolve(__dirname, '..');
const XLSX_JS = path.join(RAIZ, 'ferramenta-local/node_modules/xlsx/dist/xlsx.full.min.js');
const CONJ = '900100', C1 = '900101', C2 = '900102';
const fecharModais = page => page.evaluate(() => document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open')));

(async () => {
  const { ok, fim } = checker();
  // ---------------- (1) app limpo
  {
    const browser = await chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
    const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
    const erros = []; page.on('pageerror', e => erros.push(e.message));
    await page.route('**/xlsx.full.min.js', r => r.fulfill({ path: XLSX_JS, contentType: 'application/javascript' }));
    await page.goto('file://' + path.join(RAIZ, 'painel_compras_casing.html'));
    await page.waitForFunction(() => typeof window.loadCadastro === 'function'); await page.waitForTimeout(800);
    const r = await page.evaluate(() => { const c = loadCadastro(); const ks = Object.keys(localStorage);
      return { n: c.length, todosEA: c.every(p => p.unidade === 'EA'), primeiro: (c.find(p => p.sap === '103101982') || {}).nome, leadZero: c.every(p => !p.leadtime && !p.safety),
        semCompras: !ks.some(k => k.startsWith('compras_')), comCasing: ks.filter(k => k.startsWith('casing_')).length, variantes: loadVariantes().length, varProprias: loadVariantes().filter(v => String(v.classificacao) === String(v.sap)).length, versao: APP_VERSAO, lbp: loadLbpProdutos().length,
        titulo: document.title, badge: document.getElementById('appVersaoBadge').textContent, abas: [...document.querySelectorAll('button.tab')].map(b => b.textContent.trim()) }; });
    ok('App limpo: Cadastro = banco de Casing do EARL (101 itens, todos EA, lead time/estoque mínimo a preencher)', r.n === 101 && r.todosEA && r.leadZero && /^ASSY BAF,BYP,9-5\/8/.test(r.primeiro), r);
    ok('Dados no navegador só com chaves casing_ (nada compras_ — não mistura com o painel de químicos)', r.semCompras && r.comCasing > 0, r);
    ok('Variantes = os 101 itens do Cadastro, cada um classificado nele mesmo (V2); nenhum conjunto do Shop pré-cadastrado', r.variantes === 101 && r.varProprias === 101 && r.lbp === 0, r);
    ok('Título e versão atuais (Casing Equipment · V…); aba Shop no lugar da LBP', r.titulo.endsWith('Casing Equipment · ' + r.versao) && r.badge === r.versao && r.abas.includes('Shop') && !r.abas.includes('LBP'), r);
    ok('App limpo sem erros de JavaScript', erros.length === 0, erros);
    await browser.close();
  }

  // ---------------- (2) .json do EARL Forecast com casingNeeds
  const { browser, page, erros } = await abrir();
  await page.evaluate(({ CONJ, C1, C2 }) => {
    saveCadastro([
      { sap: CONJ, nome: 'CONJUNTO TESTE', unidade: 'EA', leadtime: 0, safety: 0, baroid: false, backup: false, fabricacaoInterna: true },
      { sap: C1, nome: 'COMPONENTE A', unidade: 'EA', leadtime: 30, safety: 0, baroid: false, backup: false, fabricacaoInterna: false },
      { sap: C2, nome: 'COMPONENTE B', unidade: 'EA', leadtime: 30, safety: 0, baroid: false, backup: false, fabricacaoInterna: false },
    ]); resetVariantCache();
  }, { CONJ, C1, C2 });
  const J = path.join(OUT, 'EARL_FORECAST_casing.json');
  const job = (id, well, date, casingNeeds, chems) => ({ id, rigId: 'r38', well, tipoOp: 'Revestimento', date, contingencia: false, riscoRec: 0, status: 'PLANEJADA', titulo: 'Op ' + well, casingNeeds, chems });
  fs.writeFileSync(J, JSON.stringify({ app: 'EARL Forecast', versao: 'teste', contratos: [{ nome: 'BD-II' }], db: {
    rigs: [{ id: 'r38', name: 'Takatsugu J', nomePetrobras: 'NS-38' }],
    casingEquip: [{ sap: C1, name: 'COMPONENTE A', unit: 'EA' }, { sap: '999998', name: 'CENTRALIZADOR NOVO', unit: 'EA' }],
    plannedJobs: [
      job('j1', 'W1', '2026-12-10', [{ sap: C1, name: 'COMPONENTE A', unit: 'EA', qty: 4 }, { sap: '999999', name: 'SAPATA NOVA', unit: 'EA', qty: 1 }], [{ sap: C2, name: 'QUIMICO', unit: 'gal', qty: 99 }]),
      job('j2', 'W2', '2027-01-10', [{ sap: C1, name: 'COMPONENTE A', unit: 'EA', qty: 2 }, { sap: C2, name: 'COMPONENTE B', unit: 'EA', qty: 3, cont: true }], []),
    ],
    invSondas: [{ id: 'i1', rigId: 'r38', data: '2026-11-25', itens: [{ sap: C1, nome: 'COMPONENTE A', unid: 'EA', qtd: 3 }], casing: [{ sap: C2, name: 'COMPONENTE B', unit: 'EA', qty: 2 }] }],
  } }));
  const D = path.join(__dirname, 'ent/2026-11-26/');
  await page.click("button.tab:has-text('Carregar Dados')");
  for (const s of ['zmbl', 'zmqmv', 'zms5']) await page.setInputFiles('#f-' + s, D + s + '.xlsx');
  await page.setInputFiles('#f-forecast', J); await page.waitForTimeout(600);
  const av = await page.evaluate(() => ({ faltando: (window._casingForecastFaltando || []).map(c => c.sap).sort(), texto: document.querySelector('.upload-slot[data-slot="forecast"]').textContent }));
  ok('Forecast .json: aviso dos itens de Casing fora do Cadastro (do banco 999998 e das operações 999999)', av.faltando.join() === '999998,999999' && /Casing fora do Cadastro/.test(av.texto) && /Incluir no Cadastro/.test(av.texto), av);
  await page.click(".upload-slot[data-slot='forecast'] button:has-text('Incluir no Cadastro')"); await page.waitForTimeout(300);
  const inc = await page.evaluate(() => { const c = loadCadastro(); const n = c.find(p => p.sap === '999998'); return { n: c.length, novo: n && n.nome + ' ' + n.unidade, ops: !!c.find(p => p.sap === '999999'), aviso: /Casing fora do Cadastro/.test(document.querySelector('.upload-slot[data-slot="forecast"]').textContent) }; });
  ok('"+ Incluir no Cadastro" inclui os 2 itens (EA) e o aviso some', inc.n === 5 && inc.novo === 'CENTRALIZADOR NOVO EA' && inc.ops && !inc.aviso, inc);
  await fecharModais(page);
  await page.fill('#snapMes', '2026-11-26'); await page.dispatchEvent('#snapMes', 'change');
  await page.waitForFunction(() => !document.getElementById('btnProcessar').disabled, null, { timeout: 10000 }).catch(() => {});
  await page.click('#btnProcessar'); await page.waitForTimeout(1500); await fecharModais(page);
  const fj = await page.evaluate(({ C1, C2 }) => { const s = loadSnapshots()['2026-11-26']; const ops = s.raw.operacoes; const soma = sap => Object.values(ops.matrix[sap] || {}).reduce((a, b) => a + b, 0);
    return { c1: soma(C1), c2: soma(C2), novo: soma('999999'), dar1: (s.raw.darPorSonda.data[C1] || {})['NS-38'], dar2: (s.raw.darPorSonda.data[C2] || {})['NS-38'], cen2: JSON.stringify((ops.cenarios || {})[C2] || {}) }; }, { C1, C2 });
  ok('Operações: consumo de Casing vem de casingNeeds (A = 4 + 2; o químico em chems não entra)', fj.c1 === 6 && fj.novo === 1, fj);
  ok('Contingência de Casing segue a regra (B só como contingência: necessidade 3, consumo firme 0)', fj.c2 === 3 && /"c":3/.test(fj.cen2) && /"f":0/.test(fj.cen2), fj);
  ok('Inventário das sondas (invSondas): os itens de Casing da contagem entram no DAR (A = 3, B = 2)', fj.dar1 === 3 && fj.dar2 === 2, fj);
  const J2 = path.join(OUT, 'EARL_banco_casing.json');
  fs.writeFileSync(J2, JSON.stringify({ app: 'EARL', db: { casingEquip: [{ sap: C1, name: 'COMPONENTE A', unit: 'EA' }, { sap: '999997', name: 'COLAR NOVO', unit: 'EA' }] } }));
  await page.setInputFiles('#cadImportJson', J2); await page.waitForTimeout(400);
  const imp = await page.evaluate(() => ({ n: loadCadastro().length, novo: !!loadCadastro().find(p => p.sap === '999997'), msg: document.getElementById('confirmModalMsg').textContent }));
  ok('Banco de Dados "⬆ Importar JSON" com o .json do EARL inclui só o que falta (1 novo, 1 já cadastrado)', imp.n === 6 && imp.novo && /1 incluído/.test(imp.msg), imp);
  await fecharModais(page);

  // ---------------- (3) Shop: cenário — conjunto (Fabricação Interna) = 1 A + 2 B; 8 operações de 2 conjuntos na NS-38
  await page.evaluate(({ CONJ, C1, C2 }) => {
    const SNAP = '2026-11-20'; const s = loadSnapshots();
    const raw = s[SNAP].raw;
    raw.zmbl.rows = [['163B', '1111', CONJ, 'CONJUNTO', 'EA', 3, 100, 'USD'], ['163B', '1111', C1, 'A', 'EA', 5, 40, 'USD'], ['163B', '1111', C2, 'B', 'EA', 4, 30, 'USD']];
    const jobs = [], matrix = { [CONJ]: {} }; let col = 6;
    ['2026-12-15', '2027-01-15', '2027-02-15', '2027-03-15', '2027-04-15', '2027-05-15', '2027-06-15', '2027-07-15'].forEach((dt, i) => {
      jobs.push({ col, sonda: 'NS-38', poco: 'P' + i, operacao: 'Op' + i, data: dt + 'T00:00:00.000Z', mes: Number(dt.slice(5, 7)), contingencia: false, risco: 0, status: 'Previsto' });
      matrix[CONJ][col] = 2; col++;
    });
    raw.operacoes = { jobs, matrix, matrizBruta: JSON.parse(JSON.stringify(matrix)) }; delete raw.forecastJson;
    raw.darPorSonda = { rigs: ['NS-38'], data: {} };
    saveSnapshots(s); localStorage.setItem('casing_snapshot_atual_v1', SNAP); recalcularSnapshot(SNAP, true); loadSnapshotIntoView(SNAP);
    document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open'));
  }, { CONJ, C1, C2 });
  await page.click("button.tab:has-text('Shop')");
  await page.click("button:has-text('+ Adicionar conjunto')");
  await page.fill('#lpmSapFinal', CONJ); await page.dispatchEvent('#lpmSapFinal', 'change');
  const auto = await page.evaluate(() => ({ nome: document.getElementById('lpmProdutoFinal').value, un: document.getElementById('lpmUnFinal').value, linhas: document.querySelectorAll('#lpmComponentesBody tr').length }));
  ok('Adicionar conjunto: nome e unidade vêm do Cadastro pelo SAP; abre com 2 linhas de componente', auto.nome === 'CONJUNTO TESTE' && auto.un === 'EA' && auto.linhas === 2, auto);
  const linha = i => `#lpmComponentesBody tr:nth-child(${i})`;
  await page.fill(linha(1) + ' td:nth-child(1) input', C1); await page.dispatchEvent(linha(1) + ' td:nth-child(1) input', 'change');
  await page.fill(linha(2) + ' td:nth-child(1) input', C2); await page.dispatchEvent(linha(2) + ' td:nth-child(1) input', 'change');
  await page.fill(linha(2) + ' td:nth-child(4) input', '2');
  await page.click('#lpmAddComponenteBtn');
  const lim = await page.evaluate(() => ({ n: document.querySelectorAll('#lpmComponentesBody tr').length, desab: document.getElementById('lpmAddComponenteBtn').disabled, nome2: _lpmComponentes[1].nome }));
  ok('No máximo 3 componentes (botão desativa na 3ª linha); nome do componente vem do Cadastro', lim.n === 3 && lim.desab && lim.nome2 === 'COMPONENTE B', lim);
  // componente igual ao conjunto → erro
  await page.fill(linha(3) + ' td:nth-child(1) input', CONJ); await page.dispatchEvent(linha(3) + ' td:nth-child(1) input', 'change');
  await page.click("#lbpProdutoModalBg button:has-text('Salvar')");
  const erroIgual = await page.evaluate(() => ({ aviso: document.getElementById('lpmAviso').textContent, aberto: document.getElementById('lbpProdutoModalBg').classList.contains('open'), n: loadLbpProdutos().length }));
  ok('Validação: componente com o mesmo SAP do conjunto não salva', /mesmo SAP do conjunto/.test(erroIgual.aviso) && erroIgual.aberto && erroIgual.n === 0, erroIgual);
  await page.click(linha(3) + ' .grid-row-remove');
  await page.click("#lbpProdutoModalBg button:has-text('Salvar')"); await page.waitForTimeout(400); await fecharModais(page);
  const salvo = await page.evaluate(({ CONJ, C1, C2 }) => { const l = loadLbpProdutos(); const a = l.find(x => x.sapBase === C1), b = l.find(x => x.sapBase === C2);
    const m = id => CURRENT.materiais.find(x => x.sap === id) || {};
    return { n: l.length, a: a && [a.tipo, a.sapFinal, a.qtdPorConjunto, a.rendimento], b: b && [b.tipo, b.qtdPorConjunto, b.rendimento],
      sit: document.getElementById('tbodyLbpProdutos').textContent, sug: (CURRENT.fabricacaoSugestoes || {})[CONJ],
      cA: m(C1).total_consumo, cB: m(C2).total_consumo, compraConj: m(CONJ).quanto_comprar_novo }; }, { CONJ, C1, C2 });
  ok('Conjunto salvo: 2 linhas (montagem), qtd por conjunto 1 e 2, rendimento 1 e 0,5', salvo.n === 2 && JSON.stringify(salvo.a) === JSON.stringify(['montagem', CONJ, 1, 1]) && JSON.stringify(salvo.b) === JSON.stringify(['montagem', 2, 0.5]), salvo);
  ok('Situação do conjunto: "✓ montado no Shop" (Fabricação Interna = Sim e componentes no Cadastro)', /✓ montado no Shop/.test(salvo.sit), salvo.sit);
  ok('Recalculado ao salvar: montar 13 conjuntos (16 nas operações − 3 em estoque); o conjunto não é comprado', salvo.sug === 13 && salvo.compraConj === 0, salvo);
  ok('Componentes recebem a demanda da montagem: A = 13 × 1, B = 13 × 2', Math.abs(salvo.cA - 13) < 0.01 && Math.abs(salvo.cB - 26) < 0.01, salvo);
  const sugTela = await page.evaluate(() => document.getElementById('tbodyLbpSugestao').textContent);
  ok('Sugestão de Montagem: 13 EA e os componentes "1 EA de COMPONENTE A + 2 EA de COMPONENTE B"', /13 EA/.test(sugTela) && /1 EA de COMPONENTE A \+ 2 EA de COMPONENTE B/.test(sugTela), sugTela);

  // Solicitar Montagem pela sugestão
  await page.click("#tbodyLbpSugestao button:has-text('Solicitar Montagem')"); await page.waitForTimeout(200);
  const sm = await page.evaluate(() => ({ q: document.getElementById('sfVolume').value, tab: document.getElementById('sfComposicaoWrap').textContent, alerta: document.getElementById('sfAlertaComposicao').style.display !== 'none' ? document.getElementById('sfAlertaComposicao').textContent : '' }));
  ok('Solicitar Montagem: quantidade 13 e componentes a separar 13 A e 26 B; alerta de falta de B no depósito (tem 4)', sm.q === '13' && /13 EA/.test(sm.tab) && /26 EA/.test(sm.tab) && /COMPONENTE B \(falta 22 EA\)/.test(sm.alerta), sm);
  await page.fill('#sfLote', 'OS-1'); await page.fill('#sfDestinatario', 'shop@example.com'); await page.fill('#sfDestinatarioNome', 'Equipe Shop'); await page.fill('#sfObs', 'NS-38');
  await page.click('#sfGerarBtn'); await page.waitForTimeout(300);
  const em = await page.evaluate(() => ({ aberto: document.getElementById('emailFabricacaoModalBg').classList.contains('open'), assunto: document.getElementById('efAssunto').value, corpo: document.getElementById('efCorpo').value, sol: loadLbpSolicitacoes() }));
  ok('E-mail ao Shop: assunto "Montar no Shop - CONJUNTO TESTE - … - Ref OS-1"; separar 13 A e 26 B; montar 13', em.aberto && /^Montar no Shop - CONJUNTO TESTE - .* - Ref OS-1$/.test(em.assunto)
    && /Separar 13 EA de COMPONENTE A/.test(em.corpo) && /Separar 26 EA de COMPONENTE B/.test(em.corpo) && /Montar 13 EA de CONJUNTO TESTE \(cada EA = 1 EA de COMPONENTE A \+ 2 EA de COMPONENTE B\)/.test(em.corpo) && /Observação: NS-38/.test(em.corpo), em);
  ok('Montagem registrada com os componentes enviados', em.sol.length === 1 && em.sol[0].receita.tipo === 'montagem' && em.sol[0].receita.itens.map(i => i.valor).join() === '13,26' && em.sol[0].sap === CONJ, em.sol);
  await fecharModais(page);
  // referência repetida
  await page.click("button:has-text('+ Solicitar Montagem')"); await page.fill('#sfVolume', '2'); await page.fill('#sfLote', 'os-1'); await page.fill('#sfDestinatario', 'shop@example.com');
  await page.click('#sfGerarBtn'); await page.waitForTimeout(200);
  const dup = await page.evaluate(() => ({ n: loadLbpSolicitacoes().length, t: document.getElementById('confirmModalTitle').textContent }));
  ok('Referência repetida (os-1 = OS-1) não gera outra solicitação', dup.n === 1 && dup.t === 'Referência já utilizada', dup);
  await fecharModais(page);
  // ajustar e reenviar
  const id = await page.evaluate(() => loadLbpSolicitacoes()[0]._id);
  await page.evaluate(id => abrirLbpSolicitacao(id), id); await page.click('#lsAjustarBtn'); await page.fill('#sfVolume', '10'); await page.dispatchEvent('#sfVolume', 'input');
  await page.click('#sfGerarBtn'); await page.waitForTimeout(300);
  const aj = await page.evaluate(() => { const s = loadLbpSolicitacoes(); const h = s[0].historico[s[0].historico.length - 1]; return { n: s.length, rev: s[0].revisao, vol: s[0].volume, alt: h.alteracoes.map(a => a.campo + ':' + a.de + '>' + a.para), assunto: document.getElementById('efAssunto').value }; });
  ok('Ajustar e reenviar: mesma solicitação, rev. 1, histórico com Quantidade 13 → 10 e os componentes', aj.n === 1 && aj.rev === 1 && aj.vol === 10 && aj.alt.includes('Quantidade:13>10') && aj.alt.some(a => a.startsWith('Componentes:')) && /AJUSTE rev\. 1$/.test(aj.assunto), aj);
  await fecharModais(page);
  // Estratégia do conjunto
  const est = await page.evaluate(CONJ => { const e = estrategiaPorCadastro(CONJ); const l = linhasProjecaoPedidos(e);
    return { lt: e.LT, label: ESTRATEGIA_MODAL_LABEL.fab, solic: l.filter(x => x.tipo === 'Montagem solicitada (Shop)').map(x => x.qty), proj: l.some(x => x.tipo === 'Montagem projetada') }; }, CONJ);
  ok('Estratégia do conjunto: lead time 0, "Montagem (Shop)", a montagem solicitada (10) e as projetadas', est.lt === 0 && est.label === 'Montagem (Shop)' && est.solic.join() === '10' && est.proj, est);
  await page.evaluate(C2 => abrirEstrategiaProduto(C2), C2); await page.waitForTimeout(400);
  const estB = await page.evaluate(() => /Montagens que consomem este componente/.test(document.getElementById('evEstrategiaBody').textContent));
  ok('Estratégia do componente: tabela "Montagens que consomem este componente"', estB);
  await fecharModais(page);
  // idioma
  await page.click("button.tab:has-text('Shop')");
  const en = await page.evaluate(() => { i18nSetLang('en'); const t = document.getElementById('sec-lbp').innerText; i18nSetLang('pt'); return t; });
  ok('Inglês: aba Shop traduzida (Assembly Suggestion, Assemblies built at the Shop, Requested Assemblies)', /Assembly Suggestion/.test(en) && /Assemblies built at the Shop/.test(en) && /Requested Assemblies/.test(en), en.slice(0, 300));
  await page.screenshot({ path: path.join(OUT, 'casing_shop.png'), fullPage: true });
  // excluir conjunto
  await page.click("#tbodyLbpProdutos button:has-text('🗑')"); await page.click('#confirmModalOk'); await page.waitForTimeout(300);
  const exc = await page.evaluate(CONJ => ({ n: loadLbpProdutos().length, sug: (CURRENT.fabricacaoSugestoes || {})[CONJ] || 0 }), CONJ);
  ok('Excluir o conjunto recalcula: sem montagem, sem demanda nos componentes', exc.n === 0 && exc.sug === 0, exc);
  ok('Nenhum erro de JavaScript', erros.length === 0, erros);
  const tudo = fim(); await browser.close(); process.exit(tudo ? 0 : 1);
})();
