// Upload pela tela com só 4 arquivos (sem ZMPOD/ZREC) → Processar
const { abrir, checker } = require('./base');
(async () => {
  const { browser, page, erros } = await abrir();
  const { ok, fim } = checker();
  const D = __dirname + '/ent/2026-11-26/';
  await page.click("button.tab:has-text('Carregar Dados')");
  for (const s of ['zmbl', 'zmqmv', 'zms5', 'forecast']) { await page.setInputFiles('#f-' + s, D + s + '.xlsx'); }
  await page.fill('#snapMes', '2026-11-26'); await page.dispatchEvent('#snapMes', 'change');
  await page.waitForFunction(() => !document.getElementById('btnProcessar').disabled, null, { timeout: 10000 }).catch(() => {});
  ok('Botão Processar libera com ZMBL, ZMQMV, ZMS5 e Forecast (sem ZMPOD/ZREC)', !(await page.$eval('#btnProcessar', b => b.disabled)));
  await page.click('#btnProcessar');
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => { const s = loadSnapshots()['2026-11-26']; const m = s && s.materiais.find(x => x.sap === '101007444'); return s ? { disp: m && m.disponivel, on: m && m.on_order, zmpod: s.raw.zmpod.rows.length, usage: m && m.usage12m } : null; });
  ok('Snapshot processado: D-AIR disponível 1.000, em trânsito 0, usage 10', r && r.disp === 1000 && r.on === 0 && r.zmpod === 0 && r.usage === 10, r);
  ok('Nenhum erro de JavaScript', erros.length === 0, erros);
  fim(); await browser.close();
})();
