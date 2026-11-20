# 0004 — Preço de produto por UF da filial que vende, com vigência e condições de pagamento por empresa

- **Status:** proposto
- **Data:** 14/10/2026
- **Decisores:** Eros Antunes (CRM Marketing Campanhas), Letícia (PO)
- **Origem:** issue #8 — "[Improvements] Importação de planilha para produtos."
- **Plano:** `docs/pre-development/precos-produtos/Plano-de-Acao-Precos-por-UF.md`
- **Base:** `adrs/0001-fontes-de-dados-por-empresa.md`, `adrs/0002-campos-personalizados-e-paineis-da-fonte.md`

## Contexto e problema

O produto tem **um** `preco`, usado como preço cheio pelas ofertas (desconto), pelas cotações do
funil (preço congelado no item) e pelo passo de oferta das campanhas. A Ingá Pneus vende pela tabela
oficial por estado: a mesma planilha traz uma aba por UF (RS, SC, PR, SP, MG, GO, MT) e, em cada
uma, o preço à vista/28dd e o **valor da parcela** de 2x a 6x. A tabela é mensal e chega antes do
mês começar. A mesma planilha mistura colunas de custo (sell in, markup, rentabilidade, preço
mínimo) que não podem ficar no CRM.

O CRM é white label: nada da estrutura da Ingá (quais parcelas, quais atributos técnicos) pode
virar regra fixa, e uma empresa que vende pelo mesmo preço no país inteiro não pode ser obrigada a
preencher 27 UFs.

## Decisão

1. **Preço por UF é núcleo do CRM**, igual para todas as empresas. Cada produto tem preços por UF e
   uma linha **"Todas as UFs"** (`uf: "*"`), que vale quando a UF não tem preço próprio.
2. **O preço que vale é o da UF da filial que vende** — não o da UF do cliente. Cliente do PR que
   compra em SC paga o preço de SC. Ofertas seguem a mesma regra: oferta só das filiais do PR não
   vale para venda em SC.
3. **Todo preço tem início de vigência** (`vigenteDesde`, dia em horário de Brasília, nunca
   retroativo). Vale o de maior início ≤ hoje; os futuros ficam agendados. O preço é **calculado na
   leitura** por uma função pura (`resolvePrice`); nenhum job altera preço. Uma rotina interna
   diária (00:00) só **avisa** as telas abertas (evento de catálogo no canal privado da empresa).
4. **Condições de pagamento são definidas por empresa** (`payment_conditions`: rótulo, parcelas,
   se o valor informado é a parcela ou o total). A **condição base** tem chave fixa `a_vista`
   (rótulo editável, não arquivável) e é o preço cheio sobre o qual as ofertas aplicam desconto —
   chave fixa para que nenhuma leitura de preço precise consultar a configuração da empresa. Empresa
   nova tem só a condição base.
5. **Atributos técnicos de produto são campos personalizados** (ADR 0002 estendido à entidade
   `produtos`), não campos fixos do modelo.
6. **Onde a venda ainda não existe** (card da oferta, campanha), o CRM mostra a **faixa** de preço
   entre as UFs envolvidas, com o detalhe por UF. Na cotação, o preço é exato: a cotação ganha a
   **filial da venda** (padrão = filial do cliente; troca só para filiais do escopo `filial` do
   usuário).
7. **Custo nunca entra:** a importação lê só SKU/CAI, descrição e as colunas das condições da
   empresa; o resto da planilha é ignorado.

## Alternativas consideradas

- **Preço pela UF do cliente**: descartada pela PO — o preço varia por imposto, frete e tabela
  regional de quem vende; cliente comprando fora do seu estado pagaria o preço errado.
- **UF fixa na campanha** (uma campanha = uma UF): descartada — obriga a dividir uma campanha em
  várias só para o preço bater e erra o preço de quem é atendido em outra UF.
- **Condições de pagamento fixas no núcleo** (à vista + 2x…6x): descartada — é a estrutura da Ingá,
  não do CRM.
- **Preço só vigente, sem agendamento** (importar substitui na hora): descartada — a tabela do mês
  chega antes; sem agendamento alguém precisaria importar à meia-noite do dia 1.
- **Coleção separada de tabelas de preço** (`price_tables` + linhas): descartada por ora — a
  importação atualiza produto a produto (quem não está na planilha mantém o preço) e o histórico por
  produto cabe no documento (~84 linhas/ano por produto na Ingá); o preço por produto fica numa
  leitura só, sem junção.
- **Job que grava o preço vigente na virada**: descartada — duas fontes de verdade e preço errado se
  o job falhar; calcular na leitura é sempre correto.

## Consequências

**Positivas**
- Uma regra só (`resolvePrice`) para cotação, oferta, campanha e, no futuro, variável de preço no
  template (resolvida por destinatário).
- Empresas sem UF nem parcelamento não percebem diferença ("Todas as UFs" + "À vista").
- Tabela do mês seguinte importada com antecedência e cancelável antes de valer.

**Negativas**
- Todos os consumidores do `preco` mudam (ofertas, cotação, campanha, motores de oferta e produto) —
  a fase 1 troca todos sem mudança visível, com regressão coberta por testes.
- Oferta com desconto em reais ou preço fixo pode ficar acima de um preço novo menor; a prévia da
  importação avisa, sem bloquear (o preço final nunca fica negativo).
- A virada à meia-noite depende da rotina interna para atualizar telas abertas; sem ela o preço
  continua certo, só não aparece sozinho.

**Neutras**
- Permissões novas: `products.prices.import` (sensível) e `settings.products.view/manage`.
- A API de entrada de produtos ganha `precos[]` (com `vigenteDesde`) e `campos`; `preco` legado
  continua aceito e grava a linha "Todas as UFs" da condição base (OpenAPI atualizada).
- A cotação ganha `filialVendaId` e a UF do preço congelado em cada item.
