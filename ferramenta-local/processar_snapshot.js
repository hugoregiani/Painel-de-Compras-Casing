#!/usr/bin/env node
'use strict';

// ============================================================================
// Ferramenta local — gera o snapshot .json a partir dos relatórios do mês
// (ZMBL, ZMQMV, ZMS5 e Forecast — ZMPOD/ZREC não são mais usados desde 26/11/2026) sem precisar
// carregar cada arquivo manualmente na aba "Carregar Dados" do painel.
//
// Uso:
//   node processar_snapshot.js entrada/2026-10-13
//
// A pasta informada deve ter o nome no formato AAAA-MM-DD (a data de
// referência do snapshot) e conter os arquivos .xlsx/.xlsm dentro (não
// importa o nome dos arquivos — eles são identificados automaticamente pelas
// colunas/abas). O formato antigo AAAA-MM (sem dia) também é aceito. O
// resultado é gravado em saida/<nome-da-pasta>.json.
//
// LEITURA PELO NOME (não pela posição):
//  - Relatórios SAP: cada relatório é reconhecido pelos títulos das colunas
//    obrigatórias (em qualquer aba, cabeçalho em qualquer uma das 10 primeiras
//    linhas) e o painel lê cada campo pelo título — se a ordem das colunas
//    mudar, nada precisa ser ajustado. Títulos aceitos: ver COLUNAS_RELATORIO
//    abaixo (layout de out/2026 e o antigo). Ex.: ZMBL "Material Number",
//    "L31 USD"; ZMPOD "Pur.Doc.", "GROpenQty", "Deliv.Date"; ZMQMV "MvT",
//    "Location", "PstngDate"; ZMS5 "SO Description", "Issue Date",
//    "Aged ZMSO Age". Títulos escritos juntos ou separados valem igual
//    ("GROpenQty" = "GR Open Qty").
//  - Forecast, aba "Compilado Geral": rótulos na coluna F (da linha 1 até a
//    primeira célula vazia), valores de cada operação a partir da coluna G;
//    itens (Casing) = linhas com número SAP na coluna A. Aba "DAR": igual antes.
//
// IMPORTANTE: este script só faz a EXTRAÇÃO bruta das planilhas. Nenhuma
// conversão de unidade, canonicalização por SAP ou regra de negócio (§8 do
// CLAUDE.md) é aplicada aqui — tudo isso continua no navegador, dentro de
// recalcularSnapshot(). As funções de leitura abaixo são ESPELHO das do
// painel_compras_casing.html (mesmos nomes) — se mudar lá, mude aqui.
// ============================================================================

const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');

// Versão desta ferramenta — aparece no início de cada execução, pra conferir se o arquivo foi mesmo substituído.
const VERSAO = '2026-12-10 Casing V2 (painel de Compras de Casing Equipment; ZMPOD e ZREC não são usados)';

const REPORT_DEFS = {
  zmbl:     { label: 'ZMBL',     desc: 'Estoque em almoxarifado',   sheet: 'Sheet1',  requiredHeaders: ['Plant', 'Material Number', 'Storage Location', 'Unrestricted'], camposObrigatorios: ['plant', 'material', 'sl', 'unrestricted'] },
  // ZMPOD/ZREC: não são mais usados (26/11/2026 — os pedidos em trânsito são controlados no painel, em Pedidos
  // Enviados). Continuam reconhecidos só pra avisar e ignorar, se estiverem na pasta.
  zmpod:    { label: 'ZMPOD',    desc: 'Pedidos em aberto',     sheet: 'RawData', requiredHeaders: ['Material', 'Plant', 'GROpenQty'], camposObrigatorios: ['material', 'plant', 'grOpen'], opcional: true, ignorado: true },
  zrec:     { label: 'ZREC',     desc: 'Em trânsito',           sheet: 'RawData', requiredHeaders: ['Comp', 'Purchasing Document', 'Quantity', 'Material', 'Supplier'], opcional: true, ignorado: true },
  zmqmv:    { label: 'ZMQMV',    desc: 'Consumo 12 meses',      sheet: 'Sheet1',  requiredHeaders: ['Plant', 'MvT', 'Material', 'Quantity'], camposObrigatorios: ['plant', 'movType', 'material', 'quantity'] },
  zms5:     { label: 'ZMS5',     desc: 'Estoque por sonda',     sheet: 'Sheet1',  requiredHeaders: ['Plant', 'SO Description', 'Material', 'Open Qty'], camposObrigatorios: ['plant', 'soDesc', 'material', 'openQty'] },
  forecast: { label: 'Forecast', desc: 'Projeto Forecast (.xlsm)', sheet: null, requiredSheets: ['Compilado Geral'] },
};

