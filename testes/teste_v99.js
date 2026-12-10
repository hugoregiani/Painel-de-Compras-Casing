// V99 (08/12/2026): Pedidos Enviados com as colunas Data do Pedido, PO, Invoice, IMP, Planta, SAP, Descrição, UOM, QTY,
// Preço Unit, Custo Total, ETA, Modal, Vendor (Invoice e IMP novos e editáveis); exportação com as mesmas colunas.
const { abrir, checker, SAP } = require('./base');
(async () => {
  const { browser, page, erros } = await abrir({ hoje: '2026-11-22T12:00:00' });
  const { ok, fim } = checker();
  ok('Versão no topo e no título; V1 (Casing) no histórico', await page.evaluate(() => document.title.includes(APP_VERSAO) && APP_HISTORICO.some(h => h.v === 'V1')));
  await page.evaluate(SAP => {
    const p = loadPedidos();
    p.push({ _id: 'e1', sap: SAP.A, nome: 'D-AIR 3000L LIQ', unidade: 'GAL', quantidade: 100, modal: 'ocean', status: 'realizado', origem: 'manual', dataPedido: '2026-11-01T00:00:00.000Z', dataPrevisao: '2026-11-15T00:00:00.000Z', poNumero: '4500001', vendor: 'ACME' });
    p.push({ _id: 'e2', sap: SAP.B, nome: 'WG-17', unidade: 'LB', quantidade: 2000, modal: 'air', status: 'realizado', origem: 'manual', dataPedido: '2026-11-10T00:00:00.000Z', dataPrevisao: '2026-12-10T00:00:00.000Z', poNumero: '4500002' });
    savePedidos(p);
  }, SAP);
  await page.click("button.tab:has-text('Pedidos')"); await page.evaluate(() => renderPedidosTab()); await page.waitForTimeout(400);
  let r = await page.evaluate(() => {
    const ths = [...document.querySelectorAll('#enviadosTblWrap thead th')].map(th => textoOriginalPt(th.querySelector('.th-inner span') || th).trim()).filter(Boolean);
    const tr = document.querySelector('#tbodyPedidosEnviados tr');
    return { ths, nCel: tr.children.length, nTh: document.querySelectorAll('#enviadosTblWrap thead th').length,
      atrasado: [...document.querySelectorAll('#tbodyPedidosEnviados td')].some(td => /atrasado/.test(td.textContent) && td.style.color) };
  });
  ok('Cabeçalho na ordem pedida', r.ths.join('|') === 'Data do Pedido|PO|Invoice|IMP|Planta|SAP|Descrição|UOM|QTY|Preço Unit|Custo Total|ETA|Modal|Vendor', r.ths);
  ok('Linhas com o mesmo nº de células do cabeçalho (checkbox + 14 + ações)', r.nCel === r.nTh && r.nTh === 16, r);
  ok('ETA vencido aparece em vermelho com "atrasado"', r.atrasado, r);
  // edição: Invoice e IMP gravam e o ⤓ copia para as outras linhas
  await page.click('#btnEditarPedidosEnviados'); await page.waitForTimeout(200);
  r = await page.evaluate(() => {
    const linhas = window._enviadosRowsCache; const id = applyTableCtx('enviados', linhas)[0]._id;
    atualizarOverrideTransito(id, 'invoice', 'INV-778'); atualizarOverrideTransito(id, 'imp', 'IMP-12');
    const tr = document.querySelector('#tbodyPedidosEnviados tr');
    const btns = [...tr.querySelectorAll('button')].filter(b => b.textContent.trim() === '⤓');
    return { id, nFill: btns.length, inv: gerarLinhasPedidosEnviados().find(l => l._id === id).invoice };
  });
  ok('Invoice/IMP editáveis gravam no pedido', r.inv === 'INV-778', r);
  ok('Botão ⤓ na 1ª linha em Invoice, IMP, Planta e Vendor', r.nFill === 4, r);
  await page.evaluate(() => { const tr = document.querySelector('#tbodyPedidosEnviados tr'); const td = [...tr.children][3]; td.querySelector('button').click(); });
  await page.waitForTimeout(200); await page.click('#confirmModalOk'); await page.waitForTimeout(200);
  r = await page.evaluate(() => gerarLinhasPedidosEnviados().map(l => l.invoice));
  ok('⤓ copia o Invoice para as outras linhas', r.every(v => v === 'INV-778'), r);
  await page.click('#btnEditarPedidosEnviados');
  const html = await page.evaluate(() => exportarPedidosEnviadosExcel());
  ok('Exportação com as mesmas colunas e o Invoice', /<th[^>]*>Data do Pedido<\/th><th[^>]*>PO<\/th><th[^>]*>Invoice<\/th><th[^>]*>IMP<\/th><th[^>]*>Planta<\/th>/.test(html) && /INV-778/.test(html) && !/SLOC|Region|Justificativa/.test(html));
  await page.evaluate(() => i18nSetLang('en')); await page.waitForTimeout(300);
  ok('[en] cabeçalho traduzido (Order Date, Unit Price)', await page.evaluate(() => /Order Date/.test(document.getElementById('enviadosTblWrap').textContent) && /Unit Price/.test(document.getElementById('enviadosTblWrap').textContent)));
  await page.evaluate(() => i18nSetLang('pt'));
  ok('Sem erros de JavaScript', erros.length === 0, erros);
  const tudo = fim(); await browser.close(); process.exit(tudo ? 0 : 1);
})();
