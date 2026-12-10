# Testes do painel de Casing (Playwright/Chromium, dados sintéticos)

Cada script abre `painel_compras_casing.html` num Chromium sem tela, injeta o cenário sintético de `base.js`
(Cadastro de 5 produtos, ZMBL/ZMQMV/ZMS5 com cabeçalho novo, 8 operações na NS-38, snapshot 2026-11-20) e confere
os números. Os testes vieram do painel de Químicos (V97–V107) e foram adaptados ao Casing (chaves `casing_`, `casingNeeds`
no lugar de `chems`, aba Shop no lugar de LBP, versão V1 em diante); continuam valendo para as regras herdadas. Saída: uma linha `OK`/`FALHA` por verificação e o placar no fim. Capturas de tela vão para `testes/saida/`.

Requisitos: Node 18+, Playwright com Chromium e a biblioteca xlsx da ferramenta local
(`cd ferramenta-local && npm install`).

```
node testes/teste_casing_v1.js        # Casing V1: Cadastro de 101 itens EA, chaves casing_, casingNeeds/invSondas do .json, Incluir no Cadastro, Importar JSON do EARL, Shop (conjunto, Situação, Sugestão de Montagem, Solicitar Montagem, e-mail, ajuste), Estratégia com montagens
node testes/teste_casing_v2.js        # Casing V2: Air Consol pelo estoque zero no almoxarifado (Plano, Pedidos a Realizar, Estratégia), Almoxarifado/almacén, exportar/importar o Cadastro em Excel, Indicadores em 1º, exportar/importar vários snapshots (barra superior, inclusive o .json da ferramenta local), Cadastro → Variantes
node testes/teste_casing_v3.js        # Casing V3: Previsão de Embarque com a coluna "Data da liberação" separada da "Sobra liberada" (filtro/ordenação) e as duas no Excel de "Exportar embarques por mês" (data do Excel)
node testes/teste_regressao.js        # todas as abas, Plano, Fechar Pedido, Projeção, Demanda, Embarque, Comparação, Hub, .json
node testes/teste_pedidos_manuais.js  # Pedidos Enviados manuais, recebimento, lead time real, Estratégia
node testes/teste_mes_enviado.js      # pedido enviado no mês = pedido do mês; SAP de variante
node testes/teste_upload.js           # upload dos .xlsx de testes/ent/2026-11-26 pela tela
node testes/teste_indicadores.js      # Raio-X (filtros, 5 cards, cards das sondas) e aba Indicadores (inventário US$, DIO)
node testes/teste_ordem_graficos.js   # Indicadores: arrastar os gráficos abaixo do DIO e a ordem ficar salva
node testes/teste_conversoes.js       # conversões por produto: migração, box "⇄ Inserir conversão", alerta no Cadastro
node testes/teste_forecast_json.js    # .json do EARL Forecast pela tela + conta do Handover no Fechar embarque
node testes/teste_forecast_multi.js   # vários .json (um por contrato): de uma vez, um por vez (acumula), inválido, ✕ por contrato, versão nova
node testes/teste_idiomas.js          # idiomas pt/en/es: bandeiras, tradução, notas em bloco, volta ao pt, Excel, clicar fora
node testes/teste_v97.js              # V97: versão, contrato, linha amarela de contingência, editor da operação, chave por id, XXX pelo nome, cascata, Demanda
node testes/teste_v98.js              # V98: arrastar arquivos nas zonas, barrinhas do Plano em ordem, risco 100% no Fechar embarque, Estratégia com estoque das sondas, Demanda de Compra do mês = Pedidos a Realizar
node testes/teste_v99.js              # V99: colunas de Pedidos Enviados (Invoice, IMP...), edição e ⤓, exportação
node testes/teste_v100.js             # V100: Estratégia com estoque total (depósito + sondas), consumo na data da operação, balanço
node testes/teste_v101.js             # V101: consumo só firme, contingência só no embarque, sobra a bordo liberada (Período de Embarque), Plano pelo pico
node testes/teste_v102.js             # V102: filtros mantidos (sair do quadro aplica, Cancelar descarta, recarregar mantém, Limpar apaga)
node testes/teste_v106.js             # V106: quantidade em Pedidos a Realizar atualiza o Valor Total; totais em US$ (Pedidos a Realizar e Enviados); exportação da aba DAR
node testes/teste_v107.js             # V107: pedido fechado depois da data do snapshot entra em "− Pedidos enviados" no Plano
node testes/teste_v105.js             # V105: estoque a bordo × ocioso pela cadeia de operações (contingência sai da ociosidade, conta recomeça na data da operação), Plano = Estratégia = Embarque
node testes/teste_v104.js             # V104: sem média — Plano com 12 meses reais, Estratégia/Indicadores com todas as operações (até dez/2027), horizonte até a última operação
node testes/teste_v103.js             # V103: Estratégia — total nunca abaixo do depósito, último pedido no fim do horizonte, montagens no Shop (lead time 0) e o componente nas datas das montagens
node testes/simulacao_arquivo_real.js <arquivo.json>  # simulação ampla com um .json REAL do EARL (fora do git): 3 idiomas, todas as abas, exportações, embarque
```

`teste_pedidos_manuais.js` e `teste_mes_enviado.js` fixam a data do navegador em 26/11/2026 (`teste_v98.js` a `teste_v106.js` em 22/11/2026; `teste_v107.js` roda com 22/11 e 10/12/2026) (`abrir({ hoje })`),
porque dependem de "o mês de hoje".