// Frota (mesma lista RIGS do painel) — usada só pra avisar linhas do ZMS5 cuja
// SO Description não contém o nome de nenhuma sonda.
const RIGS = ['NS-28', 'NS-29', 'NS-31', 'NS-32', 'NS-38', 'NS-39', 'NS-40', 'NS-41', 'NS-42', 'NS-43', 'NS-44', 'NS-45', 'NS-47', 'NS-48', 'NS-51', 'NS-52', 'NS-54', 'NS-55', 'NS-56', 'NS-57', 'NS-58', 'NS-59', 'NS-60', 'NS-61', 'NS-62', 'NS-63', 'SS-70', 'SS-73', 'SS-75', 'SS-79', 'SS-81', 'SS-83', 'SS-92', 'Q7000', 'Mykonos'];
// Espelho de APELIDOS_SONDA/sondaNaDescricao do painel: nome da sonda no texto da SO Description -> código.
const APELIDOS_SONDA = [
  ['WEST POLARIS', 'NS-28'], ['CAROLINA', 'NS-29'], ['PETROBRAS 10000', 'NS-31'], ['NORBE VIII', 'NS-32'], ['NORBE IX', 'NS-33'],
  ['TAKATSUGU', 'NS-38'], ['CORCOVADO', 'NS-40'], ['ODN I', 'NS-41'], ['ODN II', 'NS-42'], ['AMARALLINA', 'NS-43'], ['AMARALINA', 'NS-43'],
  ['LAGUNA STAR', 'NS-44'], ['BRAVA STAR', 'NS-45'], ['WEST TELLUS', 'NS-47'], ['SIEM HELIX 2', 'NS-52'], ['DS-4', 'NS-54'],
  ['WEST JUPITER', 'NS-55'], ['ORION', 'NS-56'], ['DS-8', 'NS-58'], ['FAYE KOZACK', 'NS-59'], ['AQUILA', 'NS-60'], ['ATLANTIC ZONDA', 'NS-61'],
  ['WEST AURIGA', 'NS-62'], ['TIDAL ACTION', 'NS-63'], ['SSV VICTORIA', 'SS-70'], ['GOLD STAR', 'SS-73'], ['NOBLE COURAGE', 'SS-75'],
  ['RIGMAR 151', 'SS-81'], ['ALPHA STAR', 'SS-83'], ['NANHAI VIII', 'SS-92'], ['MYKONOS', 'Mykonos'],
];
function sondaNaDescricao(texto) {
  const t = String(texto || '').toUpperCase();
  const porCodigo = RIGS.slice().sort((a, b) => b.length - a.length).find(r => /^(NS|SS)-|^Q\d/.test(r) && t.includes(r.toUpperCase()));
  if (porCodigo) return porCodigo;
  const porNome = APELIDOS_SONDA.slice().sort((a, b) => b[0].length - a[0].length)
    .find(([nome]) => new RegExp('(^|[^A-Z0-9])' + nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^A-Z0-9]|$)').test(t));
  return porNome ? porNome[1] : null;
}

