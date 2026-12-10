// Conversões de unidade por produto (07/12/2026): migração da tabela antiga, caixa "Inserir conversão" (vários materiais),
// conversão das linhas dos relatórios pela unidade da linha, aviso de unidade sem conversão e alerta do Cadastro.
const { abrir, checker, SNAP, SAP, OUT } = require('./base');
(async () => {
  const { browser, page, erros } = await abrir();
  const { ok, fim } = checker();
  const VAR = '101584113'; // WG-17 25 KG SK, classificado no WG-17 100003623 (Cadastro em LB)
  // migração (rodou no boot): a antiga tabela por relatório virou tabela por produto
  // Casing: não há tabela antiga de conversões (o painel já nasce com as conversões por produto) — a migração roda no boot sem
  // criar nada. Para conferir a migração, simula uma tabela antiga e roda de novo.
  const mig0 = await page.evaluate(() => ({ feita: !!localStorage.getItem('casing_conversoes_produto_migrado_v1'), n: loadConversoesProduto().length }));
  ok('Casing: começa sem conversões cadastradas e a migração já rodou (sem tabela antiga)', mig0.feita && mig0.n === 0, mig0);
  const mig = await page.evaluate(() => {
    localStorage.setItem('casing_conversoes_v1', JSON.stringify([{ _id: 'a', sap: '100003670', unidadeSap: 'LB', zmblUn: 'KG', zmblFator: 0.453515 }, { _id: 'b', sap: '1053839', unidadeSap: 'DRM', zmblUn: 'GAL', zmblFator: 52 }]));
    localStorage.removeItem('casing_conversoes_produto_migrado_v1'); migrarConversoesParaProduto();
    return { feita: !!localStorage.getItem('casing_conversoes_produto_migrado_v1'), n: loadConversoesProduto().length, h344: resumoConversaoSap('100003670'), wl: resumoConversaoSap('1053839') }; });
  ok('Migração: tabela antiga → tabelas por produto (HALAD-344: 1 LB = 0,453515 KG; WELLLOCK H1: 1 DRM = 52 GAL)', mig.feita && mig.n > 0 && /1 LB = 0,453515 KG/.test(mig.h344) && /1 DRM = 52 GAL/.test(mig.wl), mig);
  ok('Seção "Tabela de Conversões" removida do Banco de Dados', await page.evaluate(() => !document.getElementById('db-conversoes') && ![...document.querySelectorAll('.db-pill')].some(b => /Tabela de Convers/.test(b.textContent))));

  // variante em KG + linha do ZMBL em KG, sem tabela
  await page.evaluate(({ SNAP, SAP, VAR }) => {
    saveConversoesProduto(loadConversoesProduto().filter(t => !(t.saps || []).includes(VAR)));
    const v = loadVariantes().filter(x => String(x.sap) !== VAR); v.push({ _id: uid(), sap: VAR, descricaoSap: 'CHEM, WG-17 GELLING AGENT, 25 KG SK', unidadeSap: 'KG', cogs: 0, fator: 1, classificacao: SAP.B }); saveVariantes(v); resetVariantCache();
    const s = loadSnapshots(); s[SNAP].raw.zmbl.rows.push(['163B', '1111', VAR, 'WG-17 25KG', 'KG', 100, 2.5, 'USD']); saveSnapshots(s);
    recalcularSnapshot(SNAP, true); document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open'));
  }, { SNAP, SAP, VAR });
  const sem = await page.evaluate(SAP => ({ disp: CURRENT.materiais.find(m => m.sap === SAP.B).disponivel, falta: conversoesFaltandoDoProduto(SAP.B, 'LB').map(f => f.sap), aviso: [...window._unidadesSemConversao.values()].map(x => x.sap + ' ' + x.unidade) }), SAP);
  ok('Sem tabela: 100 KG entram como 100 LB, o material aparece em "falta conversão" do WG-17', sem.disp === 1600 && sem.falta.includes(VAR), sem);

  // Banco de Dados > Variantes: botão "⇄ Inserir conversão" ao lado de "Inserir dados (Excel)"
  await page.click("button.tab:has-text('Banco de Dados')");
  await page.click("button.db-pill:has-text('Variantes')");
  await page.click("#db-variantes button:has-text('Inserir conversão')");
  ok('Botão "⇄ Inserir conversão" abre a caixa', await page.$eval('#conversaoModalBg', m => m.classList.contains('open')));
  await page.fill('#cvBusca', VAR);
  await page.click(`#cvLista label:has-text("${VAR}") input`);
  const box = await page.evaluate(() => ({ un: document.getElementById('cvUnSap').value, linhas: _cv.linhas.map(l => l.unidade + (l.doCadastro ? '*' : '')) }));
  ok('Ao marcar o material, a unidade SAP vem da grade (KG) e a unidade do Cadastro (LB) entra como linha a preencher', box.un === 'KG' && box.linhas.includes('LB*'), box);
  await page.fill('#cvLinhas tr:nth-child(1) input.cv-fator', '2,20462');
  await page.click("#conversaoModalBg button:has-text('Salvar conversão')");
  const depois = await page.evaluate(({ SNAP, SAP, VAR }) => { recalcularSnapshot(SNAP, true); document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open'));
    return { res: resumoConversaoSap(VAR), disp: CURRENT.materiais.find(m => m.sap === SAP.B).disponivel, falta: conversoesFaltandoDoProduto(SAP.B, 'LB').length, aviso: [...window._unidadesSemConversao.values()].some(x => x.sap === VAR) }; }, { SNAP, SAP, VAR });
  ok('Com a tabela "1 KG = 2,20462 LB" (vírgula aceita): 100 KG do ZMBL viram 220,46 LB → disponível 1.720,46', depois.res === '1 KG = 2,20462 LB' && Math.abs(depois.disp - 1720.462) < 0.01 && depois.falta === 0 && !depois.aviso, depois);

  // mais de um material na mesma tabela (ex: cimentos)
  await page.evaluate(() => {
    const v = loadVariantes(); ['900001', '900002'].forEach(sp => v.push({ _id: uid(), sap: sp, descricaoSap: 'CEMENT TESTE ' + sp, unidadeSap: '', cogs: 0, fator: 1, classificacao: '' })); saveVariantes(v); resetVariantCache();
    abrirConversaoProduto([]);
  });
  await page.fill('#cvBusca', 'CEMENT TESTE');
  await page.click('#cvLista label:has-text("900001") input');
  await page.click('#cvLista label:has-text("900002") input');
  await page.fill('#cvUnSap', 'SK');
  await page.click("#conversaoModalBg button:has-text('Adicionar unidade')");
  await page.fill('#cvLinhas tr:last-child input.cv-fator', '0.04263');
  await page.fill('#cvLinhas tr:last-child input.cv-un', 'ton');
  await page.click("#conversaoModalBg button:has-text('Salvar conversão')");
  const grupo = await page.evaluate(() => { const t = tabelaConversaoDoSap('900001'); return { mesma: t && t === tabelaConversaoDoSap('900002'), saps: t && t.saps, res: resumoConversaoSap('900002'), unSapVar: loadVariantes().find(v => v.sap === '900002').unidadeSap }; });
  ok('Uma tabela para dois materiais (1 SK = 0,04263 TON) e a unidade SAP preenchida na grade', grupo.mesma && grupo.saps.length === 2 && grupo.res === '1 SK = 0,04263 TON' && grupo.unSapVar === 'SK', grupo);
  ok('A grade de variantes mostra a coluna "Conversões" com o resumo', await page.$$eval('#tbodyVariantes td.cv-cell', tds => tds.some(td => /1 SK = 0,04263 TON/.test(td.textContent))));

  // alerta do Cadastro: mudar o WG-17 para TON sem conversão bloqueia o salvar até inserir a conversão
  await page.click("button.db-pill:has-text('Cadastro')");
  await page.evaluate(SAP => abrirModalProduto(SAP.B), SAP);
  await page.fill('#pmUnidade', 'TON');
  await page.evaluate(() => salvarProdutoModal());
  const alerta = await page.evaluate(SAP => ({ conf: document.getElementById('confirmModalBg').classList.contains('open'), txt: document.getElementById('confirmModalMsg').textContent, unid: loadCadastro().find(p => p.sap === SAP.B).unidade }), SAP);
  ok('Cadastro: unidade TON sem conversão → alerta e o produto NÃO é salvo ainda', alerta.conf && /não está na tabela de conversões/.test(alerta.txt) && alerta.unid === 'LB', alerta);
  // uma rodada por unidade SAP (os materiais do WG-17 estão em LB e em KG); cada rodada abre a caixa já com a linha TON
  const rodadas = [];
  for (let i = 0; i < 4; i++) {
    const aberto = await page.evaluate(() => document.getElementById('confirmModalBg').classList.contains('open'));
    if (!aberto) break;
    await page.click('#confirmModalOk');
    const cv = await page.evaluate(() => ({ open: document.getElementById('conversaoModalBg').classList.contains('open'), un: _cv.unSap, sel: [..._cv.sel], linhas: _cv.linhas.map(l => l.unidade + (l.doCadastro ? '*' : '')) }));
    rodadas.push(cv);
    await page.evaluate(() => { const f = { KG: 0.001, LB: 0.000453592 }[_cv.unSap] || 1; _cv.linhas.forEach(l => { if (l.unidade === 'TON') l.fator = f; }); });
    await page.click("#conversaoModalBg button:has-text('Salvar conversão')");
    await page.waitForTimeout(200);
  }
  ok('O alerta abre a caixa uma vez por unidade SAP (LB e KG), sempre com a linha TON (do formulário) a preencher',
    rodadas.length === 2 && rodadas.every(r => r.open && r.linhas.includes('TON*')) && rodadas.map(r => r.un).sort().join() === 'KG,LB', rodadas);
  const kg = rodadas.find(r => r.un === 'KG') || { sel: [], linhas: [] };
  ok('O material em KG vem com a linha "1 KG = 2,20462 LB" já cadastrada', kg.sel.includes('101584113') && kg.linhas.includes('LB'), kg);
  const salvo = await page.evaluate(SAP => ({ unid: loadCadastro().find(p => p.sap === SAP.B).unidade, prodAberto: document.getElementById('produtoModalBg')?.classList.contains('open') }), SAP);
  ok('Depois de salvar a conversão, o produto é salvo (unidade TON) e o formulário fecha', salvo.unid === 'TON' && !salvo.prodAberto, salvo);
  await page.screenshot({ path: OUT + '/conversoes.png', fullPage: false });
  ok('Nenhum erro de JavaScript', erros.length === 0, erros);
  fim(); await browser.close();
})();
