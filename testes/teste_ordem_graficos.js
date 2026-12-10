// Indicadores: reorganizar os gráficos abaixo do DIO arrastando pelo título; a ordem fica salva (sobrevive ao recarregar).
const { abrir, checker, OUT } = require('./base');
(async () => {
  const { browser, page, erros } = await abrir();
  const { ok, fim } = checker();
  const ordem = () => page.$$eval('#indGraficosGrid > .fx-g', cs => cs.map(c => c.dataset.k));
  await page.click("button.tab:has-text('Indicadores')"); await page.waitForTimeout(300);
  ok('Ordem padrão dos 6 gráficos', (await ordem()).join() === 'topProd,topSonda,topOps,compras,topCons,ocioso', await ordem());
  ok('Botão "Ordem padrão" escondido enquanto a ordem é a padrão', await page.$eval('#indOrdemPadrao', b => b.style.visibility === 'hidden'));
  // arrasta "Estoque ocioso" (último) pelo título até o 1º gráfico
  await page.locator('#indGraficosGrid > [data-k="ocioso"] .fx-g-h').dragTo(page.locator('#indGraficosGrid > [data-k="topProd"] .fx-g-h'));
  await page.waitForTimeout(400);
  const o1 = await ordem();
  ok('Arrastar "Estoque ocioso" até o 1º lugar reorganiza a grade', o1[0] === 'ocioso' && o1.length === 6, o1);
  const salvo = await page.evaluate(() => localStorage.getItem('casing_indicadores_ordem_v1'));
  ok('Ordem salva no navegador (casing_indicadores_ordem_v1)', salvo === JSON.stringify(o1), salvo);
  const larg = await page.$eval('#indComprasChart', el => ({ svg: Math.round(el.querySelector('svg').getBoundingClientRect().width), caixa: el.clientWidth }));
  ok('Gráfico movido é redesenhado na largura do novo lugar (SVG = largura do card)', Math.abs(larg.svg - larg.caixa) <= 1, larg);
  // arrastar outro: "Compras × consumo" para depois de "Top produtos — consumo"
  await page.locator('#indGraficosGrid > [data-k="compras"] .fx-g-h').dragTo(page.locator('#indGraficosGrid > [data-k="topCons"] .fx-g-h'));
  await page.waitForTimeout(400);
  const o2 = await ordem();
  ok('Segundo arraste: Compras × consumo vai para depois de Top consumo', o2.indexOf('compras') === o2.indexOf('topCons') + 1, o2);
  // clicar no gráfico (não no título) não arrasta: clique numa barra de produto continua abrindo a Estratégia
  const antes = (await ordem()).join();
  await page.click('#indGraficosGrid > [data-k="topProd"] .fx-bh-r.clic .bar');
  ok('Clique numa barra (fora do título) abre a Estratégia do produto e não mexe na ordem', await page.$eval('#estrategiaModalBg', m => m.classList.contains('open')) && (await ordem()).join() === antes);
  await page.evaluate(() => document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open')));
  await page.screenshot({ path: OUT + '/ordem_graficos.png', fullPage: true });
  // recarregar a página: a ordem continua
  await page.reload(); await page.waitForFunction(() => typeof window.renderIndicadoresTab === 'function'); await page.waitForTimeout(900);
  await page.evaluate(() => document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open')));
  await page.click("button.tab:has-text('Indicadores')"); await page.waitForTimeout(300);
  ok('Depois de recarregar a página a ordem é a mesma', (await ordem()).join() === o2.join(), await ordem());
  ok('Com ordem personalizada, aparece "↺ Ordem padrão"', await page.$eval('#indOrdemPadrao', b => b.style.visibility === 'visible'));
  await page.click('#indOrdemPadrao'); await page.waitForTimeout(300);
  ok('"↺ Ordem padrão" volta a ordem original e limpa o que estava salvo', (await ordem()).join() === 'topProd,topSonda,topOps,compras,topCons,ocioso' && await page.evaluate(() => localStorage.getItem('casing_indicadores_ordem_v1')) === null);
  ok('Nenhum erro de JavaScript', erros.length === 0, erros);
  fim(); await browser.close();
})();