// Espelho de resolvedorSondaZms5 do painel: sonda pela SO Description; senão pela coluna "Name" (poço) — primeiro
// pelo texto, depois pelas outras linhas do ZMS5 com o mesmo poço e sonda na SO, depois pelo Poço → Sonda do Forecast.
function normPoco(p) { return String(p ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function resolvedorSondaZms5(rawZms5, cS, operacoes) {
  const cel = (row, i) => (i === undefined || i < 0 || !row) ? null : row[i];
  const maisFrequente = cont => { const out = {}; Object.entries(cont).forEach(([k, m]) => { out[k] = Object.entries(m).sort((a, b) => b[1] - a[1])[0][0]; }); return out; };
  const cont = {};
  (rawZms5?.rows || []).forEach(row => {
    const k = normPoco(cel(row, cS.poco)), rig = sondaNaDescricao(cel(row, cS.soDesc));
    if (k && rig) { cont[k] = cont[k] || {}; cont[k][rig] = (cont[k][rig] || 0) + 1; }
  });
  const contF = {};
  (operacoes?.jobs || []).forEach(j => {
    const k = normPoco(j.poco), rig = String(j.sonda || '').trim();
    if (k && rig) { contF[k] = contF[k] || {}; contF[k][rig] = (contF[k][rig] || 0) + 1; }
  });
  const pocoZms5 = maisFrequente(cont), pocoForecast = maisFrequente(contF);
  return row => {
    const pelaSO = sondaNaDescricao(cel(row, cS.soDesc)); if (pelaSO) return pelaSO;
    const poco = cel(row, cS.poco);
    const peloNome = sondaNaDescricao(poco); if (peloNome) return peloNome;
    const k = normPoco(poco);
    return (k && (pocoZms5[k] || pocoForecast[k])) || null;
  };
}

// ---- Espelho de normalizarTextoColuna/acharPorApelido/COLUNAS_RELATORIO do painel ----
function normalizarTextoColuna(s) {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
// Igual ao normalizado OU igual sem espaços ("GROpenQty" = "GR Open Qty"); senão, o primeiro que começa com o
// apelido. Apelido com "=" na frente só vale exato.
function acharPorApelido(textosNormalizados, apelidos) {
  const compactos = textosNormalizados.map(t => String(t).replace(/ /g, ''));
  for (const a0 of apelidos) {
    const a = a0.replace(/^=/, '');
    let i = textosNormalizados.indexOf(a);
    if (i < 0) i = compactos.indexOf(a.replace(/ /g, ''));
    if (i >= 0) return i;
  }
  for (const a of apelidos) { if (a.startsWith('=')) continue; const i = textosNormalizados.findIndex(t => t.startsWith(a + ' ')); if (i >= 0) return i; }
  return -1;
}
const COLUNAS_RELATORIO = {
  zmbl:  { plant: ['plant', '=plnt'], material: ['material number', 'material', 'material #', 'material no'], descricao: ['material description', 'description'],
           sl: ['storage location', 'sloc'], qi: ['in quality insp', 'in quality inspection', 'quality inspection'], unrestricted: ['unrestricted'],
           uom: ['base unit of measure', 'base unit of mesure', 'base unit', '=bun', '=uom'], cogs: ['l31 usd', 'l31'], moeda: ['currency', '=crcy'] },
  zmpod: { po: ['pur doc', 'purchase order', 'purchase order #', 'po number', 'purch doc', 'purchasing document'], vendorNum: ['=vendor', 'vendor number', '=vendor no'],
           vendor: ['vendor name', 'vendorname'], material: ['material', 'material #', 'material number'],
           descricao: ['po line item desc', 'polineitemdesc', 'description'], grOpen: ['gr open qty', 'gr open'], uom: ['=unit', 'order unit', '=un'],
           plant: ['plant', '=plnt'], sl: ['sloc', 'storage location'], deliveryDate: ['deliv date', 'delivery date'],
           profitCenter: ['profit center', 'profit ctr'], grOpenValue: ['gr open value ec', 'gr open value'] },
  zmqmv: { plant: ['plant', '=plnt'], sl: ['storage location', 'sloc', '=location'], movType: ['movement type', 'mvt type', '=mvt'], material: ['material'],
           descricao: ['material description', 'materialdescription'], quantity: ['quantity', 'qty'], uom: ['=bun', 'base unit', '=unit'],
           profitCenter: ['profit center', 'profit ctr'], data: ['pstng date', 'posting date'] },
  zms5:  { profitCenter: ['profit ctr', 'profit center'], plant: ['plant', '=plnt'], soDesc: ['so description', 'sales order description'],
           material: ['material'], descricao: ['material description'], openQty: ['open qty', 'open quantity'], uom: ['=eun', '=bun', '=unit', 'base unit'],
           issueDate: ['issue date'], idadeDias: ['aged zmso age', 'zmso age', 'aged zmso', 'age days', '=age'], poco: ['=name', 'well name'] },
};
// Campos que não são obrigatórios: a conferência avisa, mas não trava (ex: o ZMBL novo não tem "In Quality Insp.").
const CAMPOS_OPCIONAIS = { zmbl: ['qi', 'descricao', 'uom', 'cogs', 'moeda'], zmpod: ['po', 'vendorNum', 'vendor', 'descricao', 'uom', 'sl', 'deliveryDate', 'profitCenter', 'grOpenValue'],
  zmqmv: ['sl', 'descricao', 'uom', 'profitCenter', 'data'], zms5: ['profitCenter', 'descricao', 'uom', 'issueDate', 'idadeDias', 'poco'] };

function sheetRows(wb, name) {
  const sh = wb.Sheets[name];
  if (!sh) return null;
  return XLSX.utils.sheet_to_json(sh, { header: 1, defval: null, raw: true });
}

// Espelho de localizarRelatorio(): aba (preferindo a "oficial") + linha do
// cabeçalho (entre as 10 primeiras) que têm todas as colunas obrigatórias.
function localizarRelatorio(slot, wb) {
  const def = REPORT_DEFS[slot];
  const obrig = def.requiredHeaders.map(normalizarTextoColuna);
  const temCabecalho = hs => def.camposObrigatorios
    ? def.camposObrigatorios.every(c => acharPorApelido(hs, COLUNAS_RELATORIO[slot][c]) >= 0)
    : obrig.every(h => acharPorApelido(hs, [h]) >= 0);
  const abas = [def.sheet, ...wb.SheetNames.filter(n => n !== def.sheet)].filter(n => n && wb.Sheets[n]);
  for (const nome of abas) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, defval: null, raw: true });
    for (let r = 0; r < Math.min(10, rows.length); r++) {
      const hs = (rows[r] || []).map(normalizarTextoColuna);
      if (temCabecalho(hs)) return { aba: nome, linhaCabecalho: r, rows };
    }
  }
  return null;
}

