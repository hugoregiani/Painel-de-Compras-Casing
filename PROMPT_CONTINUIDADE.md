# Prompt de continuidade — Painel de Compras de Casing Equipment

> Cole o texto abaixo (a partir de "Contexto") numa conversa nova para continuar o desenvolvimento.
> Anexe junto os arquivos: `painel_compras_casing.html`, `CLAUDE.md`, `PROMPT_CONTINUIDADE.md` e, se for
> mexer na ferramenta local, `ferramenta-local/processar_snapshot.js` e `ferramenta-local/processar_mes.bat`.
> Se a conversa nova tiver acesso ao GitHub, basta indicar o repositório e o branch abaixo.

**Última atualização:** 10/12/2026 — **V3**: Previsão de Embarque com a coluna "Data da liberação" separada da "Sobra liberada", e as duas no Excel de "Exportar embarques por mês". Antes, no mesmo dia — **V2**: Air Consol só quando o **almoxarifado zera** antes do Ocean chegar (não mais pelo estoque mínimo), "Depósito" virou "Almoxarifado", exportar o Cadastro em Excel, aba Indicadores em primeiro, importar/exportar vários snapshots pela barra superior e os itens do Cadastro copiados para as Variantes. Antes, no mesmo dia — **V1** (primeira versão do painel de Casing): painel criado a partir do Painel de Compras de Químicos **V107**. Lê o Casing do .json do EARL Forecast (`casingNeeds` das operações e inventário das sondas), Banco de Dados de Casing (101 itens do EARL), a LBP virou **Shop** (montagem de 1 a 3 componentes em um conjunto) e os dados ficam separados dos químicos (chaves `casing_`).

---

## Contexto

Estou continuando o desenvolvimento do **Painel de Compras de Casing Equipment** (cimentação offshore, Halliburton, Macaé-RJ): um dashboard em **um único arquivo HTML** (`painel_compras_casing.html`, ~13.600 linhas de HTML/CSS/JS puro, sem framework e sem build), que roda 100% no navegador. É uma cópia do Painel de Compras de Químicos (V107), adaptada para Casing. Ele cruza os mesmos relatórios SAP (ZMBL inventário, ZMQMV consumo — só MvT 905 —, ZMS5 estoque por sonda; ZMPOD e ZREC não são usados, os pedidos em trânsito são lançados à mão em Pedidos › Pedidos Enviados) com o mesmo arquivo de operações da engenharia (**.json do EARL Forecast offline**, ou a planilha .xlsm "Compilado Geral" + "DAR"). O painel diz quanto comprar de cada item de Casing, com que urgência e por quê. Os cálculos e as estratégias são os mesmos dos químicos.

- **Repositório:** `hugoregiani/painel-de-compras-casing` — branch de trabalho `ccr-878e8252-w96lkc`. O painel de químicos fica em `hugoregiani/painel-compras-quimicos` (branch `claude/retomada-painel-compras-u66pk7`); correções de regra feitas lá podem precisar ser trazidas para cá.
- **Documentação técnica completa:** `CLAUDE.md`. A **§0** resume o que muda em relação aos químicos (leia primeiro). A **§8** lista as regras de negócio confirmadas comigo (não mude sem eu pedir). A **§9.1** descreve o Shop. A **§10** cobre as convenções de código.
- **Dados:** snapshots ficam em IndexedDB (`casing_idb_v1`, `casing_snapshots_v1`). Cadastro, Variantes, Conversões, Pedidos, Shop e Parâmetros ficam em `localStorage` (prefixo **`casing_`**), separados do painel de químicos (`compras_`).
- **Ferramenta local** (`ferramenta-local/`): script Node (`processar_snapshot.js` + `processar_mes.bat`). Lê os arquivos do mês em `entrada/AAAA-MM-DD/`, faz só a extração bruta e gera `saida/AAAA-MM-DD.json` para importar em Carregar Dados. Ainda não lê o .json do EARL (o .json vai direto no slot Forecast do painel).

## O que a V3 fez (10/12/2026, 3ª entrega)

**Pedido do usuário:** "Eu preciso de uma coluna ao lado da coluna 'sobra liberada' em previsão de embarque para que o app separe a data que a sobra estará liberada do valor. Também preciso que essa informação apareça no excel resultante da exportação dos dados em 'Exportar embarques por mês'."

1. **Previsão de Embarque › Resumo por Mês:** "Sobra liberada" mostra só o valor. A data foi para uma coluna nova logo ao lado, **"Data da liberação"**, que pode ser filtrada e ordenada pela data. CLAUDE.md §0.2.
2. **Exportar embarques por mês:** as tabelas de cada sonda ganharam "Sobra liberada" e "Data da liberação". A data vai como data do Excel (dd/mm/aaaa). A opção "Só produtos com embarque necessário" passou a incluir também os produtos que só têm sobra liberada.

**Testes da V3:** `teste_casing_v3.js` (13, novo) + todas as suítes anteriores = **433 verificações, todas passando**.

