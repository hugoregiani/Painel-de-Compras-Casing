# Ferramenta local — gerar snapshot sem carregar arquivo por arquivo no app (Painel de Compras de Casing Equipment)

Script que roda no seu computador (não precisa de internet nem de servidor)
e faz a parte chata de todo mês: pegar os relatórios (ZMBL, ZMQMV, ZMS5 e
o Forecast) e transformar num único arquivo
`.json` pronto pra importar no painel — em vez de carregar cada um
manualmente na aba "Carregar Dados".

## Como os arquivos são lidos

Tudo é lido pelo **título** da coluna, não pela posição — se a ordem das
colunas mudar, ou entrar coluna nova no meio, continua funcionando. O
cabeçalho pode estar em qualquer uma das 10 primeiras linhas e em qualquer aba.
Títulos escritos juntos ou separados valem igual ("GROpenQty" = "GR Open Qty").
Os títulos antigos continuam aceitos.

- **ZMBL** (inventário atual): Plant, Storage Location, Material Number,
  Material Description, base unit of measure, Unrestricted, **L31 USD**
  (COGS) e Currency. O COGS dos materiais é atualizado no painel sempre que
  um ZMBL é importado — vale o do snapshot de **data mais recente**.
- **ZMPOD e ZREC: não são mais usados** (desde 26/11/2026). Os pedidos em
  trânsito são controlados no painel, em Pedidos › Pedidos Enviados. Se um
  deles estiver na pasta, a ferramenta avisa e ignora.
- **ZMQMV** (consumo): Plant, Location, MvT (só 905), Material,
  MaterialDescription, Quantity, BUn, ProfitCtr, PstngDate.
- **ZMS5** (inventário por sonda): Plant, Material, Material Description,
  Open Qty, EUn, SO Description (o nome da sonda é achado **no meio do
  texto** — código como NS-38 ou nome como Mykonos), Profit Ctr, Issue Date
  (data do embarque — conta o tempo a bordo) e Aged ZMSO Age (dias a bordo).
  Se a SO Description vier vazia, a sonda sai do **poço** da coluna "Name"
  (outras linhas do ZMS5 com o mesmo poço, senão as operações do Forecast).
- A planta pode vir como "Plant" ou "Plnt".
- **Forecast — aba "Compilado Geral"**: rótulos na **coluna F** (Sonda,
  Poço, Operação/Descrição, Risco, Contingência, Data da Operação...), da
  linha 1 até a primeira célula vazia; cada operação é uma coluna a partir
  da **G**; itens de Casing = linhas com número **SAP na coluna A**.
- **Forecast — aba "DAR"**: igual antes.

Ao rodar, a primeira linha mostra a **versão** da ferramenta (ex: "versão 2026-12-10 Casing") — se ela não aparecer, o
`processar_snapshot.js` da pasta ainda é o antigo. Se algum arquivo não for reconhecido, o terminal mostra com
qual relatório ele mais se parece, qual coluna obrigatória faltou e os títulos encontrados.

Em seguida, o terminal mostra uma conferência: qual coluna foi achada pra
cada campo (campos que o relatório não tem aparecem como "(não tem)"), os
rótulos lidos no Compilado Geral, quantas operações e itens, quantas
linhas do ZMS5 tiveram a sonda achada pelo poço, e **as linhas do ZMS5 sem
sonda** (nem na SO Description, nem pelo poço), por planta — essas não entram
no inventário por sonda; corrija no Excel e rode de novo.

## Instalação (só na primeira vez)