function captureRaw(rowsArr, titulo, linhaCabecalho) {
  const lc = linhaCabecalho || 0;
  const headers = (rowsArr[lc] || []).map(h => (h == null ? '' : String(h)));
  const rows = rowsArr.slice(lc + 1).filter(r => r && r.some(c => c !== null && c !== undefined && c !== ''));
  return { titulo, headers, rows };
}

function parseRiscoOperacao(valor) {
  if (valor === null || valor === undefined || valor === '') return 0;
  let n = Number(String(valor).replace('%', '').replace(',', '.').trim());
  if (isNaN(n)) return 0;
  if (n > 1) n = n / 100;
  return Math.min(1, Math.max(0, n));
}

function operacaoEhContingencia(valor) {
  return String(valor || '').trim().toUpperCase() === 'SIM';
}

// ---- Espelho de lerCompiladoGeral() do painel ----
const ROTULOS_COMPILADO_GERAL = {
  sonda: ['sonda'], poco: ['poco'], campo: ['campo'], operacao: ['operacao descricao', 'operacao', 'descricao'],
  fase: ['fase do poco', 'fase'], tipoOperacao: ['tipo operacao', 'tipo de operacao'], risco: ['risco'],
  contingencia: ['contingencia'], data: ['data da operacao', 'data'], mes: ['mes'], responsavel: ['responsavel'], status: ['status'],
};
function dataDaCelula(v) {
  if (Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime())) return v;
  if (typeof v === 'string') { const m = v.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])); }
  return null;
}
function ehCodigoSap(v) { return v !== null && v !== undefined && /^\d{4,}$/.test(String(v).trim()); }
function lerCompiladoGeral(cgRows) {
  const COL_ROTULO = 5; // coluna F
  const rotulos = [];
  for (let r = 0; r < cgRows.length; r++) {
    const v = (cgRows[r] || [])[COL_ROTULO];
    if (v === null || v === undefined || String(v).trim() === '') break;
    rotulos.push(normalizarTextoColuna(v));
  }
  const linha = {};
  Object.entries(ROTULOS_COMPILADO_GERAL).forEach(([campo, apelidos]) => { const i = acharPorApelido(rotulos, apelidos); if (i >= 0) linha[campo] = i; });
  if (linha.sonda !== undefined) {
    const get = (campo, c) => (linha[campo] !== undefined ? (cgRows[linha[campo]] || [])[c] : null);
    const txt = v => (v === null || v === undefined ? '' : (typeof v === 'string' ? v.trim() : v));
    const largura = Math.max(0, ...Object.values(linha).map(r => (cgRows[r] || []).length));
    const jobs = [];
    for (let c = COL_ROTULO + 1; c < largura; c++) {
      const sonda = txt(get('sonda', c));
      if (!sonda || sonda === 'Frente') continue;
      const dt = dataDaCelula(get('data', c));
      const mesCel = get('mes', c);
      const mes = linha.mes !== undefined
        ? ((typeof mesCel === 'number' && mesCel >= 1 && mesCel <= 12) ? mesCel : null)
        : (dt ? dt.getMonth() + 1 : null);
      jobs.push({ col: c, sonda: String(sonda), poco: txt(get('poco', c)), operacao: txt(get('operacao', c)),
        data: dt ? dt.toISOString() : null, mes,
        contingencia: operacaoEhContingencia(get('contingencia', c)), risco: parseRiscoOperacao(get('risco', c)),
        campo: txt(get('campo', c)), status: txt(get('status', c)), responsavel: txt(get('responsavel', c)),
        fase: txt(get('fase', c)), tipoOperacao: txt(get('tipoOperacao', c)) });
    }
    const materiais = [];
    for (let r = rotulos.length; r < cgRows.length; r++) {
      const row = cgRows[r];
      if (row && ehCodigoSap(row[0])) materiais.push({ rowIdx: r, sap: String(row[0]).trim(), produto: row[1] || '' });
    }
    return { layout: 'rotulos', jobs, materiais, rotulos: Object.keys(linha), rotulosLidos: rotulos };
  }
  // Layout antigo (linhas fixas) — mantido por compatibilidade.
  const jobs = [];
  if (cgRows.length > 17) {
    const riscoRow = cgRows[3] || [], sondaRow = cgRows[4] || [], pocoRow = cgRows[5] || [],
          opRow = cgRows[7] || [], contingenciaRow = cgRows[11] || [], dataRow = cgRows[10] || [], mesRow = cgRows[17] || [];
    for (let c = 5; c < sondaRow.length; c++) {
      const sonda = sondaRow[c] ? String(sondaRow[c]).trim() : sondaRow[c];
      if (!sonda || sonda === 'Frente') continue;
      const data = dataRow[c];
      const mes = mesRow[c];
      jobs.push({
        col: c, sonda,
        poco: pocoRow[c] || '',
        operacao: opRow[c] || '',
        data: (Object.prototype.toString.call(data) === '[object Date]') ? data.toISOString() : null,
        mes: (typeof mes === 'number' && mes >= 1 && mes <= 12) ? mes : null,
        contingencia: operacaoEhContingencia(contingenciaRow[c]),
        risco: parseRiscoOperacao(riscoRow[c]),
      });
    }
  }
  const materiais = [];
  for (let r = 28; r < cgRows.length; r++) {
    const row = cgRows[r]; if (!row || row[0] === null || row[0] === undefined || row[0] === '') continue;
    materiais.push({ rowIdx: r, sap: String(row[0]), produto: row[1] || '' });
  }
  return { layout: 'legado', jobs, materiais, rotulos: [], rotulosLidos: rotulos };
}