## O que a V2 fez (10/12/2026, 2ª entrega)

**Pedido do usuário:** "Nas estratégias e no painel de compras, indique compra no modal aéreo considerando estoque zero no depósito ao invés do estoque mínimo. Troque o nome Depósito por Almoxarifado. Inclua uma opção para exportar a planilha dos produtos cadastrados. Mude a posição da aba de indicadores para primeiro. Crie botões na barra superior para importar/exportar os snapshots. Permita que seja exportado/importado vários de uma vez. Copie os casings que estão no cadastro também nas variantes de Produto."

1. **Air Consol pelo estoque zero no almoxarifado (CLAUDE.md §0.1 e §8.34).** O Air é indicado só quando o almoxarifado, sem nenhum pedido novo, zera antes de um pedido Ocean feito hoje chegar.
   - **Plano de Compra:** a sugestão em Pedidos a Realizar vai por Air nesse caso, com a quantidade inteira do Plano. Aparece o selo "✈ Air Consol" com a data em que o almoxarifado zera. Antes, ia por Air todo produto "urgente".
   - **Estratégia:** o card do Air pede só a ponte até o Ocean chegar, sem o estoque mínimo, e aparece o aviso "Air Consol indicado". O estoque mínimo continua valendo para os pedidos Ocean.
2. **"Depósito" → "Almoxarifado"** em toda a tela; em espanhol, "almacén".
3. **Cadastro › "⬇ Exportar Excel":** baixa a planilha dos produtos cadastrados com todos os parâmetros. A mesma planilha volta por "⬆ Inserir dados (Excel)".
4. **Indicadores é a 1ª aba.** O painel continua abrindo no Plano de Compra.
5. **Barra superior — "⬇ Exportar snapshots" / "⬆ Importar snapshots":**
   - **Exportar:** escolhe um ou vários snapshots e sai um .json só, com as edições de risco/contingência.
   - **Importar:** aceita vários arquivos de uma vez, inclusive o .json da ferramenta local.
   - Os snapshots importados são recalculados com o Cadastro do navegador. Uma data já salva é substituída, com aviso antes.
6. **Variantes:** cada item do Cadastro ganhou a sua linha nas Variantes, classificada nele mesmo. Isso rodou uma vez e não altera as linhas que já existiam. Itens incluídos do EARL também entram, e a grade ganhou "⇣ Copiar do Cadastro".

**Testes da V2:** `teste_casing_v2.js` (29, novo) + todas as suítes anteriores = **420 verificações, todas passando**. A simulação com o arquivo real continua sem rodar (falta o .json real do EARL com Casing).

## O que a V1 fez (10/12/2026)

**Pedido do usuário:** "recrie o painel de compras de produto químico para Casing Equipment… vamos retirar as informações dos mesmos lugares… o arquivo que eu populo para a química… tem o consumo de Casing Equipment… e também o DAR… O banco de dados vai mudar, agora é o banco de dados de Casing (pode manter o nome Banco de Dados)… pode considerar o banco de dados de Casing do arquivo JSON… a grade de variantes funciona da mesma maneira… Na seção da LBP, vamos substituir LBP por Shop… não é uma concentração de materiais, ela vai ser adição de materiais: eu reúno 1, 2 ou 3 materiais e formo um material só… fornecedor interno, fabricação interna, backup, estoque mínimo, lead time, pode manter tudo… os cálculos vão permanecer iguais, as estratégias também."

1. **Leitura do .json do EARL:** o consumo de cada operação vem de `plannedJobs[].casingNeeds` (`{sap, name, unit, qty, cont?}`, mesmo formato das `chems`, que agora são ignoradas). Firme/contingência, risco, canceladas/concluídas, contrato e a conta do handover iguais aos químicos. O inventário das sondas (DAR) vem da contagem mais recente de cada sonda em `db.invSondas`, lendo qualquer lista da contagem com SAP + quantidade.
2. **Banco de Dados de Casing:** Cadastro inicial = 101 itens de `db.casingEquip` do EARL (v115), todos em EA, lead time 0, estoque mínimo 0, Fornecedor Interno/Fabricação Interna/Back Up = Não. Variantes, Conversões e Shop começam vazios. "⬆ Importar JSON" do Cadastro aceita o .json do EARL e inclui só os itens que faltam. Ao carregar o .json em Carregar Dados, um aviso lista os itens de Casing fora do Cadastro, com o botão "+ Incluir no Cadastro".
3. **Shop (antes LBP):** cada conjunto (produto com Fabricação Interna = Sim) é formado pela soma de 1 a 3 componentes, com a quantidade de cada um por conjunto. Telas: Sugestão de Montagem (necessidade do Plano), Conjuntos montados no Shop (com a Situação: conjunto/componentes no Cadastro, Fabricação Interna = Sim, atalho "marcar Sim") e Montagens Solicitadas (referência única, e-mail "Montar no Shop", ajuste com revisão e histórico). O cálculo é o motor de Fabricação Interna dos químicos: necessidade do conjunto (já descontado o estoque dele) → demanda dos componentes × qtd por conjunto, no mesmo mês. Na Estratégia, o conjunto tem "Montagem (Shop)" com lead time 0 e os componentes baixam nas datas das montagens.
4. **Textos:** química → item/peça, química base → componente, LBP → Shop, fabricação (na Estratégia) → montagem; dicionário pt/en/es atualizado.
5. **Versão própria V1**, título "Painel de Compras — Casing Equipment · V1", histórico de versões só do Casing.

