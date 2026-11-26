# Agente Classificador

Agente de bastidores, sem conversa com clientes. Ele classifica a base de cada empresa em **classes
definidas pela própria empresa**, mostra quem está no **momento de comprar de novo** e **indica na
campanha** quem tem mais chance de comprar os produtos dela.

O CRM é agnóstico ao ramo. Sinais, pesos, classes, cortes, famílias e produtos afins são dados de
cada empresa.

**Nota, classe, recompra e indicação seguem regras fixas** (motor puro em
`src/features/classificador/engine/`). A IA só entra em três pontos, e nada do que ela sugere vale sem
revisão:
- explicar o "Por que";
- sugerir pesos e cortes;
- sugerir produtos afins.

## Onde fica

| Peça | Local |
|---|---|
| Motor puro | `engine/scoring.ts` (sinais, nota por posição, classe, recompra, frequência), `classify-base.ts`, `preview.ts`, `indication.ts`, `enable-rules.ts` |
| Configuração | `classificador_settings` (`ClassificadorSettings`), um documento por empresa. Nasce desligado, com o padrão gravado na primeira leitura para que as classes tenham id estável |
| Classificação no cliente | `clients.classificador` (`nota`, `sinais`, `classeId`, `classeNotaMin`, `recompra`, `proximaCompraEm`, `classificadoEm`, `mudanca`), gravada só quando muda |
| Histórico de classe | `classificador_class_changes`, com nome e cor da classe no momento da mudança |
| Produtos afins | `classificador_affinities`: par sem ordem, único por empresa |
| Explicação da IA | `classificador_explanations`: uma por cliente e por classificação, expira em 30 dias |
| Histórico de compras | `client_purchases`, ver "Histórico de compras guardado" |
| Congelamento | `campaign_recipients.classificador` (classe, nota, motivo e filial na aprovação) |
| Interruptor global | uso de IA `classificador` (`ai_feature_settings`), lido por `isClassificadorGlobalOn` (`services/global-switch.ts`) |

## Interruptor global (Integrações › Inteligência artificial › Agente Classificador)

O Classificador só funciona numa empresa com **os dois** interruptores ligados: o global e o da empresa.
O global nasce desligado e é alterado por quem tem `integrations.ai.edit` (ver `ai.md`).