// Espelho de parseOperacoesConsumo() do painel.
function parseOperacoesConsumo(wbForecast) {
  const cgRows = sheetRows(wbForecast, 'Compilado Geral') || [];
  const cg = lerCompiladoGeral(cgRows);
  const jobs = cg.jobs;
  const cmpTxt = (a, b) => String(a).localeCompare(String(b), 'pt-BR', { numeric: true });
  jobs.sort((a, b) => cmpTxt(a.operacao, b.operacao));
  jobs.sort((a, b) => cmpTxt(a.poco, b.poco));
  jobs.sort((a, b) => {
    const ad = a.data ? new Date(a.data).getTime() : 0, bd = b.data ? new Date(b.data).getTime() : 0;
    return ad - bd;
  });
  jobs.sort((a, b) => cmpTxt(a.sonda, b.sonda));

  const matrix = {};
  const matrizBruta = {};
  cg.materiais.forEach(mr => {
    const row = cgRows[mr.rowIdx];
    if (!matrix[mr.sap]) { matrix[mr.sap] = {}; matrizBruta[mr.sap] = {}; }
    jobs.forEach(j => {
      const bruto = Number(row[j.col]) || 0;
      matrizBruta[mr.sap][j.col] = (matrizBruta[mr.sap][j.col] || 0) + bruto;
      matrix[mr.sap][j.col] = (matrix[mr.sap][j.col] || 0) + bruto * (1 - j.risco);
    });
  });
  return { ops: { jobs, matrix, matrizBruta }, cg };
}

// Espelho de parseCompiladoGeralRaw() — só usada pela aba "Hub de Relatórios".
function parseCompiladoGeralRaw(wbForecast) {
  const cgRows = sheetRows(wbForecast, 'Compilado Geral') || [];
  const cg = lerCompiladoGeral(cgRows);
  const jobs = cg.jobs.filter(j => j.mes !== null);
  const rows = [];
  cg.materiais.forEach(mr => {
    const row = cgRows[mr.rowIdx];
    jobs.forEach(j => {
      const v = Number(row[j.col]) || 0;
      if (v !== 0) rows.push([j.sonda, j.mes, mr.sap, mr.produto, v]);
    });
  });
  return { titulo: 'Compilado Geral — Consumo Previsto', headers: ['Sonda', 'Mês', 'SAP', 'Produto', 'Quantidade'], rows };
}

// Espelho de parseDarPorSonda() — aba DAR (sem mudança de layout): linha 1 =
// cabeçalho com o nome das sondas a partir da coluna D; coluna A = SAP.
function parseDarPorSonda(wbForecast) {
  const rows = sheetRows(wbForecast, 'DAR') || [];
  if (!rows.length) return { rigs: [], data: {} };
  const header = rows[0];
  const rigCols = [];
  for (let c = 3; c < header.length; c++) {
    if (header[c]) rigCols.push({ col: c, rig: String(header[c]).trim() });
  }
  const data = {};
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r]; if (!row || row[0] === null || row[0] === undefined || row[0] === '') continue;
    const sap = String(row[0]);
    const perRig = {};
    rigCols.forEach(({ col, rig }) => {
      const v = row[col];
      if (typeof v === 'number' && v !== 0) perRig[rig] = v;
    });
    data[sap] = perRig;
  }
  return { rigs: rigCols.map(r => r.rig), data };
}