1. Instale o [Node.js](https://nodejs.org) (versão 18 ou mais recente) se ainda não tiver.
2. A biblioteca que lê o Excel (`xlsx`) já vem pronta dentro da pasta
   `node_modules/` deste repositório — **não precisa rodar `npm install`**.
   Isso evita o erro `SELF_SIGNED_CERT_IN_CHAIN` comum em rede corporativa
   (proxy da empresa intercepta o HTTPS e o `npm` não confia no certificado).

   Se por algum motivo precisar reinstalar (ex: rodar em outro sistema
   operacional) e cair nesse erro de certificado, o jeito rápido — só pra
   esse `npm install`, pontual — é:
   ```
   npm config set strict-ssl false
   npm install
   npm config set strict-ssl true
   ```
   (desliga a checagem de certificado só durante a instalação, religa depois).

## Uso, todo mês

1. Crie uma pasta dentro de `entrada/` com a data de referência do snapshot,
   no formato `AAAA-MM-DD` — a mesma data que você digitaria no campo "Data
   do snapshot" da aba Carregar Dados. Exemplo: `entrada/2026-08-15/`. Isso
   permite processar mais de um snapshot no mesmo mês (ex: `2026-08-01` e
   `2026-08-15`), pra comparar a evolução — ver "Comparar Snapshots" no
   painel. O formato antigo `AAAA-MM` (só o mês, ex: `entrada/2026-08/`)
   ainda é aceito, por compatibilidade.
2. Jogue os arquivos do mês dentro dessa pasta — **não importa o nome dos
   arquivos**, o script identifica sozinho qual é qual pelas colunas/abas
   (igual o app já faz no upload).
3. Rode o processamento — duas formas, escolha a que preferir:

   **A) Duplo-clique** (mais fácil, não precisa abrir terminal):
   Dê duplo-clique em `processar_mes.bat`. Ele pergunta a data de referência
   (aperte Enter pra usar a data de hoje) e processa sozinho. Também aceita
   arrastar a pasta do snapshot (ex: `entrada\2026-08-15`) direto em cima do
   ícone do `.bat`, sem precisar digitar nada.

   **B) Terminal** (se preferir digitar o comando):
   Dentro de `ferramenta-local/`, rode:
   ```
   node processar_snapshot.js entrada\2026-08-15
   ```
   Cole o comando **de uma vez só, numa linha** — colar `cd` e `node` juntos
   costuma grudar os dois no cmd do Windows e dar erro de "pasta não
   encontrada".
4. Se der tudo certo, aparece um resumo e o arquivo fica em `saida/2026-08-15.json`.
5. Abra o painel no navegador → aba **Carregar Dados** → card **"Importar
   snapshot pré-processado (.json)"** → selecione esse arquivo.

O painel calcula tudo (conversões de unidade, urgência, cascata de backup
etc.) no navegador, usando o Cadastro/Variantes/Parâmetros que já estão lá —
o script local só faz a extração das planilhas, nada de regra de negócio
acontece fora do navegador.

## Se der erro

- **"Faltam N relatório(s) na pasta"**: confirme que ZMBL, ZMQMV, ZMS5 e o
  Forecast estão dentro da pasta (ZMPOD e ZREC não são mais necessários).
- **"⚠ NÃO ENCONTRADA"** na conferência de colunas: o cabeçalho daquele
  campo mudou de nome no relatório — avise quem mantém o código.
- **"não corresponde a nenhum dos relatórios esperados"**: o arquivo não
  bate com as colunas/abas esperadas — pode ser um relatório exportado de
  forma diferente, ou o arquivo errado.
- **"bate com mais de um relatório"**: caso raro, avise quem mantém o
  código pra ajustar a identificação.
- **"o nome da pasta precisa estar no formato AAAA-MM-DD"**: renomeie a pasta
  (ex: `2026-08-15`, não `agosto-2026` ou `Agosto 26`).

## O que este script NÃO faz

Não aplica nenhuma conversão de unidade, não resolve variante de produto
por SAP canônico, não calcula quanto comprar. Ele só extrai as planilhas
pro formato bruto que o painel espera — os cálculos de verdade continuam
sendo feitos pelo navegador (`recalcularSnapshot()`), pra não duplicar as
regras de negócio em dois lugares com risco de ficarem dessincronizadas.