**Testes:** as 362 verificações das suítes dos químicos, adaptadas ao Casing (chaves `casing_`, `casingNeeds`, aba Shop, versão V1), + `teste_casing_v1.js` (29, novo) = **391 verificações, todas passando**. A simulação com o arquivo real (`testes/simulacao_arquivo_real.js`) **não foi rodada** — precisa do .json real do EARL com Casing.

## Pendências e pontos em aberto (perguntar ao usuário)

- **Air Consol (V2) — confirmar com o usuário:**
  - Quando o almoxarifado zera antes do Ocean chegar, a sugestão do Plano vai **inteira** por Air, numa linha só. Outra opção seria dividir em duas linhas: só a ponte por Air (a Estratégia mostra quanto) e o resto por Ocean.
  - A conta é do almoxarifado: o estoque das sondas só entra quando o ocioso é liberado, depois do Período de Ociosidade.
- **Abertura do painel (V2):** Indicadores ficou em 1º na barra, mas o painel abre no Plano de Compra. Perguntar se deve abrir nos Indicadores.

- **Validar com o .json real do EARL:** conferir os nomes dos campos do Casing nas operações (`casingNeeds`) e, principalmente, se a contagem de inventário das sondas (`invSondas`) traz os itens de Casing e em qual lista/campos. O leitor é genérico (qualquer lista com SAP + quantidade), mas não foi testado com o arquivo real. Rodar `node testes/simulacao_arquivo_real.js <arquivo.json>`.
- **Lead time e estoque mínimo** dos 101 itens estão em 0 — o usuário precisa preencher (Banco de Dados › Cadastro, ou importar a planilha). Sem lead time, nenhum item fica "urgente".
- **COGS** vem do ZMBL (L31 USD), como nos químicos — conferir se o ZMBL de Casing traz a coluna.
- **Conjuntos do Shop:** o conjunto precisa estar no Cadastro com Fabricação Interna = Sim, e os componentes também no Cadastro; perguntar quais conjuntos o Shop monta (o painel começa sem nenhum).
- **"Shop"**: o usuário soletrou "P-O-U-R" no áudio; foi interpretado como "Shop" (confirmar o nome).
- **Pendências herdadas dos químicos** (CLAUDE.md, valem também aqui): sem exportação (backup) de todos os dados do navegador; pedido aceito na Estratégia não é descontado da sugestão automática do Plano; o Plano desconta o ocioso no dia 0 (a Estratégia libera depois do Período de Ociosidade).

## Como trabalhar

- Valide a sintaxe do HTML depois de cada edição: `node -e "const h=require('fs').readFileSync('painel_compras_casing.html','utf8'); new Function(h.match(/<script>([\s\S]*)<\/script>/)[1])"`.
- Rode os testes do repositório (`node testes/teste_regressao.js` etc., ver `testes/README.md`) e crie um novo em `testes/` para cada funcionalidade, conferindo números. Para cálculo, injete os dados brutos e chame `recalcularSnapshot(key)`.
- Correção de fórmula que ainda não foi unificada precisa ir em `processarSnapshot` **e** `recalcularSnapshot` (CLAUDE.md §10).
- Texto novo na tela: acrescente a tradução em `I18N_DIC` (CLAUDE.md §1).
- Atualize o `CLAUDE.md` ao mudar comportamento ou regra.
- **Toda entrega com mudança no app sobe a versão** (`APP_VERSAO`, hoje V3 → V4…, entrada no topo de `APP_HISTORICO`, `<title>`, este arquivo e o commit).
- **Sempre que me entregar um arquivo alterado, entregue junto este `PROMPT_CONTINUIDADE.md` atualizado** (CLAUDE.md §12.2).
- **Arquivos entregues com a versão no nome** (a última foi a V3): `painel_compras_casing_VXXX.html`, `PROMPT_CONTINUIDADE_VXXX.md`, `CLAUDE_VXXX.md` e `painel_compras_casing_VXXX.zip`. No repositório os nomes ficam sem versão (CLAUDE.md §12.4).
- **Antes de me entregar qualquer alteração, rode simulações que testem a funcionalidade** (dados reais quando houver + os testes antigos + Chromium) e me diga o resultado (CLAUDE.md §12.3).
- Responda em português.

## Próximo passo

(Descreva aqui o que quer fazer na nova conversa.)
