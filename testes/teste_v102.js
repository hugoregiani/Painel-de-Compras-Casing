// V102 (08/12/2026): filtros mantidos até o usuário limpar — sair do quadro aplica (só "Cancelar" descarta), abrir o filtro
// de outra coluna aplica o anterior, reabrir o detalhe do consumo não zera, recarregar a página mantém.
const { abrir, checker, SAP } = require('./base');
(async () => {
  const { browser, page, erros } = await abrir({ hoje: '2026-11-22T12:00:00' });
  const { ok, fim } = checker();
  ok('Versão no topo e no título; V1 (Casing) no histórico', await page.evaluate(() => document.title.includes(APP_VERSAO) && APP_HISTORICO.some(h => h.v === 'V1')));
  await page.click("button.tab:has-text('Banco de Dados')"); await page.waitForTimeout(300);
  const desmarcar = async (campo, valorParcial) => {
    await page.click(`th[data-ctx="cadastro"] .col-filter-btn[data-field="${campo}"]`); await page.waitForTimeout(150);
    await page.evaluate(v => { const i = [...document.querySelectorAll('#colFilterList input')].find(x => x.value.includes(v)); i.click(); }, valorParcial);
  };
  const linhasCad = () => page.evaluate(() => applyTableCtx('cadastro', loadCadastro()).length);
  const total = await linhasCad();
  // 1) desmarca e clica fora: aplica
  await desmarcar('nome', 'BARAZAN'); await page.mouse.click(5, 600); await page.waitForTimeout(200);
  let r = await page.evaluate(() => ({ f: TABLE_CTX.cadastro.filters.nome ? TABLE_CTX.cadastro.filters.nome.size : null, aberto: document.getElementById('colFilterPanel').classList.contains('open') }));
  ok('Clicar fora do quadro aplica o filtro (antes descartava)', r.f === total - 1 && !r.aberto && (await linhasCad()) === total - 1, { r, total });
  // 2) abrir o filtro de outra coluna aplica o pendente
  await desmarcar('unidade', 'GAL');
  await page.click('th[data-ctx="cadastro"] .col-filter-btn[data-field="sap"]'); await page.waitForTimeout(150);
  r = await page.evaluate(() => ({ un: !!TABLE_CTX.cadastro.filters.unidade, nome: !!TABLE_CTX.cadastro.filters.nome }));
  ok('Abrir o filtro de outra coluna aplica o que estava marcado e mantém o primeiro filtro', r.un && r.nome, r);
  await page.evaluate(() => closeColFilterPanel());
  // 3) Cancelar descarta
  await desmarcar('sap', SAP.B); await page.click('#colFilterPanel button:has-text("Cancelar")'); await page.waitForTimeout(150);
  ok('"Cancelar" descarta o que foi marcado', await page.evaluate(() => !TABLE_CTX.cadastro.filters.sap));
  // 4) Plano: filtro de coluna + pílula + busca
  await page.click("button.tab:has-text('Plano de Compra')"); await page.waitForTimeout(300);
  await page.evaluate(() => { comprasFilters.nome = new Set(['WG-17', 'D-AIR 3000L LIQ']); filters.comprar = true; renderTable(); salvarFiltrosUsuario(); });
  // 5) detalhe do consumo: filtra, fecha e reabre
  await page.evaluate(sap => { abrirDetalheConsumo(sap); }, SAP.A); await page.waitForTimeout(200);
  await page.evaluate(() => { const vals = ctxDistinctValues('detalheConsumo', 'data'); TABLE_CTX.detalheConsumo.filters.data = new Set(vals.slice(0, 1)); ctxAfterApply('detalheConsumo'); });
  await page.evaluate(() => document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open')));
  await page.evaluate(sap => abrirDetalheConsumo(sap), SAP.A); await page.waitForTimeout(200);
  ok('Reabrir o detalhe do consumo mantém o filtro', await page.evaluate(() => !!TABLE_CTX.detalheConsumo.filters.data && TABLE_CTX.detalheConsumo.filters.data.size === 1));
  await page.evaluate(() => document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open')));
  // 6) Raio-X: filtro de sonda guardado
  await page.evaluate(() => { const F = fxEstado('raiox'); F.sondas = new Set(['NS-38']); fxRender('raiox'); });
  // 7) Parâmetros: desmarca e clica fora
  await page.click("button.tab:has-text('Carregar Dados')"); await page.waitForTimeout(200);
  const antes = await page.evaluate(() => paramFilterSelecionados.sl.length);
  await page.click('#slFilterInput'); await page.waitForTimeout(150);
  await page.evaluate(() => { const i = document.querySelector('#paramFilterList input:checked'); if (i) i.click(); });
  await page.mouse.click(5, 900); await page.waitForTimeout(200);
  ok('Parâmetros (Storage Locations): clicar fora mantém a seleção', await page.evaluate(n => paramFilterSelecionados.sl.length === n - 1 && !document.getElementById('paramFilterPanel').classList.contains('open'), antes));
  // 8) recarrega a página
  await page.evaluate(() => salvarFiltrosUsuario());
  await page.reload(); await page.waitForFunction(() => typeof window.recalcularSnapshot === 'function'); await page.waitForTimeout(1200);
  r = await page.evaluate(() => ({ cad: TABLE_CTX.cadastro.filters.nome ? TABLE_CTX.cadastro.filters.nome.size : null, un: !!TABLE_CTX.cadastro.filters.unidade,
    plano: comprasFilters.nome ? Array.from(comprasFilters.nome).sort().join(',') : null, comprar: filters.comprar,
    det: TABLE_CTX.detalheConsumo.filters.data ? TABLE_CTX.detalheConsumo.filters.data.size : null,
    rx: window.fxFiltros.raiox && window.fxFiltros.raiox.sondas ? Array.from(window.fxFiltros.raiox.sondas).join(',') : null }));
  ok('Depois de recarregar a página: filtros do Cadastro, do Plano (coluna + "Só a comprar"), do detalhe e do Raio-X continuam', r.cad > 0 && r.un && r.plano === 'D-AIR 3000L LIQ,WG-17' && r.comprar === true && r.det === 1 && r.rx === 'NS-38', r);
  await page.click("button.tab:has-text('Plano de Compra')"); await page.waitForTimeout(300);
  ok('Plano mostra o filtro ativo (botão da coluna e pílula acesos)', await page.evaluate(() => document.querySelector('#sec-compras .col-filter-btn[data-field="nome"]').classList.contains('active') && document.getElementById('toggleComprar').classList.contains('on')));
  // 9) limpar
  await page.evaluate(() => { clearAllFiltersForCtx('compras'); clearAllFiltersForCtx('cadastro'); });
  await page.reload(); await page.waitForFunction(() => typeof window.recalcularSnapshot === 'function'); await page.waitForTimeout(1200);
  ok('Depois de "Limpar filtros", recarregar não traz os filtros de volta', await page.evaluate(() => !comprasFilters.nome && !filters.comprar && !Object.keys(TABLE_CTX.cadastro.filters).length));
  ok('Sem erros de JavaScript', erros.length === 0, erros);
  const tudo = fim(); await browser.close(); process.exit(tudo ? 0 : 1);
})();
