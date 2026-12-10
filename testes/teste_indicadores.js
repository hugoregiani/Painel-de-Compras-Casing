// Raio-X refeito (filtros EARL, 5 cards, cards das sondas) + aba Indicadores (inventário US$, DIO, rankings).
const { abrir, checker, SNAP, SAP } = require('./base');
(async () => {
  const { browser, page, erros } = await abrir();
  const { ok, fim } = checker();
  // ZMS5: D-AIR 200 GAL na NS-38 e WG-17 1.000 LB na NS-40 (SO Description com o código da sonda)
  await page.evaluate(({ SNAP, SAP }) => {
    const s = loadSnapshots();
    s[SNAP].raw.darPorSonda = { rigs: ['NS-38'], data: { [SAP.A]: { 'NS-38': 150 } } }; // DAR: 150 GAL de D-AIR na NS-38
    s[SNAP].raw.zms5.rows = [['163B', SAP.A, 'D-AIR', 200, 'GAL', 'SO NS-38 TAKATSUGU', '', '2026-10-01', 50], ['163B', SAP.B, 'WG-17', 1000, 'LB', 'SO NS-40', '', '2026-11-01', 19]];
    saveSnapshots(s); recalcularSnapshot(SNAP, true); loadSnapshotIntoView(SNAP);
    document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open'));
  }, { SNAP, SAP });
  const est = await page.evaluate(() => CURRENT.raw.estoqueSondaPorMaterial);
  ok('ZMS5 sintético entrou no estoque por sonda', est['101007444']?.['NS-38'] === 200 && est['100003623']?.['NS-40'] === 1000, est);

  // ---------- chave "Inventário das sondas" (a mesma do Plano): DAR (padrão) ----------
  await page.click("button.tab:has-text('Raio-X das Sondas')"); await page.waitForTimeout(200);
  const dar = await page.evaluate(() => ({ f: loadFonteInventarioSonda(), est: window._raioxI.estoqueTotal, on: document.querySelector('#raioxFiltros .fonte-inv-switch button.on')?.dataset.fonte,
    sub: document.querySelectorAll('#raioxIndicadores .fx-kpi')[3].querySelector('em').textContent, card: document.querySelector('#raioxGrid .fx-card:not(.hero) .fx-stats').textContent }));
  ok('Raio-X tem a chave "Inventário das sondas" e começa em DAR (padrão do Plano)', dar.f === 'dar' && dar.on === 'dar', dar);
  ok('Com DAR: total de estoque nas sondas = 150 × 20,40 = US$ 3.060 e o card diz "DAR"', Math.abs(dar.est - 3060) < 0.01 && /^DAR/.test(dar.sub) && /estoque US\$/.test(dar.card) && /^DAR/.test(dar.sub), dar);
  ok('Divergência continua comparando SAP × DAR: (200 − 150) × 20,40 + 1.000 × 1,20 = US$ 2.220', await page.evaluate(() => Math.abs(window._raioxI.divTotalValor - 2220) < 0.01));
  await page.click("button.tab:has-text('Indicadores')"); await page.waitForTimeout(300);
  ok('Indicadores com DAR: inventário inicial = 22.250 (depósito) + 3.060 (DAR) = US$ 25.310', await page.evaluate(() => Math.abs(window._indSerie.valCom[0] - 25310) < 0.01 && !!document.querySelector('#indFiltros .fonte-inv-switch button.on[data-fonte="dar"]')));
  // trocar pela chave do Raio-X → vale para o painel inteiro (Plano incluído)
  await page.click("button.tab:has-text('Raio-X das Sondas')"); await page.waitForTimeout(150);
  await page.click('#raioxFiltros .fonte-inv-switch button[data-fonte="sap"]'); await page.waitForTimeout(400);
  await page.evaluate(() => document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open')));
  const sap = await page.evaluate(() => ({ f: loadFonteInventarioSonda(), plano: document.querySelector('#fonteInvSondaSwitch button.on')?.dataset.fonte, snap: CURRENT.fonteInventarioSonda || loadSnapshots()[loadSnapAtual()].fonteInventarioSonda, est: window._raioxI.estoqueTotal }));
  ok('Clicar em "SAP (ZMS5)" no Raio-X troca a chave do Plano de Compra e recalcula o snapshot', sap.f === 'sap' && sap.plano === 'sap' && sap.snap === 'sap', sap);
  ok('Com SAP: total de estoque nas sondas = US$ 5.280', Math.abs(sap.est - 5280) < 0.01, sap);

  // ---------- Raio-X (SAP) ----------
  const kp = await page.$$eval('#raioxIndicadores .fx-kpi', ks => ks.map(k => ({ l: k.querySelector('span').textContent, b: k.querySelector('b').textContent })));
  ok('Raio-X: 5 cards de indicadores na ordem pedida', kp.map(k => k.l).join('|') === 'Operações previstas|Consumo previsto|Divergência SAP × DAR|Total de estoque nas sondas|Estoque ocioso em sonda', kp.map(k => k.l));
  const I = await page.evaluate(() => { const I = window._raioxI; return { ops: I.totalOps, cons: I.consumoPrevistoValor, est: I.estoqueTotal, div: I.divTotalValor, pares: I.paresDivergentes, oc: I.ociosoTotal, ini: fxRotuloMes(I.F.ini), fim: fxRotuloMes(I.F.fim) }; });
  ok('Período padrão = 6 meses (nov/26 a abr/27)', I.ini === 'nov/26' && I.fim === 'abr/27', I);
  ok('Operações previstas no período = 5 (dez a abr)', I.ops === 5, I);
  ok('Consumo previsto = 5 × (400 × 20,40 + 3.000 × 1,20) = US$ 58.800', Math.abs(I.cons - 58800) < 0.01, I);
  ok('Total de estoque nas sondas (ZMS5) = 200 × 20,40 + 1.000 × 1,20 = US$ 5.280', Math.abs(I.est - 5280) < 0.01, I);
  ok('Divergência SAP × DAR = 2 pares, US$ 2.220 (igual com DAR ou SAP)', I.pares === 2 && Math.abs(I.div - 2220) < 0.01, I);
  ok('KPI mostra US$ 58,8 K e US$ 5,3 K (SAP)', kp[1].b.replace(/\s/g, '') === 'US$58,8K' && kp[3].b.replace(/\s/g, '') === 'US$5,3K', kp);
  const cards = await page.$$eval('#raioxGrid .fx-card', cs => cs.map(c => ({ hero: c.classList.contains('hero'), nome: c.querySelector('.fx-name').textContent, stats: c.querySelector('.fx-stats')?.textContent.replace(/\s+/g, ' ').trim() })));
  ok('Cards: Frota em destaque + NS-38 (Takatsugu) + NS-40 (Corcovado)', cards.length === 3 && cards[0].hero && cards[1].nome === 'Takatsugu' && cards[2].nome === 'Corcovado', cards);
  ok('Card NS-38: 5 operações e estoque SAP US$ 4,1 K', /^5\s*operações/.test(cards[1].stats) && /4,1\s*K/.test(cards[1].stats), cards[1].stats);
  // filtro de período pela grade de meses (clique em dez/26 e depois em jan/27)
  await page.click('#raioxFiltros .fx-box >> nth=0');
  ok('Popover do período abre com 12 meses e a instrução do EARL', await page.$eval('#fxPop', p => p.classList.contains('open') && p.querySelectorAll('.fx-mes-b').length === 12 && /Clique no mês inicial e depois no final/.test(p.textContent)));
  const kDez = 2026 * 12 + 11, kJan = 2027 * 12;
  await page.click(`#fxPop .fx-mes-b[data-k="${kDez}"]`);
  await page.click(`#fxPop .fx-mes-b[data-k="${kJan}"]`);
  const I2 = await page.evaluate(() => ({ ops: window._raioxI.totalOps, cons: window._raioxI.consumoPrevistoValor, box: document.querySelector('#raioxFiltros .fx-box').textContent, aberto: document.getElementById('fxPop').classList.contains('open') }));
  ok('Período dez/26 a jan/27 → 2 operações, US$ 23.520, popover fechado', I2.ops === 2 && Math.abs(I2.cons - 23520) < 0.01 && /dez\/26 a jan\/27/.test(I2.box) && !I2.aberto, I2);
  // filtro de sonda (multi): só NS-40
  await page.click('#raioxFiltros .fx-box >> nth=1');
  await page.click('#fxPop .fx-pop-l label:has-text("Todos") input');
  await page.click('#fxPop .fx-pop-l label:has-text("NS-40") input');
  const I3 = await page.evaluate(() => ({ ops: window._raioxI.totalOps, est: window._raioxI.estoqueTotal, n: document.querySelectorAll('#raioxGrid .fx-card:not(.hero)').length, box: document.querySelectorAll('#raioxFiltros .fx-box')[1].textContent }));
  ok('Sonda = NS-40: 0 operações, estoque US$ 1.200, só 1 card de sonda', I3.ops === 0 && Math.abs(I3.est - 1200) < 0.01 && I3.n === 1 && /NS-40/.test(I3.box), I3);
  await page.mouse.click(5, 5);
  ok('Clicar fora fecha o popover', await page.$eval('#fxPop', p => !p.classList.contains('open')));
  // produto
  await page.evaluate(() => { fxLimpar('raiox'); const F = fxEstado('raiox'); F.produtos = new Set(['101007444']); renderRaioXTab(); });
  const I4 = await page.evaluate(() => ({ cons: window._raioxI.consumoPrevistoValor, est: window._raioxI.estoqueTotal }));
  ok('Produto = D-AIR: consumo 5 × 8.160 = US$ 40.800, estoque nas sondas US$ 4.080', Math.abs(I4.cons - 40800) < 0.01 && Math.abs(I4.est - 4080) < 0.01, I4);
  await page.evaluate(() => { fxLimpar('raiox'); fxEstado('raiox').cont = 'so'; renderRaioXTab(); });
  ok('Só contingência → 0 operações', await page.evaluate(() => window._raioxI.totalOps === 0));
  await page.evaluate(() => fxLimpar('raiox'));
  // clicar num KPI abre o detalhe; clicar num card abre o Raio-X da sonda
  await page.click('#raioxIndicadores .fx-kpi >> nth=3');
  const det = await page.$eval('#raioxDetModalBg', m => ({ open: m.classList.contains('open'), t: document.getElementById('raioxDetTitle').textContent, n: m.querySelectorAll('tbody tr').length }));
  ok('Card "Total de estoque nas sondas" abre o detalhe com as 2 linhas do ZMS5', det.open && /Total de estoque nas sondas/.test(det.t) && det.n === 2, det);
  await page.evaluate(() => document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open')));
  await page.screenshot({ path: require('./base').OUT + '/raiox_novo.png', fullPage: true });
  // cards das sondas: números não se sobrepõem e cabem no card, em várias larguras de tela (no monitor do usuário: 5 colunas)
  for (const w of [1440, 1920, 2200, 390]) {
    await page.setViewportSize({ width: w, height: 950 }); await page.waitForTimeout(150);
    const prob = await page.evaluate(() => { const out = [];
      document.querySelectorAll('#raioxGrid .fx-card:not(.hero)').forEach(c => { const cr = c.getBoundingClientRect(); const bs = [...c.querySelectorAll('.fx-stats > div')].map(d => d.getBoundingClientRect());
        bs.forEach((r, i) => { if (r.right > cr.right - 10 || r.left < cr.left) out.push('fora do card'); bs.forEach((q, j) => { if (j > i && r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1) out.push('sobreposto'); }); }); });
      return { out, larg: document.querySelector('#raioxGrid .fx-card:not(.hero)').getBoundingClientRect().width, av: document.querySelector('#raioxGrid .fx-sc .fx-cmark').textContent, raio: getComputedStyle(document.querySelector('#raioxGrid .fx-sc .fx-cmark')).borderRadius, num: getComputedStyle(document.querySelector('#raioxGrid .fx-sc .fx-stats b')).fontWeight, strip: document.querySelectorAll('#raioxGrid .fx-sc .fx-strip').length, prox: document.querySelector('#raioxGrid .fx-sc .fx-prox').textContent }; });
    ok(`Tela ${w}px: números dos cards das sondas sem sobreposição e dentro do card (card de ${Math.round(prob.larg)}px)`, prob.out.length === 0, prob.out);
    if (w === 1440) ok('Card da sonda = card da página Sondas do EARL v115: selo de cantos 18 px com iniciais (ctIniciais: Takatsugu → TAK), números finos, sem a faixa de 30 dias, rodapé "Próxima operação"', prob.av === 'TAK' && prob.raio === '18px' && prob.num === '300' && prob.strip === 0 && /Próxima operação · 15\/12\/2026/.test(prob.prox), prob);
    if (w === 1920) await page.screenshot({ path: require('./base').OUT + '/raiox_1920.png' });
  }
  await page.setViewportSize({ width: 1440, height: 950 }); await page.waitForTimeout(150);
  await page.click('#raioxGrid .fx-card:not(.hero) >> nth=0');
  ok('Card da sonda abre o Raio-X da NS-38', await page.$eval('#raioxModalBg', m => m.classList.contains('open')) && /NS-38/.test(await page.$eval('#raioxModalTitle', t => t.textContent)));
  await page.evaluate(() => document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open')));

  // ---------- Indicadores ----------
  await page.click("button.tab:has-text('Indicadores')"); await page.waitForTimeout(300);
  const S = await page.evaluate(() => { const S = window._indSerie; return { v0: S.valCom[0], s0: S.valSem[0], c25: S.consV[25], e: Array.from(S.entV).reduce((a, b) => a + b, 0), en: Array.from(S.entNovoV).reduce((a, b) => a + b, 0), dHoje: S.dHoje }; });
  ok('Inventário na data do snapshot = depósito (1.000×20,40 + 1.500×1,20 + 100×0,50) + sondas (5.280) = US$ 27.530', Math.abs(S.v0 - 27530) < 0.01 && Math.abs(S.s0 - 27530) < 0.01, S);
  ok('Consumo em 15/12 (dia 25) = US$ 11.760', Math.abs(S.c25 - 11760) < 0.01, S);
  ok('Entradas novas (pedido de hoje + projetados) > 0 e nenhuma enviada ainda', S.en > 0 && S.e === 0, S);
  // inventário fecha: v(t) = Σ max(0, ...) — confere o produto D-AIR sozinho
  const chk = await page.evaluate(() => {
    const p = window._indSerie.porProd['101007444']; let a = p.ini, okk = true;
    for (let i = 0; i < 365; i++) { a = Math.max(0, a + p.recEnv[i] + p.recNovo[i] - p.cons[i]); }
    const e = estrategiaPorCadastro('101007444');
    const recEsperado = (e.aceitos || []).reduce((s, x) => s + x.qty, 0) + e.pedidosProjetados.filter(x => x.chegadaDia < 365).reduce((s, x) => s + x.qty, 0);
    return { fim: a, invFim: p.invFim, rec: Array.from(p.recNovo).reduce((s, x) => s + x, 0), recEsperado, ini: p.ini };
  });
  ok('D-AIR: estoque inicial 1.200 (1.000 depósito + 200 NS-38) e entradas = pedido de hoje + projetados da Estratégia', chk.ini === 1200 && Math.abs(chk.rec - chk.recEsperado) < 1e-6 && Math.abs(chk.fim - chk.invFim) < 1e-6, chk);
  // DIO mensal de dez/26 = inventário médio ÷ consumo × dias
  await page.click("#indDioSeg button:has-text('Mensal')");
  const dio = await page.evaluate(() => {
    const S = window._indSerie, k = 2026 * 12 + 11; const [a, b] = fxDiasDoPeriodo(S.asOf, S.H, k, k);
    let inv = 0, c = 0; for (let i = a; i <= b; i++) { inv += S.valCom[i]; c += S.consV[i]; }
    const dias = b - a + 1, esperado = (inv / dias) / c * dias;
    const d = window._indDio.find(x => x.k === k);
    return { esperado, got: d && d.dio, dias, nov: window._indDio.find(x => x.k === k - 1).dio };
  });
  ok('DIO de dez/26 = (inventário médio ÷ consumo do mês) × 31 dias', dio.dias === 31 && Math.abs(dio.esperado - dio.got) < 1e-6, dio);
  ok('Nov/26 sem consumo previsto → DIO "sem consumo"', dio.nov === null, dio);
  await page.click("#indDioSeg button:has-text('3 meses móveis')");
  const dio3 = await page.evaluate(() => {
    const S = window._indSerie, k = 2027 * 12; const [a] = fxDiasDoPeriodo(S.asOf, S.H, k - 2, k - 2); const [, b] = fxDiasDoPeriodo(S.asOf, S.H, k, k);
    let inv = 0, c = 0; for (let i = a; i <= b; i++) { inv += S.valCom[i]; c += S.consV[i]; }
    return { esperado: (inv / (b - a + 1)) / c * (b - a + 1), got: window._indDio.find(x => x.k === k).dio };
  });
  ok('DIO 3 meses móveis de jan/27 = nov+dez+jan', Math.abs(dio3.esperado - dio3.got) < 1e-6, dio3);
  // rankings
  const rk = await page.evaluate(() => ({ prod: [...document.querySelectorAll('#indTopProd .nm')].map(e => e.textContent), sonda: [...document.querySelectorAll('#indTopSonda .nm')].map(e => e.textContent), ops: [...document.querySelectorAll('#indTopOps .fx-bh-r')].map(e => e.textContent.replace(/\s+/g, ' ').trim()) }));
  ok('Top produtos: D-AIR (US$ 24,5 K) antes de WG-17 (US$ 3,0 K)', rk.prod[0] === 'D-AIR 3000L LIQ' && rk.prod[1] === 'WG-17', rk.prod);
  ok('Top sondas por inventário: NS-38 antes de NS-40', /^NS-38/.test(rk.sonda[0]) && /^NS-40/.test(rk.sonda[1]), rk.sonda);
  ok('Top sondas por operações nos próximos 6 meses: NS-38 com 5 op.', rk.ops.length === 1 && /NS-38.*5 op\./.test(rk.ops[0]), rk.ops);
  // filtro de produto e período
  await page.evaluate(() => { const F = fxEstado('ind'); F.produtos = new Set(['100003623']); F.ini = 2026 * 12 + 11; F.fim = 2027 * 12 + 1; renderIndicadoresTab(); });
  const S2 = await page.evaluate(() => ({ v0: window._indSerie.valCom[0], kpis: [...document.querySelectorAll('#indKpis .fx-kpi')].map(k => k.querySelector('span').textContent + '=' + k.querySelector('b').textContent) }));
  ok('Produto = WG-17: inventário inicial (1.500 + 1.000) × 1,20 = US$ 3.000', Math.abs(S2.v0 - 3000) < 0.01, S2);
  ok('KPIs dos Indicadores: 5 cards', S2.kpis.length === 5 && /Consumo previsto no período=.*10,8\s*K/.test(S2.kpis[3]), S2.kpis);
  // planta (depósito): só existe 163B; desmarcar tudo zera o depósito
  await page.evaluate(() => { fxLimpar('ind'); const F = fxEstado('ind'); F.plantas = new Set(); renderIndicadoresTab(); });
  ok('Planta sem nenhuma selecionada → só o estoque das sondas (US$ 5.280)', Math.abs(await page.evaluate(() => window._indSerie.valCom[0]) - 5280) < 0.01);
  await page.evaluate(() => fxLimpar('ind'));
  // tooltip do gráfico
  const box = await (await page.$('#indInvChart svg')).boundingBox();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5);
  ok('Tooltip do gráfico do inventário aparece', await page.$eval('#indInvTip', t => t.style.display === 'block' && /Inventário \(com todos os pedidos\)/.test(t.textContent)));
  // tamanho em pixels reais (padrão EARL) e cores da Estratégia
  const geo = await page.evaluate(() => { const g = (id) => { const sv = document.querySelector('#' + id + ' svg'); const r = sv.getBoundingClientRect(); return { h: Math.round(r.height), w: Math.round(r.width), cw: document.getElementById(id).clientWidth, attr: sv.getAttribute('height') }; };
    const pl = [...document.querySelectorAll('#indInvChart polyline')].map(p => p.getAttribute('stroke'));
    return { inv: g('indInvChart'), dio: g('indDioChart'), comp: g('indComprasChart'), pl, setas: document.querySelectorAll('#indInvChart g.ind-clic path[fill="#2ca02c"]').length, fonte: document.querySelector('#indInvChart svg text').getAttribute('font-size') }; });
  ok('Gráficos em pixels reais como no EARL: inventário 320 px, DIO 280 px, compras 260 px de altura e largura = largura do card', geo.inv.h === 320 && geo.dio.h === 280 && geo.comp.h === 260 && Math.abs(geo.inv.w - geo.inv.cw) <= 1 && geo.fonte === '11', geo);
  ok('Inventário com as cores da Estratégia (azul #1f77b4, tracejada #9aa3ad) e setas verdes nas chegadas', geo.pl.includes('#1f77b4') && geo.pl.includes('#9aa3ad') && geo.setas > 0, geo);
  // clicar na barra de consumo da semana de 15/12 (dia 25 → semana que começa no dia 21)
  await page.locator('#indInvChart g.ind-clic[onclick="indDetalheConsumo(21,27)"]').click({ force: true });
  const dc = await page.evaluate(() => ({ t: document.getElementById('raioxDetTitle').textContent, txt: document.getElementById('raioxDetBody').textContent, n: document.querySelectorAll('#raioxDetBody tbody tr').length }));
  ok('Clique na barra laranja abre o consumo da semana: D-AIR e WG-17 da NS-38 em 15/12/2026, total US$ 11.760', /Consumo de 11\/12\/26 a 17\/12\/26/.test(dc.t) && dc.n === 2 && /15\/12\/2026/.test(dc.txt) && /NS-38/.test(dc.txt) && /11\.760,00/.test(dc.txt), dc);
  await page.evaluate(() => document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open')));
  // clicar numa seta de chegada
  const semSeta = await page.evaluate(() => document.querySelector('#indInvChart g.ind-clic[onclick^="indDetalheEntradas"]').getAttribute('onclick').match(/\d+/g).map(Number));
  // clica no meio da seta (sem force: o que estiver por cima no ponto é o que abre)
  await page.locator(`#indInvChart g.ind-clic[onclick="indDetalheEntradas(${semSeta[0]},${semSeta[1]})"] path`).first().click();
  const de = await page.evaluate(([a, b]) => { const S = window._indSerie; let esp = 0; S.prods.forEach(p => p.entradas.forEach(e => { if (e.dia >= a && e.dia <= b) esp += e.qty * p.cogs; })); return { t: document.getElementById('raioxDetTitle').textContent, tot: document.querySelector('#raioxDetBody tfoot').textContent, esp: fmtMoney(esp), n: document.querySelectorAll('#raioxDetBody tbody tr').length }; }, semSeta);
  ok('Clique na seta abre as entradas da semana com o total certo', /^Entradas de/.test(de.t) && de.n > 0 && de.tot.includes(de.esp), de);
  const sobrepostas = await page.evaluate(() => { const xs = [...document.querySelectorAll('#indInvChart g.ind-clic[onclick^="indDetalheEntradas"] rect')].map(r => Math.round(Number(r.getAttribute('x')))); const ord = [...new Set(xs)].sort((a, b) => a - b); let min = 1e9; for (let i = 1; i < ord.length; i++) min = Math.min(min, ord[i] - ord[i - 1]); return min; });
  ok('Setas de chegada não se sobrepõem (agrupadas por semana)', sobrepostas >= 6, sobrepostas);
  await page.evaluate(() => document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open')));
  // DIO pela fórmula da WM: inventário médio ÷ COGS anual × 365
  const d365 = await page.evaluate(() => { const d = window._indDio.find(x => x.dio != null); return { got: d.dio, esp: d.invMedio / (d.cons * 365 / d.dias) * 365, anual: d.cogsAnual, esperadoAnual: d.cons * 365 / d.dias, sub: document.getElementById('indDioSub').textContent }; });
  ok('DIO = inventário médio ÷ COGS anual × 365 (COGS anual = consumo × 365 ÷ dias)', Math.abs(d365.got - d365.esp) < 1e-6 && Math.abs(d365.anual - d365.esperadoAnual) < 1e-6 && /× 365/.test(d365.sub), d365);
  await page.screenshot({ path: require('./base').OUT + '/indicadores.png', fullPage: true });
  // ações das duas abas não se atrapalham: voltar ao Raio-X e clicar num KPI
  await page.click("button.tab:has-text('Raio-X das Sondas')"); await page.waitForTimeout(150);
  await page.evaluate(() => renderIndicadoresTab());
  await page.click('#raioxIndicadores .fx-kpi >> nth=0');
  ok('Depois de renderizar os Indicadores, o KPI do Raio-X continua abrindo o detalhe certo', /Operações previstas/.test(await page.$eval('#raioxDetTitle', t => t.textContent)));
  await page.evaluate(() => document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open')));
  // celular
  await page.setViewportSize({ width: 390, height: 840 });
  await page.click("button.tab:has-text('Indicadores')"); await page.waitForTimeout(200);
  const larg = await page.evaluate(() => document.documentElement.scrollWidth);
  ok('Largura de celular (390 px) sem rolagem horizontal na aba Indicadores', larg <= 392, larg);
  await page.screenshot({ path: require('./base').OUT + '/indicadores_cel.png', fullPage: true });
  ok('Nenhum erro de JavaScript', erros.length === 0, erros);
  fim(); await browser.close();
})();
