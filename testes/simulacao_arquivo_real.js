// Simulação ampla com um .json REAL do EARL Forecast (não fica no repositório): Cadastro padrão do app (sem o cenário
// sintético), upload pela tela, todas as abas/sub-abas nos 3 idiomas, modais, exportações, Fechar embarque (conta do
// handover conferida item a item), recálculo, Atualizar painel, comparação .xlsm × .json, chave DAR/SAP e recarregar.
// Uso: node testes/simulacao_arquivo_real.js <caminho do .json do EARL Forecast>
const path = require('path'), fs = require('fs');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const RAIZ = path.resolve(__dirname, '..');
const JSONREAL = process.argv[2];
if (!JSONREAL || !fs.existsSync(JSONREAL)) { console.log('Uso: node testes/simulacao_arquivo_real.js <arquivo .json do EARL Forecast>'); process.exit(1); }
const D = RAIZ + '/testes/ent/2026-11-26/';
const OUT = path.join(__dirname, 'saida'); fs.mkdirSync(OUT, { recursive: true });
const res = []; const ok = (n, c, x) => { res.push(!!c); console.log((c ? 'OK   - ' : 'FALHA- ') + n + (!c && x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 400) : '')); };
(async () => {
  const browser = await chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const erros = [], consoleErr = [], downloads = [];
  page.on('pageerror', e => erros.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/favicon|ERR_|net::/.test(m.text())) consoleErr.push(m.text()); });
  page.on('dialog', d => d.dismiss());
  page.on('download', d => downloads.push(d.suggestedFilename()));
  await page.clock.setFixedTime(new Date('2026-12-07T12:00:00'));
  await page.route('**/xlsx.full.min.js', r => r.fulfill({ path: RAIZ + '/ferramenta-local/node_modules/xlsx/dist/xlsx.full.min.js', contentType: 'application/javascript' }));
  await page.goto('file://' + RAIZ + '/painel_compras_casing.html');
  await page.waitForFunction(() => typeof window.recalcularSnapshot === 'function'); await page.waitForTimeout(1200);
  const fecharModais = () => page.evaluate(() => document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open')));
  const nCad = await page.evaluate(() => loadCadastro().length);
  ok('App abre limpo com o Cadastro padrão (' + nCad + ' produtos) e as conversões migradas', nCad > 30 && await page.evaluate(() => loadConversoesProduto().length > 0 && localStorage.getItem('casing_conversoes_produto_migrado_v1') === '1'));

  // ---- snapshot 1: .xlsm (forecast.xlsx de teste) em 26/11 ----
  const processar = async (data, forecast) => {
    await page.click("button.tab:has-text('Carregar Dados')"); await page.waitForTimeout(200);
    for (const s of ['zmbl', 'zmqmv', 'zms5']) await page.setInputFiles('#f-' + s, D + s + '.xlsx');
    await page.setInputFiles('#f-forecast', forecast); await page.waitForTimeout(1200);
    await page.fill('#snapMes', data); await page.dispatchEvent('#snapMes', 'change');
    await page.waitForFunction(() => !document.getElementById('btnProcessar').disabled, null, { timeout: 15000 });
    await page.click('#btnProcessar'); await page.waitForTimeout(3500); await fecharModais();
    return page.evaluate(d => { const s = loadSnapshots()[d]; return s ? { mat: s.materiais.length, jobs: s.raw.operacoes.jobs.length, json: !!s.raw.forecastJson, consumo: Math.round(s.materiais.reduce((a, m) => a + (m.total_consumo || 0), 0)) } : null; }, data);
  };
  const s1 = await processar('2026-11-26', D + 'forecast.xlsx');
  ok('Snapshot 26/11 pelo Forecast .xlsm processa', s1 && s1.mat > 0 && !s1.json, s1);
  const s2 = await processar('2026-12-07', JSONREAL);
  ok('Snapshot 07/12 pelo .json REAL do EARL processa (140 operações)', s2 && s2.json && s2.jobs === 140 && s2.consumo > 0, s2);
  const semConv = await page.evaluate(() => [...window._unidadesSemConversao.values()].length);
  await page.click("button.tab:has-text('Banco de Dados')"); await page.click(".db-pill:has-text('Variantes')"); await page.waitForTimeout(300);
  ok('Aviso de unidades sem conversão aparece na grade de Variantes (' + semConv + ' itens)', semConv === 0 || await page.$eval('#varSemConversao', e => e.style.display !== 'none' && /Unidades sem conversão/.test(e.textContent)));

  // ---- Percorre tudo nos 3 idiomas ----
  for (const lang of ['pt', 'en', 'es']) {
    await page.evaluate(l => i18nSetLang(l), lang); await page.waitForTimeout(300);
    const t0 = Date.now(); await page.evaluate(() => renderAll()); const dt = Date.now() - t0;
    ok(`[${lang}] renderAll com dados reais em ${dt} ms (< 4 s)`, dt < 4000, dt);
    const tabs = await page.$$eval('button.tab', b => b.length);
    for (let i = 0; i < tabs; i++) {
      await fecharModais();
      await page.evaluate(i => document.querySelectorAll('button.tab')[i].click(), i); await page.waitForTimeout(350);
      const pills = await page.$$eval('.section.active .pill-toggle, .section.active .db-pill, .section.active .embarque-modo-btn, .section.active .demanda-modo-btn', l => l.length);
      for (let k = 0; k < Math.min(pills, 14); k++) {
        await fecharModais();
        await page.evaluate(k => { const l = document.querySelectorAll('.section.active .pill-toggle, .section.active .db-pill, .section.active .embarque-modo-btn, .section.active .demanda-modo-btn'); if (l[k] && l[k].offsetParent) l[k].click(); }, k);
        await page.waitForTimeout(150);
      }
    }
    // modais
    await page.evaluate(() => { const m = CURRENT.materiais.find(x => x.total_consumo > 0); abrirEstrategiaProduto(m.sap); }); await page.waitForTimeout(500);
    ok(`[${lang}] Estratégia de reposição abre`, await page.evaluate(() => document.getElementById('estrategiaModalBg').classList.contains('open')));
    // clicar fora fecha pelo botão próprio (testa a correção do texto traduzido)
    await page.mouse.click(5, 940); await page.waitForTimeout(300);
    ok(`[${lang}] Clicar fora fecha a Estratégia`, await page.evaluate(() => !document.getElementById('estrategiaModalBg').classList.contains('open')));
    await page.evaluate(() => abrirModalProduto(CURRENT.materiais[0].sap)); await page.waitForTimeout(400); await fecharModais();
    await page.evaluate(() => abrirConversaoProduto(['100003623'])); await page.waitForTimeout(200);
    ok(`[${lang}] Box "Inserir conversão" abre`, await page.evaluate(() => document.getElementById('conversaoModalBg').classList.contains('open') && document.querySelectorAll('#cvLista .cv-item').length > 10));
    await fecharModais();
    await page.evaluate(() => { const m = CURRENT.materiais.find(x => x.total_consumo > 0); abrirDetalheConsumo && abrirDetalheConsumo(m.sap); }); await page.waitForTimeout(300); await fecharModais();
    await page.evaluate(() => { const r = (CURRENT.raw.darPorSonda.rigs || [])[0]; if (r && typeof abrirRaioXModal === 'function') abrirRaioXModal(r); }); await page.waitForTimeout(300); await fecharModais();
    // exportações
    const nAntes = downloads.length;
    await page.evaluate(() => {
      const f = ['exportarDemandaExcel', 'exportarDemandaCompraExcel', 'exportarPedidosEnviadosExcel', 'exportarHistoricoRecebidosExcel'];
      try { exportarDemandaExcel('embarque'); } catch (e) { console.error('exp1 ' + e.message); }
      try { exportarDemandaExcel('consumo'); } catch (e) { console.error('exp2 ' + e.message); }
      try { exportarDemandaCompraExcel(); } catch (e) { console.error('exp3 ' + e.message); }
      try { exportarPedidosEnviadosExcel(); } catch (e) { console.error('exp4 ' + e.message); }
      try { exportarEmbarquesPorMes(); } catch (e) { console.error('exp5 ' + e.message); }
      try { const m = CURRENT.materiais.find(x => x.total_consumo > 0); exportarProjecaoPedidosExcel([m.sap]); } catch (e) { console.error('exp6 ' + e.message); }
    });
    await page.waitForTimeout(1500);
    ok(`[${lang}] Exportações em Excel geram arquivo (${downloads.length - nAntes})`, downloads.length - nAntes >= 4, downloads.slice(nAntes));
    await fecharModais();
  }

  // ---- Fechar embarque completo com o .json real (em espanhol) ----
  await page.evaluate(() => document.querySelector("button.tab[onclick*=\"'embarque'\"]").click()); await page.waitForTimeout(300);
  await page.click(".embarque-modo-btn[data-modo='fechar']"); await page.waitForTimeout(300);
  const sondas = await page.$$eval('#embFecharSonda option', o => o.map(x => x.value));
  ok('Fechar embarque: sondas do .json na lista (' + sondas.length + ')', sondas.length >= 5, sondas);
  await page.selectOption('#embFecharSonda', 'NS-38'); await page.waitForTimeout(300);
  await page.check('#embFecharTodas'); await page.waitForTimeout(400);
  await page.check('#embFecharBuTodos'); await page.waitForTimeout(400);
  const e = await page.evaluate(() => embarqueEmMontagem());
  const contas = e.itens.map(i => { // confere a conta do handover item a item, de forma independente
    const ordem = e.operacoes.map((o, k) => k).sort((a, b) => String(e.operacoes[a].data).localeCompare(String(e.operacoes[b].data)) || String(e.operacoes[a].poco).localeCompare(String(e.operacoes[b].poco)));
    let antes = 0, nec = 0; ordem.forEach(k => { const f = i.firme[k], c = i.cont[k]; if (!f && !c) return; const r = Math.max(f * (1 + i.bu / 100), c); nec = Math.max(nec, antes + r); antes += f; }); // V101: só o firme é consumido
    return Math.abs(Math.round(nec * 100) / 100 - i.necessidade) < 0.02 && Math.abs(Math.max(0, i.necessidade - i.saldo) - i.diferenca) < 0.02;
  });
  ok(`Fechar embarque NS-38: ${e.operacoes.length} operações, ${e.itens.length} produtos, conta do handover confere em todos`, e.itens.length > 0 && contas.every(Boolean), e.itens.map(i => [i.nome, i.necessidade]));
  const reg = await page.evaluate(() => { const r = confirmarFecharEmbarque({ para: '', cc: '', observacao: 'simulação' }); return r && { numero: r.numero, n: r.itens.length }; });
  await page.waitForTimeout(800); await fecharModais();
  ok('Fechar embarque registra (' + (reg && reg.numero) + '), baixa o Excel e abre o e-mail', reg && /EMB-/.test(reg.numero) && downloads.some(d => /EMB-/.test(d)), downloads.slice(-3));
  await page.evaluate(() => excluirEmbarqueFechado(loadEmbarquesFechados()[0]._id)); await page.waitForTimeout(200);
  await page.evaluate(() => document.getElementById('confirmModalOk').click()); await page.waitForTimeout(200);

  // ---- recalcular / atualizar painel / comparação ----
  await page.evaluate(() => i18nSetLang('pt'));
  const rec = await page.evaluate(() => { recalcularSnapshot('2026-12-07', true); const s = loadSnapshots()['2026-12-07']; return s.raw.operacoes.jobs.length; });
  ok('Recalcular o snapshot do .json mantém as 140 operações', rec === 140, rec);
  await page.evaluate(() => atualizarPainelComBancoDeDados()); await page.waitForTimeout(1500); await fecharModais();
  ok('↻ Atualizar painel (recalcula os 2 snapshots) sem erro', erros.length === 0, erros);
  await page.evaluate(() => document.querySelector("button.tab[onclick*=\"'comparacao'\"]").click()); await page.waitForTimeout(300);
  const cmp = await page.evaluate(() => { comparacaoMultiSelecionados = new Set(['2026-11-26', '2026-12-07']); try { compararSnapshotsMulti(); } catch (e) { return 'erro ' + e.message; } return window.comparacaoMultiCache ? window.comparacaoMultiCache.keys.length : null; });
  ok('Comparação entre o snapshot .xlsm e o .json roda', cmp === 2, cmp);
  // trocar a fonte do inventário das sondas (SAP/DAR) com o .json
  await page.evaluate(() => { mudarFonteInventarioSonda('sap'); }); await page.waitForTimeout(1200); await fecharModais();
  await page.evaluate(() => { mudarFonteInventarioSonda('dar'); }); await page.waitForTimeout(1200); await fecharModais();
  ok('Trocar a chave DAR/SAP com o .json sem erro', erros.length === 0, erros);
  // recarregar a página: tudo persiste
  await page.reload(); await page.waitForTimeout(2000);
  ok('Depois de recarregar, snapshot .json ativo e com operações', await page.evaluate(() => (CURRENT.raw?.operacoes?.jobs || []).length === 140 && !!CURRENT.raw.forecastJson));
  await page.screenshot({ path: path.join(OUT, 'sim_final.png') });

  ok('Nenhum erro de JavaScript (pageerror)', erros.length === 0, erros);
  ok('Nenhum erro no console', consoleErr.length === 0, consoleErr.slice(0, 8));
  console.log(res.filter(Boolean).length + '/' + res.length);
  await browser.close();
})();