// Espelho de parseDivergenciaSapDar().
function parseDivergenciaSapDar(wbForecast) {
  const divRows = sheetRows(wbForecast, 'Divergência SAP-DAR') || [];
  const divergencia = [];
  for (let r = 7; r < divRows.length; r++) {
    const row = divRows[r]; if (!row || !row[0]) continue;
    divergencia.push({
      sonda: row[0], contrato: row[1], empresa: row[2], engenheiro: row[3],
      dar: Number(row[4]) || 0, sap: Number(row[5]) || 0,
      delta: (Number(row[5]) || 0) - (Number(row[4]) || 0),
    });
  }
  return divergencia;
}

// Identifica qual relatório é o arquivo (pelo conteúdo, não pelo nome). O
// Forecast é reconhecido pela aba "Compilado Geral" — ele também tem abas com
// cópias dos relatórios SAP, então nunca é testado como relatório SAP.
function identificar(wb) {
  if (wb.Sheets['Compilado Geral']) return [{ slot: 'forecast' }];
  return Object.keys(REPORT_DEFS)
    .filter(slot => slot !== 'forecast')
    .map(slot => ({ slot, loc: localizarRelatorio(slot, wb) }))
    .filter(m => m.loc);
}

// Quando um arquivo não é reconhecido: mostra, pra cada relatório SAP, o melhor cabeçalho encontrado e quais
// colunas obrigatórias faltaram — assim dá pra ver na hora se é o arquivo errado ou um título diferente.
function diagnosticarArquivo(wb) {
  let melhor = null;
  wb.SheetNames.forEach(aba => {
    const rows = sheetRows(wb, aba) || [];
    rows.slice(0, 10).forEach((row, i) => {
      const hs = (row || []).map(normalizarTextoColuna);
      Object.keys(REPORT_DEFS).filter(sl => REPORT_DEFS[sl].camposObrigatorios).forEach(sl => {
        const obrig = REPORT_DEFS[sl].camposObrigatorios;
        const faltam = obrig.filter(c => acharPorApelido(hs, COLUNAS_RELATORIO[sl][c]) < 0);
        const nota = obrig.length - faltam.length;
        if (!melhor || nota > melhor.nota) melhor = { nota, sl, aba, linha: i + 1, faltam, cab: (row || []).filter(v => v !== null && v !== '').slice(0, 14) };
      });
    });
  });
  if (!melhor) return '      (nenhuma aba com dados)';
  return `      Mais parecido com ${REPORT_DEFS[melhor.sl].label} (aba "${melhor.aba}", linha ${melhor.linha}); faltou achar: ${melhor.faltam.map(c => c + ' (' + COLUNAS_RELATORIO[melhor.sl][c].map(a => a.replace(/^=/, '')).join(' / ') + ')').join(', ')}\n`
       + `      Títulos dessa linha: ${melhor.cab.map(v => '"' + v + '"').join(', ')}`;
}

function erro(msg) {
  console.error('\n✗ ' + msg + '\n');
  process.exit(1);
}

