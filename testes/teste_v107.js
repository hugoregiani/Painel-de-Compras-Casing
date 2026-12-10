// V107 (10/12/2026): pedido fechado em Pedidos a Realizar DEPOIS da data do snapshot entra no Plano de Compra
// (coluna "− Pedidos enviados") — antes a janela do lead time contava sempre da data do snapshot e o pedido ficava de fora.
const { abrir, checker, SNAP, SAP, OUT } = require('./base');
const path = require('path');
(async () => {
  const { ok, fim } = checker();
  for (const hoje of ['2026-11-22T12:00:00', '2026-12-10T12:00:00']) {
    const { browser, page, erros } = await abrir({ hoje });
    const dia = hoje.slice(0, 10);
    if (dia === '2026-11-22') ok('Versão do Casing (V1 em diante) no topo, no título e no histórico', await page.evaluate(() => /^V\d+$/.test(APP_VERSAO) && document.title.includes(APP_VERSAO) && APP_HISTORICO[0].v === APP_VERSAO && APP_HISTORICO.some(h => h.v === 'V1') && document.getElementById('appVersaoBadge').textContent === APP_VERSAO));
    const r = await page.evaluate(() => {
      const antes = {}; CURRENT.materiais.forEach(m => { antes[m.sap] = { compra: m.quanto_comprar_novo, ja: m.ja_pedido, lt: m.leadtime }; });
      const pend = loadPedidos().filter(p => p.status === 'a_realizar');
      pend.forEach(p => pedidosSelecionados.add(p._id));
      let alerta = null; window.showConfirm = (m, fn) => fn(); window.showAlert = (m) => { alerta = m; };
      fecharTodosPedidos();
      const depois = {}; CURRENT.materiais.forEach(m => { depois[m.sap] = { compra: m.quanto_comprar_novo, ja: m.ja_pedido }; });
      const tela = {};
      document.querySelectorAll('#comprasTbody tr, #tbodyCompras tr, #comprasTable tbody tr').forEach(tr => { tela[tr.textContent.slice(0, 40)] = tr.textContent; });
      return { antes, depois, pend: pend.map(p => ({ sap: p.sap, q: p.quantidade })), alerta, aRealizar: loadPedidos().filter(p => p.status === 'a_realizar').length,
        plano: [...document.querySelectorAll('tr')].filter(tr => /− 300|− 3\.500/.test(tr.textContent)).length };
    });
    ok(`[hoje ${dia}] havia 2 sugestões em Pedidos a Realizar (D-AIR 300, WG-17 3.500)`, r.pend.length === 2 && r.pend.some(p => p.sap === SAP.A && p.q === 300) && r.pend.some(p => p.sap === SAP.B && p.q === 3500), r.pend);
    ok(`[hoje ${dia}] depois de fechar: "− Pedidos enviados" = 300 (D-AIR, lead time 60 d) e 3.500 (WG-17, 30 d)`, r.depois[SAP.A].ja === 300 && r.depois[SAP.B].ja === 3500, r.depois);
    ok(`[hoje ${dia}] ...e a Compra (c/ ocioso) zera, e as sugestões saem de Pedidos a Realizar`, r.depois[SAP.A].compra === 0 && r.depois[SAP.B].compra === 0 && r.aRealizar === 0, r);
    ok(`[hoje ${dia}] a tabela do Plano já mostra os descontos (sem recarregar)`, r.plano >= 2, r.plano);
    ok(`[hoje ${dia}] só o aviso "Pedidos fechados" (sem o "recalculado")`, /fechado\(s\) com sucesso/.test(r.alerta || ''), r.alerta);
    // pedido que chega DEPOIS da janela (data do pedido + lead time) continua fora (regra §8.19)
    const r2 = await page.evaluate(SAP => {
      const ps = loadPedidos(); const p = ps.find(x => x.sap === SAP.B && x.status === 'realizado');
      p.dataPrevisao = new Date(new Date(p.dataPedido).getTime() + 60 * 86400000).toISOString(); savePedidos(ps);
      recalcularSnapshotAtualSilencioso();
      return CURRENT.materiais.find(m => m.sap === SAP.B).ja_pedido;
    }, SAP);
    ok(`[hoje ${dia}] previsão editada para pedido + 60 d (lead time 30 d): não desconta (regra do horizonte mantida)`, r2 === 0, r2);
    // pedido feito ANTES do snapshot: janela pela data do snapshot, como antes
    const r3 = await page.evaluate(({ SAP, SNAP }) => {
      const ps = loadPedidos().filter(x => x.sap !== SAP.B);
      ps.push({ _id: 'old', sap: SAP.B, nome: 'WG-17', unidade: 'LB', quantidade: 700, modal: 'ocean', status: 'realizado', origem: 'manual', dataPedido: '2026-11-01T00:00:00.000Z', dataPrevisao: '2026-12-20T00:00:00.000Z', leadtimeAplicado: 30 });
      ps.push({ _id: 'old2', sap: SAP.B, nome: 'WG-17', unidade: 'LB', quantidade: 900, modal: 'ocean', status: 'realizado', origem: 'manual', dataPedido: '2026-11-01T00:00:00.000Z', dataPrevisao: '2026-12-22T00:00:00.000Z', leadtimeAplicado: 30 });
      savePedidos(ps); recalcularSnapshotAtualSilencioso();
      return CURRENT.materiais.find(m => m.sap === SAP.B).ja_pedido;
    }, { SAP, SNAP });
    ok(`[hoje ${dia}] pedido de antes do snapshot: conta só se chega até snapshot + lead time + 1 (700 em 20/12 sim, 900 em 22/12 não)`, r3 === 700, r3);
    if (dia === '2026-12-10') {
      await page.evaluate(() => { CURRENT && renderAll(); });
      await page.click("button.tab:has-text('Plano de Compra')").catch(() => {});
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(OUT, 'v107_plano.png') });
      await page.evaluate(() => i18nSetLang('en')); await page.waitForTimeout(200);
      const en = await page.evaluate(() => { let a = null; window.showAlert = m => { const d = document.createElement('div'); d.textContent = m; document.body.appendChild(d); setTimeout(() => {}, 0); a = d; }; showAlert('2 pedido(s) fechado(s) com sucesso. As quantidades já entram no Plano de Compra, na coluna "− Pedidos enviados".'); return new Promise(res => setTimeout(() => res(a.textContent), 300)); });
      ok('[en] aviso traduzido', /order\(s\) closed/.test(en), en);
      await page.evaluate(() => i18nSetLang('pt'));
    }
    ok(`[hoje ${dia}] sem erros de JavaScript`, erros.length === 0, erros);
    await browser.close();
  }
  fim();
})();