Desligado:
- `loadClassificador` devolve `ativo` falso (efetivo), com `ativoEmpresa` e `ativoGlobal` separados; o
  mesmo vale para `activeClassificador` e `isClassificadorActive`. Assim param juntos:
  - a classificação (a rotina diária responde "Agente Classificador desligado em Integrações ›
    Inteligência artificial");
  - a classe na ficha, na lista e na carteira;
  - os filtros e os indicados da campanha;
  - Oportunidades, Resultado e a seção do menu.
- Os subagentes de IA ficam indisponíveis com o motivo.
- A configuração, a última classificação e o que foi congelado nas campanhas aprovadas continuam
  guardados e voltam ao religar.

Na empresa (`ClassificadorToggleCard`):
- o interruptor mostra o da empresa (`ativo`) e o DTO traz `global`;
- com o global desligado, ligar fica travado (API: 409 `CLASSIFICADOR_GLOBAL_OFF`) e a tela mostra "O
  Agente Classificador está desligado em Integrações › Inteligência artificial…", com o link "Ir para
  Inteligência artificial" para quem tem `integrations.ai.view`;
- desligar na empresa continua permitido.

Mudar o global publica o evento de configuração em cada empresa com o Classificador ligado (menu,
ficha, listas e campanhas se atualizam) e, ao religar, reclassifica cada uma.

## Configuração (Configurações › Agente Classificador)

O interruptor fica no topo (`ClassificadorToggleCard`). As abas seguem o padrão do Agente Atendente
(`IntegrationTabs` + `SectionShell`) e pedem confirmação ao trocar de aba com alteração não salva.
Os botões "Sugerir pesos e cortes" e "Sugerir produtos afins" e o selo "Sugerido pela IA" ficam na
linha do título da seção, à direita.

**Ligar exige:**
- o interruptor global ligado;
- ao menos uma compra nos últimos 12 meses;
- pesos que somem 100%;
- ao menos 2 classes.

Se faltar algo, a resposta é 422 `CLASSIFICADOR_MISSING_REQUIREMENTS` com "Para ligar o Classificador,
falta: {itens}." e cada item leva à aba certa.

Ligar ou salvar com ele ligado pede a reclassificação (`requestClassification`). A tela mostra "A
base está sendo reclassificada…" enquanto `execucao` estiver rodando ou pendente.

Pelo assistente e pelo MCP (ZC-28, `classificador.configure`): `classificador_config_ler`/`classificador_config_salvar` (seções
`sinais`, `classes`, `recompra`; `CLASS_IN_USE` → repetir com `removerFiltroCampanhas: true`, que vira o `confirmar` da
rota), `classificador_situacao_alterar` (destrutiva, sempre com confirmação) e `classificador_afinidade*` (listar, criar,
ativar/desativar e excluir). Sugestões de IA e prévia ficam só na tela.

### Abas

**Sinais e pesos**
- Os sinais vêm do histórico de compras guardado no CRM (`client_purchases`, itens das cotações
  aceitas na conversão). Não depende do histórico de compras por produto das Fontes de dados.
- Janela de 6, 12 ou 24 meses.
- Um peso de 0% a 100% para cada sinal: Recência, Frequência, Valor, Variedade e Resposta a
  campanhas. Os pesos somam 100: fora disso, "Os pesos somam {n}%. Ajuste para 100%." e nada é
  gravado.
- **Variedade conta** (`variedadeBase`, `OptionTabs` abaixo do peso): `familias`
  (padrão de todas as empresas: famílias distintas — atributo Família do Agente Atendente ou a
  categoria) ou `produtos` (SKUs distintos do catálogo). Gravado na seção Sinais, auditado, entra na
  prévia e reclassifica. PATCH sem o campo mantém o gravado. Item fora do catálogo nunca conta.
- "Sugerir pesos e cortes" envia à IA só a distribuição agregada (percentis; Valor relativo à
  mediana, nunca em reais), incluindo a de Variedade (`distribuicao.variedade`) e o que ela conta
  (`variedadeConta`). Sem compra na janela, 422 `NO_PURCHASES`.
- A proposta fica em `sugestaoIa`, chega preenchida com o selo "Sugerido pela IA — revise antes de
  salvar." e sai quando alguém salva Sinais ou Classes.

**Classes**
- De 2 a 6 classes, cada uma com nome (2 a 30 caracteres), cor da paleta (`RoleColorSelect`) e nota
  mínima. A lista fica ordenada pela nota mínima, com animação.
- Notas mínimas não se repetem ("Já existe uma classe com nota mínima {n}.") e a mais baixa é 0.
- "Sem classe" é fixa, com cadeado.
- Excluir uma classe usada em campanhas em rascunho devolve 409 `CLASS_IN_USE` ("{n} campanhas em
  rascunho filtram por {classe}. O filtro será removido delas.", botões Excluir classe/Voltar).
  Confirmado (`confirmar: true`), a classe sai do filtro dessas campanhas, cada uma auditada.

**Recompra**
- Período da frequência média: 12 ou 24 meses.
- Tolerância de 0% a 50%.
- **Mínimo de compras para ter ciclo** (2 a 12, padrão 2). Vale para a frequência calculada pelo
  CRM; mudar o mínimo recalcula a frequência dos clientes antes de classificar.

**Indicação**
- Lista de produtos afins.
- Cadastro à mão: nasce ativo.
- "Sugerir produtos afins": os pares chegam **inativos** com o selo, que sai ao ativar. Sugerir de
  novo nunca duplica. O par candidato são dois produtos comprados pelo mesmo cliente em todo o
  histórico guardado (`cooccurrence`, conta clientes distintos; texto ou JEV; justificativa do JEV:
  "Comprados juntos por {n} clientes.").
- Ativar, inativar e excluir são auditados (`ProdutoAfim`).
- Par com produto inativo não vale.

**Prévia antes de salvar** (`POST settings/classificador/preview`)
- Classifica em memória com o rascunho e mostra, por classe e por recompra, a situação atual × com a
  edição, mais quantos clientes sobem e descem. Os números são animados.
- Nada é gravado.

**Auditoria** (`AgenteClassificador`, com antes/depois): ligar e desligar, janela, pesos, classes e
recompra.

## Classificação

`classifyCompany` (`services/classification-service.ts`):
- Uma execução por empresa, com trava em `execucao`. Uma execução parada há mais de 30 minutos é
  considerada abandonada.
- Pedido feito durante uma execução (`pendente`) roda logo depois dela.
- Base: a janela das compras guardadas, a família do produto (atributo Família do Agente Atendente
  ou, sem ele, a categoria) e as respostas a campanhas.
- As respostas a campanhas vêm de `CampaignRecipient.respondeuEm`.

**Regras de cálculo:**
- Cada sinal vira uma nota de 0 a 100 pela posição do cliente entre os clientes com compra na
  janela: `100 × piores / (piores + melhores)`. O melhor fica com 100 e empates recebem a mesma
  nota.
- Recência: menos dias valem mais.
- Frequência: compras distintas (cotação).
- Variedade: famílias ou produtos distintos do catálogo (`variedadeBase`). Quantidade e unidade não
  contam, só a presença.
- Nota do cliente: média ponderada pelos pesos. Sem compra na janela, o cliente fica sem nota e
  "Sem classe".
- Classe: a de maior nota mínima atendida.
- Recompra: dias sem compra × frequência média do período ± tolerância. O resultado é Sem ciclo,
  Aguardando, Momento de recompra ou Atrasado.
- Próxima compra prevista: última compra + frequência média.

**Gravação e eventos:**
- Grava só o que mudou (`bulkWrite`).
- Cliente sem classificação anterior (`classificador` nulo — o padrão do modelo nos clientes criados pelo
  cadastro, planilha ou API — ou ausente) recebe o objeto `classificador` inteiro; os demais são
  gravados campo a campo (`classificationUpdate`), preservando a última mudança de classe.
- Mudança de classe gera `ClassificadorClassChange` e `clients.classificador.mudanca`, exceto na primeira
  classificação depois de ligar.
- Cliente cuja classe foi excluída fica com "Sem classe".
- Publica `classificador-classified` no canal `-all` e no de cada filial.

**Quando roda:**
- Rotina `classificador-classificar` em Integrações › Crons, diária às **07:00**, ligada. É o mesmo
  motor no Docker e na Vercel.
- Depois da resposta (`runAfterResponse`) ao ligar e ao salvar.

## Histórico de compras guardado (`client_purchases`)

- O `totalCompra12m` do cliente (informado pela API de entrada, `faturamento12m`) é a base do
  **faturamento de 12 meses** da Importância do cliente, com fallback na soma das
  compras guardadas; nunca vai ao Agente Atendente.
- Gravar ou apagar compras de conversão também agenda o recálculo da Importância (`scheduleImportanceRecalc`).

**Compras pela conversão**
- Converter o lead grava os itens da cotação aceita que o cliente levou — as alternativas marcadas
  como não aceitas (`aceito: false`) ficam de fora (`recordConversionPurchases`: data da conversão,
  `valor` = subtotal; itens antigos resolvem o produto pela oferta).
- Reabrir o convertido apaga essas compras.
- Em seguida, a última e a primeira compra e a frequência de 12 e 24 meses do cliente são
  recalculadas (`averageFrequencyDays`: intervalo médio entre dias com compra e o mínimo
  configurado). Isso também alimenta a situação de compra e os filtros de compra das campanhas.
- Roda depois da resposta e nunca derruba o movimento.
- A migração `classificador` carrega as cotações já aceitas, também depois da resposta.

Só os últimos 24 meses são mantidos (`pruneOldPurchases`).

## Onde a classe aparece (com o Classificador ligado)

**Ficha do cliente** (`ClientClassificadorFacts`: página, painel lateral e visão geral)
- Selo da classe com a nota, selo de recompra e "Próxima compra prevista: por volta de {data}".
- "Por que {classe}?" abre `WhyClassDialog` com as notas e os pesos (Valor só como nota) e a
  explicação da IA.
- "Era {classe} até {dd/MM}." e "Ver histórico" (`ClassHistoryDialog`).

**Lista de clientes e Minha carteira**
- Coluna/selo Classe e filtros Classe (com "Sem classe") e Recompra na URL (`classe`, `recompra`).
- O servidor ignora esses filtros com o Classificador desligado.

**Tempo real:** `useClassificadorRealtime` (no `CompanyShell`) invalida clientes, carteira, campanhas e
o próprio Classificador.

**Menu:** a seção "Agente Classificador" só aparece com ele ligado (`CLASSIFICADOR_NAV_SECTION`).

**Explicação (`GET clients/{id}/classificador/explanation`)**
- Vai para a IA: classe, notas e pesos, frequência média, datas de compra e famílias. Nunca valores
  em dinheiro.
- Texto com valor em dinheiro é descartado (`mentionsMoney`).
- IA indisponível → `texto: null`, sem erro na tela.

## Campanha

**Segmento** (`segmento.filtros.classificador`, só valem com ele ligado)
- `classes` (ids ou `sem_classe`), `recompra` e `indicados.motivos`.
- "Indicados" fica desabilitado sem oferta nem produtos ("Escolha a oferta ou os produtos para ver
  os indicados.").
- Sem par ativo, Afinidade não aparece.
- Quem sai por esses filtros conta como **fora dos filtros**.

**Motivos** (`engine/indication.ts`). Vale o primeiro, nesta ordem:
1. Recompra do produto: comprou o produto da campanha e está no momento de recompra ou atrasado.
2. Compra a família: comprou outro produto da mesma família e está no momento de recompra ou
   atrasado.
3. Afinidade: não compra a família, mas comprou um produto com par ativo.

Dentro do mesmo motivo, a ordem é pela nota. Usa todo o histórico guardado (`client_purchases`).
Compra fora do catálogo não indica.

**Painel de público** (`IndicatedPanel`, com a prévia recebendo `campanha`)
- "Indicados: {n}", com o total por motivo e por classe e a amostra com o selo e o motivo.
- Aviso "Nenhum produto desta campanha tem histórico de compras…".
- Trocar a oferta ou os produtos recalcula.

**Resumo** (Confirmar e aprovação): "Classes: … · Indicados: …".

**Congelamento:** na aprovação, cada destinatário recebe classe, nota, motivo e filial em
`CampaignRecipient.classificador`.

**Clientes da campanha:** coluna "Classe e motivo" e filtros Classe e Motivo (inclui "Não
indicado").

**Comprou o produto nos últimos N meses** (`filtros.produtosComprados`)
- Funciona pelo histórico guardado (`clientsWhoBought`, últimos N meses).
- Com o histórico de compras configurado em Fontes de dados, a tela mostra no lugar dele o filtro
  "Compra de produtos" (`purchase-history.md`). Regra completa da convivência:
  `campaigns.md`, "Filtros de compra".

## Oportunidades e Resultado

Oportunidades usam classe e recompra; o Resultado das indicações usa as campanhas com indicação
congelada.

**`/[slug]/classificador/oportunidades`** (`classificador.opportunities`, escopos `filial` e `carteira`)
- Clientes no momento de recompra ou atrasados, ordenados por classe e nota.
- Totais por classe animados, calculados por agregado (`$match` + `$group`) com o mesmo filtro da
  lista. O `companyId` do filtro vai como `ObjectId`: `aggregate` não converte string, então o
  escopo (`ctx.scopedFilter`) devolve `companyId` tipado e os cartões e a tabela contam igual.
- Filtros Classe, Recompra, Filial e Vendedor na URL.
- Só "Abrir a ficha" funciona; Agendar visita, Nova tarefa e Criar negócio aparecem "Em
  desenvolvimento".

**`/[slug]/classificador/resultado`** (`classificador.results`, escopo `filial` pela filial congelada)
- Para as campanhas publicadas no período (padrão 90 dias) com indicação: taxa de resposta dos
  indicados × não indicados (base: destinatários com envio) e a diferença em p.p.
- Detalhe por motivo e por classe (`BarsChart`).

## Permissões

Grupo "Agente Classificador":
- `classificador.opportunities`;
- `classificador.results`;
- `classificador.configure` (sensível; exige todas as filiais, senão 403 `CLASSIFICADOR_SCOPE`).

Ver a classe na ficha usa `clients.view`; os filtros da campanha usam `campaigns.edit`.

**Cargos iniciais:**
- Vendedor: `opportunities`;
- Gerente: `opportunities` e `results`;
- Diretoria: `opportunities` e `results`.

A migração `classificador` concede essas chaves uma vez aos perfis já gravados desses cargos.

## IA (Integrações › Inteligência artificial › Agente Classificador)

São três sub-abas, cada uma com provedor e modelo próprios (`ClassificadorFeatureTab`):
- `classificador-explanation`: só texto;
- `classificador-weights`: só texto;
- `classificador-affinities`: texto ou **JEV**. Com o JEV, o CRM monta os pares candidatos pela compra
  conjunta e o JEV responde sim/não por par (só "sim" seguro entra); a justificativa é "Comprados
  juntos por {n} clientes."

Ver `ai.md`.

## Abas com caminho próprio (ZC-27)

A sub-aba de cada subagente de IA (**Explicação, Pesos e cortes, Produtos afins**) fica no caminho (`/administracao/integracoes/ai/agente-classificador/<subagente>`, ZC-27), e trocar de subagente com alterações não salvas pede descarte. Ver [abas-com-caminho-proprio.md](../abas-com-caminho-proprio.md).

## Nome do agente (ZC-48)

Até a ZC-48 o agente se chamava **Agente Garimpeiro**. Ele foi renomeado em todas as camadas para liberar o nome
"garimpeiro" para outro agente: textos, ícone (`Award` no lugar da picareta), rotas
(`/{empresa}/classificador/...`, `/api/{slug}/classificador/...`, `/api/{slug}/settings/classificador/...`,
`/api/{slug}/clients/{id}/classificador/...`), abas (`configuracoes/classificador/<secao>`,
`ai/agente-classificador/<subagente>`), permissões `classificador.*`, usos de IA `classificador*`, domínio e
ferramentas do MCP (`classificador_*`, `clientes_classificador`), coleções `classificador_*`, campos
`clients.classificador`, `campaign_recipients.classificador`, `campaigns.segmento.filtros.classificador` e
`audience_presets.filtros.classificador`, entidade de auditoria `AgenteClassificador`, eventos `classificador-*`,
rotina `classificador-classificar`, relatórios `classificador_*` e motivo `indicado_classificador` do Meu dia.
As URLs antigas não redirecionam.

A migração `agent-rename-classificador` (roda antes de `classificador`, para a concessão única de permissões
encontrar o marcador já renomeado) leva os dados gravados para os nomes novos, de forma idempotente e aceitando os
dois nomes convivendo durante o deploy. Ela roda em cada processo novo até 24 h depois da primeira execução em que
todos os passos terminam sem falha (marcador `classificador:renomeado` em `schema_migrations`); passada essa janela,
o boot não varre mais `clients` e `campaign_recipients`. O que ela migra:
- marcadores `classificador:grants` e `classificador:compras-crm` em `schema_migrations`;
- chaves dos perfis globais e da empresa (auditoria `Perfil`);
- documentos de `ai_feature_settings` (auditoria `UsoIA`), as ferramentas desligadas e as confirmações do Agente
  Assistente e os domínios dos tokens pessoais do MCP;
- rotina salva nos Crons (id e rótulo novos, mesmo agendamento) e o estado em `integration_cron_jobs`;
- coleções (`renameCollection`, com os índices; com as duas preenchidas, copia o que falta) e campos (`$rename`,
  inclusive `null`; onde os dois existem vale o novo), com os índices de `clients` e `campaign_recipients` recriados;
- `report_files.tipo` e `ai_usage_logs.feature`;
- guias: o da rota antiga é recriado na rota nova com rascunho, versões e "já viu" copiados (texto com o nome
  novo) e o antigo é arquivado; se a rota nova já tem guia, o antigo só é arquivado;
- uma reclassificação de conferência, uma vez (marcador `classificador:reclassificar`), depois da resposta.

**Retirada do boot (ZC-50):** a migração saiu do `registry.ts` quando o nome "garimpeiro" passou a ser do novo
**Agente Garimpeiro** (`aicontext/modules/garimpeiro.md`): produção e QA já tinham migrado, e ela renomearia
permissões `garimpeiro.*`, o domínio MCP `garimpeiro`, ferramentas e rotas de guia do agente novo. O arquivo e os
testes ficam como histórico; um banco com dados antigos do Classificador sob o nome "garimpeiro" não é mais
migrado.

**O que não foi reescrito** (histórico, continua com o nome antigo): `audit_logs` (coleção capped, inclusive as
entradas `AgenteGarimpeiro`), `integration_logs`, `mcp_call_logs`, `agent_sessions`, as conversas já gravadas do
assistente (`assistant_messages`), as memórias no Engramind, os guias arquivados e textos escritos por pessoas
(por exemplo, documentos da base de conhecimento do Agente Atendente).