function main() {
  const pastaArg = process.argv[2];
  if (!pastaArg) {
    erro('Uso: node processar_snapshot.js <pasta-do-snapshot>\nEx: node processar_snapshot.js entrada/2026-10-13');
  }
  const pasta = path.resolve(pastaArg);
  if (!fs.existsSync(pasta) || !fs.statSync(pasta).isDirectory()) {
    erro(`Pasta não encontrada: ${pasta}`);
  }
  const mesRef = path.basename(pasta);
  if (!/^\d{4}-(0[1-9]|1[0-2])(-\d{2})?$/.test(mesRef)) {
    erro(`O nome da pasta ("${mesRef}") precisa estar no formato AAAA-MM-DD (ex: 2026-10-13) — é ele que define a data de referência do snapshot. O formato antigo AAAA-MM (ex: 2026-10) também é aceito.`);
  }

  const arquivos = fs.readdirSync(pasta)
    .filter(f => /\.(xlsx|xlsm|xls)$/i.test(f) && !f.startsWith('~$'));
  if (!arquivos.length) {
    erro(`Nenhum arquivo .xlsx/.xlsm encontrado em ${pasta}`);
  }

  console.log(`\nFerramenta local — versão ${VERSAO}`);
  console.log(`\nProcessando snapshot ${mesRef} — ${arquivos.length} arquivo(s) encontrado(s) em ${pasta}\n`);

  const slots = {}; // slot -> {nomeArquivo, wb, loc}
  const naoReconhecidos = [];
  const ambiguos = [];

  arquivos.forEach(nomeArquivo => {
    const fp = path.join(pasta, nomeArquivo);
    let wb;
    try {
      wb = XLSX.readFile(fp, { cellDates: true });
    } catch (e) {
      erro(`Não foi possível ler "${nomeArquivo}" (${e.message}). Confirme se é um .xlsx/.xlsm válido, não corrompido.`);
    }
    const matches = identificar(wb);
    if (matches.length === 0) {
      naoReconhecidos.push({ nomeArquivo, diag: diagnosticarArquivo(wb) });
    } else if (matches.length > 1) {
      ambiguos.push({ nomeArquivo, matches: matches.map(m => m.slot) });
    } else {
      const { slot, loc } = matches[0];
      if (slots[slot]) {
        erro(`Dois arquivos parecem ser o mesmo relatório (${REPORT_DEFS[slot].label}): "${slots[slot].nomeArquivo}" e "${nomeArquivo}". Deixe só um dos dois na pasta.`);
      }
      slots[slot] = { nomeArquivo, wb, loc };
      const onde = loc ? `  (aba "${loc.aba}", cabeçalho na linha ${loc.linhaCabecalho + 1})` : '';
      console.log(`  ✓ ${REPORT_DEFS[slot].label.padEnd(9)} ← ${nomeArquivo}${onde}`);
    }
  });

  if (ambiguos.length) {
    ambiguos.forEach(a => console.error(`  ⚠ "${a.nomeArquivo}" bate com mais de um relatório (${a.matches.join(', ')}) — verifique o arquivo.`));
    erro('Resolva a ambiguidade acima antes de continuar.');
  }
  if (naoReconhecidos.length) {
    naoReconhecidos.forEach(f => console.error(`  ⚠ "${f.nomeArquivo}" não corresponde a nenhum dos relatórios esperados — verifique se é o arquivo certo (abas/colunas).\n${f.diag}`));
  }

  const faltando = Object.keys(REPORT_DEFS).filter(slot => !slots[slot] && !REPORT_DEFS[slot].opcional);
  if (faltando.length) {
    erro(`Faltam ${faltando.length} relatório(s) na pasta: ${faltando.map(s => REPORT_DEFS[s].label).join(', ')}.`);
  }
  ['zmpod', 'zrec'].filter(s => slots[s]).forEach(s => console.log(`  · ${REPORT_DEFS[s].label} encontrado ("${slots[s].nomeArquivo}") — não é mais usado (os pedidos em trânsito são controlados no painel, em Pedidos › Pedidos Enviados). Ignorado.`));

  const cap = (slot, titulo) => (slots[slot]
    ? captureRaw(slots[slot].loc.rows, titulo, slots[slot].loc.linhaCabecalho)
    : { titulo, headers: [], rows: [] });

  const wbForecast = slots.forecast.wb;
  const { ops, cg } = parseOperacoesConsumo(wbForecast);
  const raw = {
    zmbl: cap('zmbl', 'ZMBL — Estoque em Almoxarifado'),
    zmpod: { titulo: 'ZMPOD — Pedidos em Aberto (não usado)', headers: [], rows: [] },
    zrec: { titulo: 'ZREC — Em Trânsito (não usado)', headers: [], rows: [] },
    zmqmv: cap('zmqmv', 'ZMQMV — Consumo 12 Meses'),
    zms5: cap('zms5', 'ZMS5 — Estoque por Sonda'),
    compiladoGeral: parseCompiladoGeralRaw(wbForecast),
    operacoes: ops,
    darPorSonda: parseDarPorSonda(wbForecast),
  };
  const divergencia = parseDivergenciaSapDar(wbForecast);

  // ---- Conferência: colunas achadas em cada relatório SAP ----
  console.log('\nColunas lidas (pelo nome do cabeçalho):');
  ['zmbl', 'zmqmv', 'zms5'].forEach(slot => {
    const hs = raw[slot].headers.map(normalizarTextoColuna);
    const partes = Object.entries(COLUNAS_RELATORIO[slot]).map(([campo, apelidos]) => {
      const i = acharPorApelido(hs, apelidos);
      return i >= 0 ? `${campo}="${raw[slot].headers[i]}"` : ((CAMPOS_OPCIONAIS[slot] || []).includes(campo) ? `${campo}=(não tem)` : `${campo}=⚠ NÃO ENCONTRADA`);
    });
    console.log(`  ${REPORT_DEFS[slot].label.padEnd(6)} ${partes.join(' · ')}`);
  });

  // ---- Conferência: Compilado Geral ----
  console.log('\nForecast — aba "Compilado Geral":');
  if (cg.layout === 'rotulos') {
    console.log(`  Rótulos lidos na coluna F (linhas 1 a ${cg.rotulosLidos.length}): ${cg.rotulos.join(', ')}`);
    ['sonda', 'data', 'risco', 'contingencia', 'operacao', 'poco'].forEach(campo => {
      if (!cg.rotulos.includes(campo)) console.log(`  ⚠ Rótulo "${campo}" não encontrado na coluna F — esse campo vai ficar vazio.`);
    });
  } else {
    console.log('  ⚠ Rótulo "Sonda" não encontrado na coluna F — lendo no layout ANTIGO (linhas fixas).');
  }
  const porStatus = {};
  ops.jobs.forEach(j => { const k = j.status || '(sem status)'; porStatus[k] = (porStatus[k] || 0) + 1; });
  console.log(`  Operações: ${ops.jobs.length}` + (cg.layout === 'rotulos' ? ` (${Object.entries(porStatus).map(([k, v]) => `${k}: ${v}`).join(', ')})` : ''));
  const semData = ops.jobs.filter(j => !j.data).length;
  if (semData) console.log(`  ⚠ ${semData} operação(ões) sem Data da Operação — ficam fora dos cálculos.`);
  if (cg.materiais.length) {
    const linhas = cg.materiais.map(m => m.rowIdx + 1);
    console.log(`  Itens (Casing): ${cg.materiais.length} (linhas ${Math.min(...linhas)} a ${Math.max(...linhas)}, SAP na coluna A)`);
  } else {
    console.log('  ⚠ Nenhum item encontrado (número SAP na coluna A).');
  }
  const datas = ops.jobs.filter(j => j.data).map(j => j.data.slice(0, 7)).sort();
  if (datas.length) console.log(`  Datas das operações: de ${datas[0]} a ${datas[datas.length - 1]} — no painel só contam as dos 12 meses a partir do mês do snapshot.`);

  // ---- Conferência: ZMS5 — sonda de cada linha (SO Description, senão o poço da coluna "Name") ----
  const hS = raw.zms5.headers.map(normalizarTextoColuna);
  const cS = {};
  ['soDesc', 'poco', 'plant'].forEach(c => { cS[c] = acharPorApelido(hS, COLUNAS_RELATORIO.zms5[c]); });
  if (cS.soDesc >= 0) {
    const sondaZms5 = resolvedorSondaZms5(raw.zms5, cS, ops);
    const semSonda = {}; let peloPoco = 0;
    raw.zms5.rows.forEach(r => {
      const rig = sondaZms5(r);
      if (rig && !sondaNaDescricao(r[cS.soDesc])) peloPoco++;
      if (!rig) {
        const k = `Planta ${cS.plant >= 0 ? r[cS.plant] : '?'} · SO "${r[cS.soDesc] ?? ''}"` + (cS.poco >= 0 && r[cS.poco] ? ` · Name "${r[cS.poco]}"` : '');
        semSonda[k] = (semSonda[k] || 0) + 1;
      }
    });
    if (peloPoco) console.log(`\nZMS5: ${peloPoco} linha(s) sem sonda na SO Description tiveram a sonda achada pelo poço (coluna "Name").`);
    const lista = Object.entries(semSonda).sort();
    if (lista.length) {
      console.log(`\n⚠ ZMS5: ${lista.reduce((s, [, n]) => s + n, 0)} linha(s) sem sonda (nem na SO Description, nem pelo poço) — NÃO entram no inventário por sonda:`);
      lista.forEach(([desc, n]) => console.log(`    ${desc} (${n} linha(s))`));
      console.log('  (Linhas de plantas fora do filtro de Plantas do painel são ignoradas de qualquer forma.)');
      console.log('  Se forem de alguma sonda, corrija a SO Description no Excel (incluindo o nome ou código, ex: NS-39 ou Mykonos) e rode de novo.');
    }
  }

  const saida = {
    mesRef,
    generated_at: new Date().toISOString(),
    divergencia,
    raw,
  };

  const pastaSaida = path.resolve(__dirname, 'saida');
  fs.mkdirSync(pastaSaida, { recursive: true });
  const arquivoSaida = path.join(pastaSaida, `${mesRef}.json`);
  fs.writeFileSync(arquivoSaida, JSON.stringify(saida));

  console.log(`\nResumo:`);
  console.log(`  ZMBL:            ${raw.zmbl.rows.length} linhas`);
  console.log(`  ZMQMV:           ${raw.zmqmv.rows.length} linhas`);
  console.log(`  ZMS5:            ${raw.zms5.rows.length} linhas`);
  console.log(`  Operações (Forecast): ${raw.operacoes.jobs.length} operações, ${Object.keys(raw.operacoes.matrix).length} produtos`);
  console.log(`  DAR por sonda:   ${raw.darPorSonda.rigs.length} sondas, ${Object.keys(raw.darPorSonda.data).length} produtos`);
  console.log(`  Divergência SAP-DAR: ${divergencia.length} linhas`);
  console.log(`\n✓ Snapshot gerado: ${arquivoSaida}`);
  console.log(`  Vá em "Carregar Dados" no painel → "Importar snapshot pré-processado (.json)" → selecione esse arquivo.\n`);
}

main();
