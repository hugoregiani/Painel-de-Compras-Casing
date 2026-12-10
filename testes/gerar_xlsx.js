const XLSX = require(require('path').resolve(__dirname, '../ferramenta-local/node_modules/xlsx'));
const dir = process.argv[2];
const salvar = (nome, abas) => { const wb = XLSX.utils.book_new(); Object.entries(abas).forEach(([n, aoa]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), n)); XLSX.writeFile(wb, dir + '/' + nome); };
salvar('zmbl.xlsx', { Sheet1: [['Plant','Storage Location','Material Number','Material Description','base unit of measure','Unrestricted','L31 USD','Currency'], ['163B','1111','101007444','D-AIR','GAL',1000,20.4,'USD']] });
salvar('zmpod.xlsx', { RawData: [['Plant','Sloc','Pur.Doc.','Material','POLineItemDesc','Unit','GROpenQty','Vendor#','VendorName','Deliv.Date'], ['163B','1111','4540000001','101007444','D-AIR','GAL',5000,'1','X','2026-12-01']] });
salvar('zmqmv.xlsx', { Sheet1: [['Plnt','Location','MvT','Material','MaterialDescription','Quantity','BUn','ProfitCtr','PstngDate'], ['163B','1005','905','101007444','D-AIR',-10,'GAL','P1','2026-10-01']] });
salvar('zms5.xlsx', { Sheet1: [['Plant','Material','Material Description','Open Qty','EUn','SO Description','Profit Ctr','Issue Date','Aged ZMSO Age'], ['163B','101007444','D-AIR',20,'GAL','NS-38 consig','P1','2026-09-01',80]] });
const rot = ['Responsável','Status','Sonda','Poço','Campo','Operação/Descrição','Fase do poço','Tipo operação','Risco','Contingência','Data da Operação','SO','WBS'];
const vals = ['Eng','Previsto','NS-38','P1','C','Op1','F','T',0,'Não',new Date(Date.UTC(2026,11,15)),'SO1','W1'];
const cg = []; for (let i = 0; i < 13; i++) { const r = []; r[5] = rot[i]; r[6] = vals[i]; cg.push(r); }
cg.push([]); cg.push([]); const q = ['101007444','D-AIR']; q[6] = 400; cg.push(q);
salvar('forecast.xlsx', { 'Compilado Geral': cg });
console.log('ok');
