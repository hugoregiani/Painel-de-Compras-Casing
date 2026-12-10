// Base dos testes (Playwright/Chromium): abre o painel e injeta um cenário SINTÉTICO
// (o relatório real de 27/10 se perdeu com o reinício do container).
const path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const RAIZ = path.resolve(__dirname, '..');
const OUT = path.join(__dirname, 'saida'); require('fs').mkdirSync(OUT, { recursive: true }); // capturas de tela (fora do git)
const APP = 'file://' + path.join(RAIZ, 'painel_compras_casing.html');
const XLSX_JS = path.join(RAIZ, 'ferramenta-local/node_modules/xlsx/dist/xlsx.full.min.js');
const SNAP = '2026-11-20';
const SAP = { A: '101007444', B: '100003623', FI: '1157000', BASE: '1153000', C: '212324', D: '1248178' };

async function abrir(opts = {}) {
  const browser = await chromium.launch(require('fs').existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  const page = await browser.newPage({ viewport: { width: opts.w || 1440, height: opts.h || 950 }, acceptDownloads: true });
  const erros = [];
  page.on('pageerror', e => erros.push(e.message));
  page.on('dialog', d => d.dismiss());
  if(opts.hoje) await page.clock.setFixedTime(new Date(opts.hoje)); // testes escritos num dia específico (pedidos "do mês")
  await page.route('**/xlsx.full.min.js', r => r.fulfill({ path: XLSX_JS, contentType: 'application/javascript' }));
  await page.goto(APP);
  await page.waitForFunction(() => typeof window.recalcularSnapshot === 'function' && typeof window.loadSnapshots === 'function');
  await page.waitForTimeout(700);
  await page.evaluate(({ SNAP, SAP }) => {
    const cad = [
      { sap: SAP.A, nome: 'D-AIR 3000L LIQ', unidade: 'GAL', leadtime: 60, safety: 500, baroid: false, backup: false, fabricacaoInterna: false, coberturaPedidoDias: 30 },
      { sap: SAP.B, nome: 'WG-17', unidade: 'LB', leadtime: 30, safety: 2000, baroid: false, backup: false, fabricacaoInterna: false, coberturaPedidoDias: 30, embalagemMinima: 50 },
      { sap: SAP.FI, nome: 'HALAD-413 LIQ', unidade: 'GAL', leadtime: 0, safety: 0, baroid: false, backup: false, fabricacaoInterna: true },
      { sap: SAP.C, nome: 'BARAZAN D', unidade: 'LB', leadtime: 30, safety: 0, baroid: true, backup: false, fabricacaoInterna: false },
      { sap: SAP.D, nome: 'BOOST BC (CAULIM)', unidade: 'KG', leadtime: 45, safety: 0, baroid: false, backup: false, fabricacaoInterna: false },
    ];
    localStorage.setItem('casing_cadastro_v1', JSON.stringify(cad));
    localStorage.setItem('casing_pedidos_v1', '[]');
    localStorage.setItem('casing_transito_overrides_v1', '{}');
    window.savePlantFilterList(['163B']);
    const zmbl = { titulo: 'ZMBL', headers: ['Plant', 'Storage Location', 'Material Number', 'Material Description', 'base unit of measure', 'Unrestricted', 'L31 USD', 'Currency'],
      rows: [['163B', '1111', SAP.A, 'D-AIR', 'GAL', 1000, 20.4, 'USD'], ['163B', '1111', SAP.B, 'WG-17', 'LB', 1500, 1.2, 'USD'], ['163B', '1111', SAP.D, 'BOOST', 'KG', 100, 0.5, 'USD'], ['163B', '1005', SAP.A, 'D-AIR', 'GAL', 300, 20.4, 'USD']] };
    // ZMPOD de um snapshot antigo: NÃO pode mais contar como em trânsito
    const zmpod = { titulo: 'ZMPOD', headers: ['Plant', 'Sloc', 'Pur.Doc.', 'Material', 'POLineItemDesc', 'Unit', 'GROpenQty', 'Vendor#', 'VendorName', 'Deliv.Date'],
      rows: [['163B', '1111', '4540000001', SAP.A, 'D-AIR', 'GAL', 5000, '1', 'X', '2026-12-01']] };
    const zmqmv = { titulo: 'ZMQMV', headers: ['Plant', 'Location', 'MvT', 'Material', 'MaterialDescription', 'Quantity', 'BUn', 'ProfitCtr', 'PstngDate'], rows: [] };
    const zms5 = { titulo: 'ZMS5', headers: ['Plant', 'Material', 'Material Description', 'Open Qty', 'EUn', 'SO Description', 'Profit Ctr', 'Issue Date', 'Aged ZMSO Age'], rows: [] };
    const jobs = [], matrix = { [SAP.A]: {}, [SAP.B]: {} }; let col = 6;
    ['2026-12-15', '2027-01-15', '2027-02-15', '2027-03-15', '2027-04-15', '2027-05-15', '2027-06-15', '2027-07-15'].forEach((dt, i) => {
      jobs.push({ col, sonda: 'NS-38', poco: 'P' + i, operacao: 'Op' + i, data: dt + 'T00:00:00.000Z', mes: Number(dt.slice(5, 7)), contingencia: false, risco: 0, status: 'Previsto' });
      matrix[SAP.A][col] = 400; matrix[SAP.B][col] = 3000; col++;
    });
    const raw = { zmbl, zmpod, zrec: { titulo: 'ZREC', headers: [], rows: [] }, zmqmv, zms5,
      compiladoGeral: { titulo: 'CG', headers: [], rows: [] },
      operacoes: { jobs, matrix, matrizBruta: JSON.parse(JSON.stringify(matrix)) }, darPorSonda: { rigs: ['NS-38'], data: {} } };
    const s = window.loadSnapshots(); s[SNAP] = { generated_at: new Date().toISOString(), materiais: [], divergencia: [], raw }; window.saveSnapshots(s);
    window.recalcularSnapshot(SNAP, true); window.loadSnapshotIntoView(SNAP);
    document.querySelectorAll('.modal-bg.open').forEach(m => m.classList.remove('open'));
  }, { SNAP, SAP });
  return { browser, page, erros };
}
function checker() {
  const res = [];
  const ok = (nome, cond, extra) => { res.push([nome, !!cond]); console.log((cond ? 'OK   - ' : 'FALHA- ') + nome + (extra !== undefined && !cond ? '  → ' + JSON.stringify(extra) : '')); };
  const fim = () => { const n = res.filter(r => r[1]).length; console.log(`${n}/${res.length}`); return n === res.length; };
  return { ok, fim };
}
module.exports = { abrir, checker, SNAP, SAP, OUT };
