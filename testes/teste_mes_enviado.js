// Pedido enviado no mês = pedido do mês (Estratégia e Demanda de Compra) + pedido lançado com SAP de variante.
const { abrir, checker, SAP } = require('./base');
(async () => {
  const { browser, page, erros } = await abrir({ hoje: '2026-11-26T12:00:00' });
  const { ok, fim } = checker();
  const VAR = '101584113';
  // antes: sem pedido enviado no mês → pedido de hoje (Pedidos a Realizar) entra na lista e na Demanda
  const antes = await page.evaluate(SAP => linhasProjecaoPedidos(estrategiaPorCadastro(SAP.A)).map(l => [l.tipo, fmtDataCurta(new Date(l.data)), l.qty]), SAP);
  ok('Sem pedido enviado no mês: lista começa pelo pedido de hoje do Plano (300) e segue com os projetados', antes[0][0] === 'Pedido de hoje (Plano de Compra)' && antes[0][2] === 300 && antes.slice(1).every(x => x[0] === 'Projetado'), antes.slice(0, 3));
  const dcAntes = await page.evaluate(SAP => calcularDemandaCompra().pedidos.filter(p => p.sap === SAP.A).map(p => p.tipo), SAP);
  ok('Demanda de Compra inclui o pedido de hoje quando não há pedido enviado no mês', dcAntes[0] === 'Pedido de hoje (Plano de Compra)');

  // WG-17 lançado com o SAP de uma variante + D-AIR com pedido enviado no mês que chega depois do horizonte do Plano
  await page.evaluate(({ SAP, VAR }) => {
    const v = loadVariantes(); v.push({ _id: uid(), sap: VAR, descricaoSap: 'WG-17', unidadeSap: 'LB', cogs: 0, fator: 1, classificacao: SAP.B }); saveVariantes(v); resetVariantCache();
    const ps = loadPedidos();
    ps.push({ _id: 'pWG', sap: VAR, nome: 'WG-17', unidade: 'LB', quantidade: 15000, modal: 'local', status: 'realizado', origem: 'manual', dataPedido: '2026-11-10T12:00:00.000Z', dataPrevisao: '2026-12-10T12:00:00.000Z', leadtimeAplicado: 30, criadoEm: new Date().toISOString() });
    ps.push({ _id: 'pDA', sap: SAP.A, nome: 'D-AIR', unidade: 'GAL', quantidade: 50, modal: 'ocean', status: 'realizado', origem: 'manual', dataPedido: '2026-11-12T12:00:00.000Z', dataPrevisao: '2027-02-01T12:00:00.000Z', leadtimeAplicado: 81, criadoEm: new Date().toISOString() });
    ps.push({ _id: 'pOld', sap: SAP.A, nome: 'D-AIR', unidade: 'GAL', quantidade: 20, modal: 'ocean', status: 'realizado', origem: 'manual', dataPedido: '2026-10-05T12:00:00.000Z', dataPrevisao: '2026-12-04T12:00:00.000Z', leadtimeAplicado: 60, criadoEm: new Date().toISOString() });
    savePedidos(ps);
    recalcularSnapshot(loadSnapAtual(), true); sincronizarPedidosSugeridos(); window._demandaCompraCache = null;
  }, { SAP, VAR });
  const wg = await page.evaluate(() => gerarLinhasPedidosEnviados().find(l => l._id === 'pWG'));
  ok('Pedido com SAP da variante 101584113 é do WG-17 100003623 (SAP canônico) e ganha o COGS (1,20)', wg.sapCanonico === '100003623' && wg.precoUnitario === 1.2, { c: wg.sapCanonico, p: wg.precoUnitario });
  const b = await page.evaluate(SAP => { const m = CURRENT.materiais.find(x => x.sap === SAP.B); return { ja: m.ja_pedido, c: m.quanto_comprar_novo }; }, SAP);
  ok('Plano do WG-17 desconta os 15.000 LB (chegam 10/12, dentro do horizonte) → compra 0', b.ja === 15000 && b.c === 0, b);
  const eb = await page.evaluate(SAP => { const e = estrategiaPorCadastro(SAP.B); return { pend: e.pendentes.map(p => [p.qty, fmtDataCurta(new Date(p.dataPedido))]), linhas: linhasProjecaoPedidos(e).map(l => [l.tipo, fmtDataCurta(new Date(l.data)), l.qty]) }; }, SAP);
  ok('Estratégia do WG-17 mostra os 15.000 em andamento (pedido de 10/11)', eb.pend.some(p => p[0] === 15000 && p[1] === '10/11/26'), eb.pend);
  ok('Lista do WG-17: Nov = pedido enviado 15.000; nenhum projetado em novembro', eb.linhas[0][0] === 'Pedido enviado' && eb.linhas[0][2] === 15000 && !eb.linhas.some(l => l[0] !== 'Pedido enviado' && /\/11\/26$/.test(l[1])), eb.linhas.slice(0, 4));

  const ea = await page.evaluate(SAP => { const e = estrategiaPorCadastro(SAP.A); const m = CURRENT.materiais.find(x => x.sap === SAP.A);
    return { plano: m.quanto_comprar_novo, ign: e.planoIgnorado, aceitos: e.aceitos.length, linhas: linhasProjecaoPedidos(e).map(l => [l.tipo, fmtDataCurta(new Date(l.data)), l.qty]), pend: e.pendentes.length }; }, SAP);
  ok('D-AIR: Plano ainda sugere compra (o enviado chega depois do horizonte), mas a Estratégia NÃO soma a sugestão — o pedido de novembro é o enviado (50)', ea.plano > 0 && ea.ign.length === 1 && ea.aceitos === 0, ea);
  ok('D-AIR: lista = Enviado 12/11 (50) e projetados a partir de dezembro; o enviado de outubro (20) fica só em andamento', ea.linhas[0][0] === 'Pedido enviado' && ea.linhas[0][2] === 50 && ea.linhas.filter(l => l[0] === 'Pedido enviado').length === 1 && ea.linhas.slice(1).every(l => l[0] === 'Projetado' && !/\/11\/26$/.test(l[1])) && ea.pend === 2, ea.linhas.slice(0, 3));

  // Demanda de Compra = a mesma lista
  const dc = await page.evaluate(() => {
    const d = calcularDemandaCompra(); let iguais = true;
    produtosCompraveis().forEach(p => {
      const esp = linhasProjecaoPedidos(estrategiaPorCadastro(p.sap)).filter(x => x.qty > 0).map(x => x.tipo + '|' + fmtDataCurta(new Date(x.data)) + '|' + x.qty).join(',');
      const got = d.pedidos.filter(x => String(x.sap) === String(p.sap)).map(x => x.tipo + '|' + fmtDataCurta(new Date(x.data)) + '|' + x.qty).join(',');
      if (esp !== got) iguais = false;
    });
    const lb = d.linhas.find(l => l.sap === '100003623');
    return { iguais, nov: lb.porMes['2026-11'], dez: lb.porMes['2026-12'] };
  });
  ok('Demanda de Compra = lista da Estratégia em todos os produtos; WG-17 em Nov/26 = 15.000 (o pedido enviado)', dc.iguais && dc.nov === 15000, dc);

  // tela da Estratégia
  await page.evaluate(SAP => abrirEstrategiaProduto(SAP.A), SAP);
  await page.waitForTimeout(300);
  const txt = await page.$eval('#evEstrategiaBody', b => b.textContent);
  ok('Estratégia avisa que já há pedido enviado no mês e que a sugestão do Plano não é somada', /Já há pedido enviado neste mês/.test(txt) && /não é somada/.test(txt));
  ok('Tabela "Pedidos por mês" com a coluna Tipo (Enviado / Projetado)', /Pedidos por mês/.test(txt) && /Enviado/.test(txt) && /Projetado/.test(txt));
  await page.screenshot({ path: require('./base').OUT + '/est_mes.png' });
  ok('Nenhum erro de JavaScript', erros.length === 0, erros);
  fim(); await browser.close();
})();
