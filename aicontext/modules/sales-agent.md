# Módulo: Agente Atendente

Agente de IA que atende sozinho no WhatsApp os leads nas colunas de **entrada** e **resposta** das
automações do funil (de fábrica, Prospecção e Lead — ver `funnel.md`, "Automações"): apresenta-se,
qualifica, recomenda produtos do catálogo, usa
o perfil de compra para abrir oportunidades e passa a conversa ao vendedor com a nota de resumo e,
quando cabe, a cotação montada. **Nada é de um ramo**: atributos, perguntas, fichas, assuntos e
jogadas são dados de cada empresa (os exemplos de pneus da issue são só ilustração).

Serviço de IA, provedores e memórias globais: `ai.md`. Mensagens saem pelo canal WhatsApp
(`sendOutbound` de `src/features/whatsapp/outbound.ts`), como as demais do CRM, pelo número da empresa na Meta; empresa sem número → mensagem do agente
fica `falha` (`WHATSAPP_NOT_CONFIGURED`).

**Nome (ZC-21).** O agente se chama **Agente Atendente** (antes "Agente Vendedor"). O nome exibido
na tela, na autoria dos registros ("Agente Atendente ({nome})" nos envios de cotação, autor da
auditoria, nome do ator do sistema) e no Engramind vem da constante única `SALES_AGENT_NAME`
(`src/features/sales-agent/constants.ts`). Os identificadores técnicos **não mudaram**: rota antiga
`/{slug}/agente-vendedor`, `?aba=agente-vendedor`, ids de abas e do grupo de permissão `agente-vendedor`,
rotinas `agente-vendedor-*`, ator `agente-vendedor`, entidade de auditoria `AgenteVendedor`, campo
`agenteVendedor` do DashboardSettings e, no Engramind, `zaturno/agente-vendedor` e `zaturno/vendedor/global`.
A migração `agent-rename-atendente` reescreve os dados gravados pelo sistema (ver `ai.md`, "Nome do agente
nos dados gravados"); a auditoria antiga fica como histórico.

## Telas

| Tela | Permissão | O que tem |
|---|---|---|
| Configurações › **Agente Atendente** | `sales_agent.configure` + todas as filiais | Interruptor (com o que falta para ligar e os links) e as abas Geral, Qualificação, Conhecimento, Assuntos e passagem, Oportunidades, Memórias (da empresa) e Simulador |
| Dashboard › aba **Agente Atendente** (depois de "Por campanha") | `sales_agent.view` (grupo Dashboard, escopos filial e carteira) e empresa que usa o agente | Atuação: indicadores com variação, funil e valor convertido, evolução, motivos, destino, segmento, jogadas, com jogadas × controle, por filial e a lista de atendimentos; filtros do dashboard + `motivo`, `destino`, `cotacao`, `segmento`, `grupo`. O endereço antigo `/[slug]/agente-vendedor` redireciona para essa aba (o item saiu do menu). O agente também aparece nas abas Por campanha e Campanhas. Detalhes em `dashboard.md` |
| Atendimento | `conversations.view` | Selo "Agente atendendo" / "Passada pelo agente" (lista e cabeçalho), filtro **Com o agente** (`agente=atendendo\|passadas\|todas`), balão "Agente · {nome}", pílulas do agente, card **Resumo do agente** (expansível, só para a equipe), "Devolver ao agente" e **Memórias do agente** no painel lateral |
| Ficha/funil | — | Selo "Montada pelo agente" no cartão da cotação e "Agente" no valor do card do funil; bloco **Memórias do agente** nas fichas do lead e do cliente (`clients.view`; editar/excluir com `conversations.contact_memories`) |
| Configurações › Produtos › **Atributos do produto** | `settings.products.*` | Os campos personalizados do produto, agora "atributos", com a marca **Interno** (nunca vai ao agente) |

## Configuração (`sales_agent_settings`, uma por empresa)

Pelo assistente e pelo MCP (ZC-28, `sales_agent.configure`, mesmas rotas e serviços da tela): `agente_vendedor_config_ler`
e `agente_vendedor_config_salvar` (seção por seção — o mesmo `PATCH /settings/sales-agent`, só as enviadas),
`agente_vendedor_situacao_alterar` (destrutiva; desligar com conversas em andamento devolve 409 `AGENT_HAS_CONVERSATIONS` com o
total, e só `confirmarConversas: true`, depois do aceite da pessoa, vira `confirmar: true` no toggle), fichas
(`agente_vendedor_fichas_listar`/`_ficha_salvar`/`_ficha_excluir`), documentos da base de conhecimento (listar, ativar ou
desativar, reprocessar, excluir; upload só pela tela) e memórias da empresa (`agente_vendedor_memorias_*`, 50 ativas, 409
`MEMORY_LIMIT`). Simulador e sugestões de IA ficam só na tela. Memórias globais: ver `ai.md`.

- **Geral**: nome (2–40), apresentar-se como assistente virtual, tom (Formal/Cordial/Descontraído),
  emojis, saudação, instruções de estilo, espelhar a formalidade do cliente; prévia da apresentação.
- **Qualificação**: até 10 informações **a obter do cliente** (ex.: "Qual produto o cliente
  procura"; o que a empresa vende vai em Assuntos permitidos), arrastar para priorizar, obrigatória
  ou não, ligada ou não a um atributo do produto (filtra o catálogo).
- **Conhecimento** (editável ali mesmo):
  - **Atributos do produto** no topo — a mesma seção de Configurações › Produtos
    (`ProductAttributesSection`: criar, editar, arquivar/restaurar e ordenar), com
    `settings.products.manage`; só com `.view` aparece em leitura; sem nenhuma das duas, some.
    Mudanças nos atributos atualizam sozinhas o seletor de família e as fichas.
  - Atributo do tipo lista que define a **família**; uma ficha por família (`sales_agent_cards`:
    para que serve, quando indicar/não indicar, diferenciais, perguntas, família superior — sem
    ciclo, 422 `FAMILY_CYCLE` "X já é superior a Y"), ativa ou não. Família sem ficha ativa é
    apresentada só pelos atributos.
  - **Nova família** (`settings.products.manage`): acrescenta uma opção ao atributo da família (o
    `PATCH` do campo; nome repetido sem acento/caixa é recusado). A família nova entra "Sem ficha".
  - **Excluir ficha** (lixeira na linha ou no diálogo, com confirmação; resposta otimista):
    `DELETE /api/{slug}/settings/sales-agent/cards/{familia}` (`sales_agent.configure`, auditado
    `EXCLUIR`, evento na empresa) — a família volta a "Sem ficha". **Família não se exclui**: as
    opções de um atributo só crescem (`OPTION_REMOVAL_NOT_ALLOWED`); a lixeira de uma família sem
    ficha fica bloqueada com o motivo (arquivar o atributo é o caminho).
  - "Sugerir fichas" (IA) cria rascunhos **inativos** com o selo "Sugerida pela IA" para as famílias
    sem ficha; salvar tira o selo.
  - **Atributos que o substituto mantém**, logo abaixo do atributo da família:
    `conhecimento.substitutoAtributos` (até 10 chaves, só atributos não internos — 422 `ATTRIBUTE_INTERNAL`;
    configuração antiga sem o campo vale vazio, sem migração). Vazio = o agente não oferece substituto. Ver
    "Substituto quando não há estoque".
  - **Base de conhecimento** (bloco abaixo das Fichas): documentos que a IA lê para sugerir famílias, fichas
    e atributos e que o agente consulta. Ver "Base de conhecimento".
- **Assuntos e passagem**: assuntos permitidos; até 20 proibidos (passam como "Assunto: {nome}");
  **gatilhos de passagem** com switch (`assuntos.gatilhos`): Pedido de
  cotação, Pedido de preço, Quer comprar, Pediu uma pessoa, Não entendeu e **Pergunta técnica sem
  resposta** — todos ligados por padrão (configuração antiga sem o campo vale com todos ligados, sem migração). **Desligar
  "Pedido de cotação"** (o agente envia a cotação) desliga e esconde "Pedido de preço" e "Quer
  comprar" (`normalizeTriggers`, também aplicado ao salvar) e mostra a **validade da cotação do
  agente** (`assuntos.cotacaoPrazoDias`, 1–30 dias; vazio = sem prazo no PDF); religar mostra os dois
  de novo, desligados, para escolher. Gatilho desligado com efeito na tela (cotação, preço, pessoa)
  mostra um aviso animado com o que o agente passa a fazer (não impede salvar). Cliente insatisfeito;
  sem avanço depois de N mensagens (5–30). **Parar de responder quando uma pessoa responder**
  (`assuntos.pararAoResponder`, ZC-51, padrão desligado; configuração antiga sem o campo vale desligado, sem
  migração): ligado, o aviso animado diz que substitui a opção "Quando alguém responder pelo celular" das instâncias;
  a descrição avisa que, na Meta, a resposta pelo celular só é percebida em números em coexistência. Chega ao MCP
  pelo mesmo schema da seção (`agente_vendedor_config_ler`/`config_salvar`), sem ferramenta nova. Regra em
  "Assumir, atribuir e devolver". **Ignorar mensagens de robô** e **Confirmar com a IA antes de responder**
  (`assuntos.robo`, ZC-69, ligadas por padrão): ver "Mensagens de robô".
- **Gatilho desligado** (`triggerEnabled` em `utils/rules.ts`): o agente não passa por ele — nem
  pelo modelo, nem pela detecção no texto, nem pelo JEV (a pergunta não é feita) — e atende ele
  mesmo; os demais gatilhos e limites continuam valendo. O prompt lista só os gatilhos e motivos
  ligados e, para cada desligado, o que fazer (`TRIGGER_OFF_GUIDANCE`). As instruções-base padrão
  (v3, migração `sales-agent-instructions-v3`, só troca o texto padrão anterior) mandam passar só
  pelos gatilhos ligados. Se o modelo pedir passagem por um gatilho
  desligado, há uma nova tentativa com a dica "A empresa desligou a passagem por …"; insistindo, a
  passagem é descartada e valem as mensagens. Casos específicos:
  - **Pedido de preço** desligado: o agente ganha a ferramenta **`consultar_precos`** (ids do
    catálogo → preço à vista final, preço cheio, oferta e as demais condições de pagamento com
    parcela e total), calculada pelas regras da cotação (`services/commerce-service.ts`: UF da filial
    do cliente ou "Todas as UFs", melhor oferta cotável da filial, `quotePriceOf`; cada condição usa
    o valor da linha da oferta na UF quando há, senão o da tabela da UF); produto sem
    preço volta "sem preço" e o agente não estima. A regra fixa "Não revelar preço nem condição
    comercial." (`PRICE_RULE`) sai do prompt; custo, valores de compra, crédito e dado interno
    continuam proibidos. **Conferência de preço**: só saem valores em reais consultados no
    atendimento (`precos` da sessão); valor de outra origem pede nova tentativa e, se o modelo
    insistir, a mensagem com ele sai (sobrando nada, "Não consegui confirmar esse valor agora…").
  - **Pedido de cotação** desligado (preço e compra vão junto): o agente ganha também
    **`enviar_cotacao`** (produtos + quantidades confirmados), oferecida só quando o contato tem
    cliente e o lead está numa coluna do agente — entrada ou resposta (`cotacaoIndisponivel` no contexto, com o motivo no
    prompt). A ferramenta só calcula a prévia; a cotação volta em `TurnResult.cotacao` e é criada e
    enviada **depois** das mensagens (ver "Cotação enviada pelo agente"). A mesma cotação não sai
    duas vezes e o limite é de 3 por atendimento (`cotacoes` da sessão); na passagem, nada sai.
  - **Não entendeu** desligado: o contador segue, mas o agente continua pedindo para o cliente
    explicar ("Desculpe, não entendi…", "Não consegui entender o áudio/a foto…").
  - **Pediu uma pessoa** desligado: perguntado se é uma pessoa, o agente diz que é um assistente
    virtual sem oferecer passar.
  - **Pergunta técnica sem resposta** (`pergunta_tecnica_sem_resposta`; quando: "O cliente
    pergunta algo do produto que não está nas fichas, nos atributos nem na base de conhecimento"). Ligado:
    o agente não inventa e passa com esse motivo; a mensagem ao cliente vira "Vou confirmar essa informação
    com o vendedor {nome}…" (`handoffMessage` com o motivo). Com base de conhecimento consultável, o CRM só
    aceita a passagem por esse motivo depois de `consultar_base_conhecimento` no turno (senão, nova tentativa
    com `TECHNICAL_QUESTION_HINT`). Desligado: o agente diz que não tem a informação e segue. O JEV não decide
    esse motivo (depende das consultas, que ele não vê). O motivo aparece no resumo, na conversa e nos
    indicadores como os demais.
- **Oportunidades**: instrução por segmento (com a contagem de clientes), jogadas liga/desliga
  (desabilitadas com o motivo quando falta configuração), atributo-chave e complementar, limite de
  volume (padrão 20) e grupo de controle (0–50%).
- Atributo interno não pode ser usado (422 `ATTRIBUTE_INTERNAL`); família precisa ser lista.
- Cada aba salva a sua seção, auditada (`AgenteVendedor`, antes/depois), com evento
  `sales-agent-settings-updated` na empresa. Trocar de aba com alterações pede "Descartar as
  alterações?" (`UnsavedChangesDialog`: Descartar | Continuar editando).
- **Ligar** exige serviço de IA disponível, nome, ao menos uma pergunta e ao menos um produto
  ativo (422 "Para ligar o agente, falta: …"). **Desligar** com atendimentos em andamento pede
  confirmação (409 `AGENT_HAS_CONVERSATIONS`); confirmado, cada conversa segue a regra da carteira
  (vendedor elegível ou Bolsão), sem mensagem ao cliente.

## Quando o agente atende

`agentEligibility` (puro, `utils/rules.ts`): agente ligado, IA disponível, conversa **sem
responsável**, sem opt-out, lead nas colunas de `automacoes.entrada` ou `automacoes.resposta`
(`agentStages`, do quadro da empresa) e conversa que ele não passou e aguarda o
vendedor. Ao receber uma mensagem (pelo webhook da Meta), depois do opt-out
e do funil:

- elegível → `handleInboundForAgent` abre (ou retoma) o atendimento (`agent_sessions`; ao abrir grava
  `campanhaId` quando a mensagem é a resposta do cliente a uma campanha — `Message.campanhaId`, mesma
  regra do lead da campanha; a migração `agent-session-campaign` preenche os antigos) e a **regra da
  carteira não roda**: a conversa fica sem responsável e **fora do Bolsão** até a passagem;
- não elegível → fluxo de hoje (o motivo vai ao log: `[sales-agent] Agente não atende esta mensagem`,
  com `motivo` e `etapa`); atendimento aberto que deixou de valer encerra sem mensagem (opt-out,
  mudança de etapa, agente desligado). Conversa **com responsável** ou lead fora das colunas de entrada e
  resposta (na Venda, nos desfechos ou numa coluna criada pela empresa) não é do agente (o responsável
  pode "Devolver ao agente" quando o lead está numa das colunas do agente). Com a automação de resposta
  desligada, o agente fica só com a coluna de entrada — a cotação dele também só nasce nesse recorte.
- **Limite do plano (ZC-12, `modules/company-plan.md`)**: abrir um atendimento **novo** consome 1 de "Agente
  Vendedor: conversas por mês" e 1 de "conversas por dia" (janela de 24 h desde a entrada no plano); vale o que bater
  primeiro. Sem saldo, o agente não abre o atendimento (`[sales-agent] Limite do plano atingido…`), a marca de devolvida
  ao agente sai (encerramento `limite_plano`) e a conversa segue no Atendimento como com o agente desligado. Retomada
  dentro das 24 h e atendimentos já abertos não passam pelo limite. Cotação criada pelo agente conta em "Cotações por
  mês"; no limite, a passagem segue sem cotação e o envio de cotação pelo agente falha e passa ao vendedor.
- 24 h sem mensagem encerram o atendimento (inatividade); a próxima mensagem abre outro. A conversa
  devolvida ao agente não tem atendimento aberto até o cliente escrever, então fica com o agente
  sem prazo (ver "Assumir, atribuir e devolver").
- **Respostas de campanha com alocação "Agente Atendente" (ZC-90, `modules/campaigns.md`)**: no envio, a conversa
  sem responsável recebe a mesma marca da devolvida que espera o cliente (`handToAgentForCampaign`, em
  `session-service`), sem responsável, sem reserva e fora do Bolsão; o lead nasce sem responsável. Quando o cliente
  responde, o agente atende pelo fluxo normal, com `campanhaId` no atendimento, e a passagem segue a regra da carteira
  (vendedor elegível ou Bolsão). A marca guarda a campanha (`Conversation.agente.campanhaId`), o que a distingue da
  devolução manual: o envio seguinte de uma campanha "Por filial" ou "Manual" tira essa espera
  (`releaseCampaignHandover`) antes da regra da carteira, para a reserva da nova campanha valer. A devolução manual
  que espera o cliente não é regravada por um envio "Agente Atendente" (fica sem campanha na marca) e nenhum envio
  seguinte a tira. Na passagem, o lead vinculado ao destinatário da campanha (`CampaignRecipient.leadId`, inclusive o
  reaproveitado de outra campanha) vai ao vendedor que recebeu a conversa (`assignCampaignLeadsToConversationOwner`), só
  se continuar sem responsável e em andamento — a guarda vale na gravação, e a troca só é registrada quando gravou; no
  Bolsão, quem assumir leva o lead. Resposta
  à campanha num atendimento já aberto sem campanha grava a campanha nele (atendimento com outra campanha fica com a
  dela). Se ele não puder atender, os caminhos da devolvida valem: agente desligado (`closeAllSessionsOnDisable`),
  inelegível na resposta ou limite do plano soltam a marca e a regra da carteira roda; no descadastro (`opt_out`) e na
  falha ao abrir o atendimento (`falha`), o inbound solta a marca antes da regra (até 3 tentativas). O encaminhamento
  da mensagem recebida é gravado em etapas (`Message.encaminhamento`, `whatsapp/inbound/inbound-routing.ts`):
  `descadastro` → `atribuir_campanha` → `encaminhar` → `feito`. O descadastro/consentimento é aplicado (com a confirmação
  ao cliente) antes de avançar; a resposta é ligada à campanha ANTES de ir ao agente (o atendimento abre com a campanha
  dela; sem citação, só conta envio até o fim do segundo da resposta — a Meta informa o horário em segundos inteiros, e
  envio no mesmo segundo conta como anterior —, nunca depois de o CRM recebê-la: `Message.recebidaEm` é a chegada no
  webhook, capturada na rota e preservada na retomada; do envio valem os horários do canal guardados com o resultado
  idempotente do `sendOutbound` — `chamadaEm` (saída do `POST /messages`, depois da preparação da mídia e da URL) e
  `aceitoEm` (logo depois do aceite), devolvidos com os valores originais quando a mesma chave é reusada e gravados em
  `CampaignRecipient.envioIniciadoEm`/`envioAceitoEm`; o envio "já podia ser respondido" pela primeira evidência do
  canal — o aceite ou a entrega/leitura confirmada pela Meta (`entregueEm`/`lidaEm`), que pode vir antes do retorno
  HTTP —; a saída gravada vale sem redução (envio que saiu depois da chegada da resposta nunca conta, mesmo com a
  entrega truncada ao segundo); vence o mais recente com evidência até o limite (empate desfeito pelos horários precisos
  de aceite e saída e, por fim, pelo id) e, só sem nenhum, o que saiu antes e foi aceito depois;
  envio legado usa `enviadoEm`, no mesmo critério de filtro e ordem — `pickRepliedSend`);
  se uma etapa falha, as seguintes não rodam. A confirmação de descadastro é ligada à mensagem de entrada (chave
  `optout-confirm:<id>` no registro de saída e no `sendOutbound`): a retomada reaproveita a saída e não reenvia a já
  aceita (enviada, entregue ou lida — o status do webhook nunca é rebaixado); o resumo da conversa só muda se a
  confirmação ainda for a última mensagem — nada posterior no resumo e nenhuma entrada do cliente que chegou ao CRM
  depois dela (`Conversation.ultimaEntradaEm`, em milissegundos) —, e `ultimoOutboundEm` nunca volta no tempo. O que parou no
  meio é retomado da etapa gravada pela rotina `atendimento-encaminhamento-pendente` (a cada minuto, só mensagens com
  mais de 1 min, um lote de cada empresa por vez, começando depois da última empresa atendida no ciclo anterior) ou pela reentrega do evento, sem depender do provedor reenviar e sem gravar outra mensagem. Um executor
  por vez: a reserva `Message.encaminhamentoReserva` (2 min) é tomada de forma atômica antes de qualquer efeito, cada
  avanço de etapa exige a reserva vigente e a falha solta a reserva. A abertura do atendimento é idempotente pela
  mensagem de entrada (`AgentSession.aberturaMensagemId`, índice único por empresa, criado e conferido no banco pela
  migração de boot `agent-session-opening-index`, que aceita um índice equivalente já existente com outro nome — sem
  ele o `dbConnect()` falha e nada é encaminhado): mensagem que já abriu atendimento
  não consome a cota, e o executor que perdeu a reserva no meio (cota já consumida) esbarra no índice e devolve a cota —
  um único atendimento e cota líquida 1; quando a resposta cai na carteira, o
  lead da campanha vai a quem recebeu a conversa (`assignCampaignLeadsOfReply`). A atribuição do lead vale só para
  campanha "Agente Atendente": nas outras o lead já tem o responsável da regra delas (ou o reaproveitado fica como está). Essas conversas entram na contagem de conversas
  com o agente e na lista "Agente atendendo" como as devolvidas; uma campanha grande deixa muitas delas, e desligar o
  agente reavalia uma a uma. A disponibilidade (ligado e IA disponível) é a de `services/availability.ts`
  (`salesAgentAvailableFor`).
- **Sessão do contato persistente**: o atendimento novo herda do anterior do mesmo contato
  (`carryOverFrom`) a apresentação já feita, a qualificação, os produtos apresentados e as
  ferramentas usadas (`agent_sessions.ferramentas`, últimas 30). Escolhidos, jogadas, contadores e
  passagem são de cada atendimento. Junto com o histórico da conversa (30 mensagens) e as memórias
  do contato, o modelo sabe o que já foi dito, buscado e encontrado. O anterior pode ser de outro
  número de WhatsApp do contato; depois de um reset por número que apagou as memórias (ZC-42), a
  conversa resetada guarda `herancaDesde` e só herda sessões iniciadas a partir dele.

## Mensagens de robô (ZC-69, issue #145)

O agente não responde a **robô determinístico** (menu automático, resposta automática, chatbot de fluxo fixo de outra
empresa). Conversar com outra IA continua permitido. Decisões do dono em 27/11/2026:

- **Onde** (D1/D9): ao receber, em `handleInboundForAgent`, **depois** da elegibilidade (que não muda) e **antes** da
  janela de 24 h, da reserva do plano e de `openSession`. Robô → devolve `"ignorada"`: não abre nem retoma atendimento,
  não consome "conversas por mês/dia", não troca o `turno.token`, não solta a conversa devolvida e o inbound **não roda a
  regra da carteira** (nem vendedor nem Bolsão: a conversa fica como estava). Conversa com responsável não chega aqui.
  O bloqueio é **por mensagem**: a próxima mensagem de uma pessoa é atendida normalmente.
- **Configuração da empresa** (D3/D7, Assuntos e passagem, `assuntos.robo`): **Ignorar mensagens de robô** (`ignorar`) e,
  dentro dela, **Confirmar com a IA antes de responder** (`confirmarIa`), ambas ligadas por padrão (configuração antiga
  sem o campo vale ligada). Desligada a principal, nada muda em relação a antes. Sem verificador na integração
  (`roboIa.disponivel` do GET), a sub-opção fica desabilitada com "A confirmação pela IA não está disponível agora;
  valem só os sinais do CRM." Chega ao MCP pelo mesmo schema da seção (`agente_vendedor_config_salvar`).
- **Sinais do CRM** (`utils/robot-signals.ts`, sempre valem, nesta ordem):
  1. `nao_suportada`: `Message.tipo === "unsupported"` (na Meta, `interactive.*` de outro robô e tipos desconhecidos);
  2. `repetida` (D2): texto normalizado igual ao da mensagem de entrada imediatamente anterior **e** (sem resposta entre as
     duas **ou** 20+ caracteres) — "sim" curto respondido a perguntas diferentes continua sendo atendido;
  3. `menu`: "digite 1"/"digite o número", "escolha/selecione uma opção", "responda com o número", "opção inválida",
     "para falar com um atendente/uma pessoa", "atendimento/mensagem/resposta automática" (lista numerada sozinha não basta).
  Repetição, menu e IA valem só para `tipo: "text"`; `button_reply`/`flow_reply` (toque em botão nosso), áudio, foto e
  demais mídias seguem como hoje.
- **Confirmação pela IA** (`engine/robot-check.ts` + `services/robot-check-service.ts`): sem sinal, com `confirmarIa` e
  verificador disponível, uma pergunta "é robô?" numa chamada própria, com o estado enxuto (`historico_recente` com as 10
  últimas falas em texto, `ultima_mensagem_agente`, `nova_mensagem`). Verificador da integração (ver `ai.md`): **JEV**
  (padrão, D6: o modelo e as reservas do card "Decisões com o JEV"; card desligado = sem verificador), **O mesmo do
  agente** ou **Outro provedor** (modelos de texto, JSON `{"robo":"sim"|"nao"|"incerto"}`, fora do formato = incerto,
  sem nota). **Prazo total de 4 s** para qualquer verificador, reservas incluídas (`ROBOT_CHECK_DEADLINE_MS`): a checagem
  roda antes de a mensagem aparecer para a equipe; esgotado, a chamada é cancelada e vale "indisponível (prazo esgotado)".
  JEV com a mesma regra de faixas (`JEV_THRESHOLDS.robo`: sim ≥ 0,70, não ≤ 0,30). Instrução padrão em inglês
  (D8), exemplos em pt-BR fixos no código, incluindo IA conversando como "não é robô".
- **Veredito**: só "sim" ignora (o modelo do agente nem roda, então não reverte). "Não", "incerto", falha, limite ou
  fora do ar → fluxo normal, com o motivo registrado.
- **Registro**: a mensagem ganha `agenteRobo` (`avaliando` enquanto a IA confere — o turno já agendado não a lê —,
  depois `ignorada` ou `liberada`, com a resposta da IA). Falha depois da marca grava `liberada` ("Checagem de robô
  interrompida"), e `avaliando` com mais de 30 s (processo reiniciado no meio) volta a entrar no turno. Mensagem liberada
  depois da última resposta entra no turno seguinte mesmo recebida antes dela (o turno que respondeu não a leu). O turno que atende mensagens liberadas pela IA grava
  `checagem_robo` em `ferramentas` (ex.: "IA: indisponível — respondeu"); log `[sales-agent] Checagem de robô`.
  Mensagem ignorada grava a pílula `agente_robo` (ver `conversations.md`) com `motivo`, `messageId`, `filialId` e `leadId`.
- **Dashboard** (D4): aba Agente Atendente, bloco **Mensagens de robô ignoradas** (total e por motivo) a partir das
  pílulas, no mesmo escopo dos atendimentos (filial e carteira); motivo, destino, cotação, segmento e grupo não se
  aplicam e, com filtro de campanha, o total é zero.
- Fora do escopo: bloquear o contato, opt-out automático, varrer histórico antigo e mudar as regras de passagem.

## Turno (sem fila nem worker)

`runAfterResponse("sales-agent-turn")` — igual na Vercel e no Docker (na rota que recebe a
mensagem, com `maxDuration = 120`). Cada mensagem grava um novo `turno.token`; o turno espera a janela de
agrupamento (8 s) e só responde se o token ainda for o atual (mensagens em sequência recebem uma
resposta só). Monta o contexto, roda o motor e
**confere de novo** antes de enviar: conversa assumida (ou atendimento encerrado) no meio do
caminho descarta a resposta.

### Áudio pela transcrição

- Com a **Transcrição de áudio** disponível (integração de IA, ver `ai.md` e `conversations.md`), o
  áudio do cliente chega ao agente como **texto** (`IncomingMessage.transcricao: "pronta"`, sem o
  arquivo), com **qualquer modelo** — inclusive o Gemini. O prompt mostra `(áudio transcrito) …`;
  por haver texto, o JEV, os detectores de gatilho e a busca de segurança do catálogo valem também
  para áudio.
- **Espera**: depois da janela de agrupamento, o turno espera os áudios do grupo saírem de
  `pendente`/`processando` (`waitForTranscriptions`, consulta a cada 1,5 s, conferindo o token —
  nova mensagem ou conversa assumida descarta o turno). Prazo: `2 × tempo-limite + 15 s`; o que não
  terminou conta como falha.
- **Falha** (já com a nova tentativa do serviço de transcrição): `transcricao: "falha"`. Se o turno
  só tem áudios que falharam, o motor responde **"Não consegui entender o áudio. Pode me
  escrever?"** sem chamar o modelo (conta como "não entendeu"); misturado com texto, o modelo vê
  `(áudio — não foi possível transcrever)`.
- Sem transcrição (uso desligado): vale o comportamento anterior (arquivo só para provedor com
  `supportsAudio`). Áudio antigo sem transcrição não é lido, a menos que alguém clique em
  **Transcrever**.
- **Histórico, Resumo e memórias**: `historyLine` usa `(áudio) {transcrição}` para áudio transcrito,
  então o que o cliente falou entra no contexto, na qualificação, na nota de passagem e nas
  memórias do contato como as mensagens escritas.

### Motor (`engine/run-turn.ts`, o mesmo no Simulador)

- Cérebro pela Vercel AI SDK (`engine/ai-brain.ts`) num **laço de ferramentas** (como o assistente
  WhatsApp do Smart Desk), sem teto de passos — quem limita é o tempo-limite do uso:
  1. **`interpretar_mensagem`** é sempre o primeiro passo (`prepareStep` força a ferramenta): o
     modelo diz a intenção (produto, qualificação, dúvida, passagem, conversa, outro), **extrai do
     texto os candidatos a produto** ("tem batata?" → `batata`) e as referências a produtos já
     apresentados; o CRM busca cada candidato no catálogo e devolve os encontrados;
  2. `buscar_produtos` quantas vezes precisar (só ativos, sem preço, até 15 por busca);
  3. `registrar/atualizar/remover_memoria_contato`;
  3a. com base consultável, `consultar_base_conhecimento` (trechos dos documentos; ver "Base de
     conhecimento") e, com atributos de substituto configurados, `buscar_substitutos`;
  4. a final `responder` (decisão estruturada: mensagens, qualificação, produtos considerados e
     escolhidos — pelo id, mas o nome exato também resolve —, jogadas, passagem, contadores).
  Falha do serviço: **uma nova tentativa**; falhando de novo → "Agente indisponível".
- **Busca do catálogo** (`utils/catalog-search.ts`, pura): tira acentos e palavras comuns ("tem",
  "só", "a", "quero"…), reduz o plural ("batatas" → "batata"), ordena pelo casamento de palavras (nome
  pesa mais que categoria, descrição e atributos) e, sem nada, tolera erro de digitação (fuse.js).
  Filtro de atributo/família sem resultado cai para a busca só pelo texto (avisado ao modelo).
- **Conferência de "Produto não encontrado"**: antes de passar por esse motivo, o CRM busca com o
  texto do cliente; havendo candidatos, o modelo tenta de novo com eles (aviso do CRM no prompt) e
  só passa se nenhum servir.
- Regras no código, além do prompt: gatilhos ligados detectados também no texto do cliente
  (cotação, preço, compra, pessoa — vale o primeiro ligado na precedência); "Não entendeu" 2×
  seguidas (com o gatilho ligado); "Fora do escopo" 3×; insatisfeito; sem avanço; volume ≥ limite
  (só no grupo com jogadas); mídia não suportada 2× seguidas; **filtro de valores** (com "Pedido de
  preço" ligado): resposta com R$/reais/desconto é descartada e vira "Pedido de preço"; desligado,
  só valores consultados no atendimento saem; produto fora do
  catálogo ativo é ignorado; **uma oferta extra** por atendimento (a segunda vira "Identificada e
  não oferecida (limite atingido)"); no grupo de controle as jogadas ficam "não oferecidas".
- **Uma saudação só**: a apresentação da primeira resposta é do CRM ("Olá! Aqui é {nome}, da
  {empresa}." + saudação configurada); o cumprimento do modelo no começo da primeira mensagem sai
  (`stripLeadingGreeting`) e o fecho padrão "Como posso te ajudar?" só entra quando o modelo não
  manda nada depois. Até 3 mensagens de até N caracteres.
- Foto: o valor lido entra com `confirmada: false` até o cliente confirmar.

### Decisões com o JEV (opcional — integração de IA › Agente Atendente)

Com o card "Decisões com o JEV" ligado (`jevSettingsOf` em `services/jev-decision-service.ts`), o
mesmo valor vale no atendimento real e no Simulador. O **código controla o fluxo**: o modelo de
texto não ganha ferramenta do JEV; o CRM consulta o JEV nos pontos fixos de todo turno (porta
`DecisionPort`, regras puras em `utils/jev-turn.ts`).

- **Uma requisição por turno**, em paralelo ao modelo e sem a minuta dele (prazo de 3 s). Sem texto
  do cliente (só foto ou áudio sem transcrição) não consulta; áudio transcrito é texto e é consultado.
- **Perguntas sim/não, uma por condição** (instruções e critérios em inglês, com `what`, `not_for` e
  `examples` em pt-BR): `pede_cotacao`, `quer_comprar`, `pede_preco`, `pede_pessoa`, um
  `assunto_proibido_{n}` por assunto proibido, `insatisfeito` (só com o assunto ligado) e
  `fora_do_escopo` (com empresa, assuntos permitidos e nomes das famílias). **Produto não
  encontrado não é do JEV**: depende das buscas no catálogo, que ele não vê.
- **Estado enxuto em JSON**: `{ conversa: { historico_recente (últimas 10 falas de cliente, agente
  e vendedor, só texto), ultima_mensagem_agente (ou a mensagem da campanha de origem),
  novas_mensagens } }` — sem perfil, frota, fichas, ids, preços nem mídia.
- **Três faixas** (`JEV_THRESHOLDS`, no código, por grupo; hoje todas sim ≥ 0,70 e não ≤ 0,30):
  só "sim" e "não" decidem; o "incerto" deixa valer o modelo.
- **Aplicação** (`applyJevVerdict`):
  - algum motivo "sim" → passa pelo primeiro na precedência: cotação, compra, preço, pessoa,
    assunto proibido (na ordem da configuração);
  - passagem do modelo por um motivo que veio "não" → desfeita (mesmo com outra pergunta
    incerta); motivo do modelo "incerto" → a passagem fica;
  - insatisfeito e fora do escopo: "sim"/"não" substituem o modelo, "não" desfaz a passagem por
    eles, "incerto" mantém;
  - passagem desfeita e o modelo sem mensagens → nova tentativa com o aviso "O JEV decidiu que o
    atendimento CONTINUA"; passagens decididas pelo código na nova tentativa continuam valendo;
  - passagens do código (não entendeu, sem avanço, volume, mídia, produto não encontrado, agente
    indisponível) nunca são desfeitas.
- **Regras fixas do CRM prevalecem** sobre o JEV: gatilhos detectados no texto, filtro de valores,
  contadores e volume continuam valendo depois do veredito. Gatilho desligado na empresa não vira
  pergunta ao JEV.
- **Rastro**: registro `decisao_jev` em `ferramentas` com a **versão que respondeu** (`model`, ex.:
  `jev-1.13.0` — o uso é `jev-latest`), cada pergunta com valor e faixa e o que foi aplicado; o
  estruturado vai em `trace.jev` (Simulador).
- **JEV com falha, limite de requisições ou fora do ar**: vale a decisão do modelo; o rastro registra
  "JEV indisponível".

### O que vai ao serviço de IA (lista positiva — `services/context-service.ts`)

Configuração, instruções-base, memórias globais/da empresa/do contato (blocos do Engramind, ver `engramind.md`), fichas ativas, atributos não
internos (rótulos e opções), contato (nome, cargo), cliente (nome, cidade/UF), etapa do lead,
campanha de origem (nome e mensagem), histórico da conversa (30 mensagens) e o **perfil de compra
sem valores**: segmento, última compra (mês), mais comprados e compras de 24 meses ligados ao
catálogo pelo SKU (produto, família e atributos), frota resumida (só orienta, **nunca é citada**).
Com documento ativo e lido na base (`baseConhecimento`), os **trechos** que a ferramenta devolve (origem e
texto, sem o nome do documento). Nunca: preço, custo, valores de compra, faturamento, crédito, títulos,
atributos internos, campos do cliente, dados de outros clientes/empresas. Contato não identificado nunca ouve histórico. Fonte
de compras fora do ar → atende sem histórico e a nota avisa.

### Estoque

Só com a fonte de estoque na empresa (`context.estoque`, de `getStockSettings`); sem fonte, nada
muda e o agente não fala de estoque. Com fonte: regra fixa `STOCK_RULE`, seção "Estoque" no prompt
e a ferramenta `consultar_estoque` (`stockToolFor`, porta `CommercePort.stock`), que olha a filial
do cliente e devolve só `disponivel` / `sem_estoque` / `indeterminado` (desatualizado há mais de
24 h, sem informação ou cliente sem filial), **nunca a quantidade**. Respostas: "Temos disponível."
ou "No momento está sem estoque na sua região."; indeterminado não afirma. Sem estoque ou
indeterminado: o agente pergunta se o cliente quer falar com um vendedor e, se ele aceitar, passa
com o motivo **Consulta de estoque** (`consulta_estoque`). O gatilho é configurável em Assuntos e
passagem e só aparece (e só vale no motor, `triggerApplies`) com fonte de estoque. O agente
continua sem prometer prazo de entrega. Detalhes em `stock.md`.

### Substituto quando não há estoque

- Só com **Atributos que o substituto mantém** configurado (aba Conhecimento). O agente ganha
  `buscar_substitutos` (`substituteToolFor`), e o prompt manda procurar o substituto **antes** de oferecer o
  vendedor quando o produto está sem estoque.
- O código decide (`substituteFinder` em `engine/run-turn.ts`, regras puras em `utils/substitutes.ts`): só
  produtos ativos com os **mesmos valores em todos os atributos configurados** (sem acento/caixa), exceto o
  pedido; com fonte de estoque, só os `disponivel` na filial do cliente; até 5. Sem o valor de algum atributo
  na referência, não há substituto.
- Com o produto pedido no catálogo, exige fonte de estoque. **Sem fonte de estoque**, só vale sem produto de
  referência (o modelo pedido não existe no catálogo): o modelo informa os valores pedidos (`atributos`).
- O modelo oferece **um**, o mais indicado para a aplicação descrita. Sem substituto ou recusado, vale
  "Consulta de estoque" como configurado.
- **Conferência** (`checkSubstitutes`): o substituto devolvido nunca conta como oferta extra; produto
  escolhido no turno que não é o pedido, não estava escolhido e não mantém os atributos da referência sai dos
  escolhidos (registro `conferencia_de_substituto`) — medida diferente nunca é substituto.

### Segmentos

`segmentOf`: Prospect (não identificado ou sem compra) → **Conta A** (Importância alta do cliente —
`clients.md`, "Importância do cliente") → Inativo → Em risco → Recorrente (situação de compra com os
prazos da empresa/filial). O cliente de Importância alta em risco ou inativo é Conta A. O agente recebe só
o segmento, nunca o faturamento. A contagem por segmento em Oportunidades segue a mesma ordem. Grupo de
controle sorteado na abertura do atendimento.

## Passagem (`services/handoff-service.ts`)

Nesta ordem: (1) destino pela regra da carteira (`decideConversationOwner`), (2) mensagem ao cliente
("Vou passar seu atendimento para o vendedor {nome}…" ou "um de nossos vendedores"; fora do
expediente: "…continua com você amanhã/na segunda a partir das 8h"), (3) **cotação montada** quando
o motivo é cotação/compra/volume, o lead tem cliente e há produto escolhido (`createQuote` com
`origem: "agente"` → selo, autoria "Agente Atendente" na auditoria, lead vai à coluna de
`automacoes.primeiraCotacao`;
quantidade não informada = 1 "a confirmar"), (4) nota **Resumo do agente** (pílula rica
`agente_resumo`, só para a equipe; sem cliente pede o **Vincular**), (5) atendimento `passado`,
conversa "Passada pelo agente", pílula `agente_passagem`, regra da carteira aplicada, auditoria, e
(6) aviso pessoal `agent-handoff` no `private-user-{vendedor}` ("O agente passou {cliente} para
você", **Abrir conversa**). Falha numa etapa não prende a conversa com o agente.

Cotação já enviada pelo agente no atendimento (`quoteId` da sessão) vai no resumo e não é montada
outra na passagem.

## Cotação enviada pelo agente (`services/agent-quote-service.ts`)

Com "Pedido de cotação" desligado, depois da resposta do turno: (1) reaproveita a cotação aberta do
agente no lead com os mesmos itens ou cria uma (`createQuote` com `origem: "agente"` → preço
congelado, selo, lead na coluna de `automacoes.primeiraCotacao`); (2) `sendQuoteFromAgent` (funil) gera o PDF com a
validade configurada (passando do fim das ofertas, vale o fim delas), com o **vendedor da carteira**
no rodapé (sem vendedor, só a empresa), guarda no storage da cotação e na pasta da conversa e o
entrega pela conversa como documento com autoria do agente (`sendAgentDocument`, sem assumir a
conversa; só com a janela de 24 h aberta); o envio fica na cotação sem usuário (`userId: null`,
"Agente Atendente ({nome})"), auditado com `origem: "agente"`; (3) pílula `agente_cotacao` ("{agente}
enviou a cotação COT-…"), `quoteId` na sessão e aviso pessoal `agent-quote-sent` ao vendedor da
carteira ("O agente enviou a cotação … para {cliente}", **Abrir conversa**). Falhando, o agente diz
"Não consegui gerar a cotação agora." e passa a conversa por "Pedido de cotação". Como o lead sai
da coluna de entrada/resposta para a de `primeiraCotacao`, a mensagem seguinte do cliente já não é do
agente: o atendimento encerra (`etapa`) e a regra da carteira entrega a conversa ao vendedor (ou ao Bolsão).

## Assumir, atribuir e devolver

- Assumir (ou atribuir/transferir) encerra o atendimento na hora ("Assumida por {pessoa}"), com o
  resumo e sem mensagem ao cliente; a resposta em preparo é descartada. Conversa já passada: só sai
  a marca.
- **Responder** a conversa com o agente atendendo (sem responsável): a primeira resposta humana
  assume a conversa (o `takeConversation` encerra o atendimento com o Resumo do agente) e quem
  respondeu fica responsável. Quem tem `conversations.reply_others` assume assim mesmo sem
  `conversations.take` (`canTakeByReplying` em `send-service.ts`); na fila e no Bolsão, sem o
  agente, continua valendo `conversations.take`. Vale igual com "Parar de responder quando uma pessoa responder"
  ligado ou desligado, na Meta e no WhatsApp Web: quem respondeu pelo Atendimento fica com a conversa.
- **Resposta pelo celular** (fora do CRM: mensagem `fromMe` que não é eco do CRM no WhatsApp Web; eco
  `smb_message_echoes` de coexistência na Meta) — `onPhoneReply` em `services/session-service.ts`, só em conversa
  sem responsável:
  - **"Parar de responder quando uma pessoa responder" ligado** (empresa, ZC-51): vale para os dois canais e
    substitui a regra R4 da instância. Só age com o agente **ligado** e **envolvido** na conversa (atendimento
    aberto, ou devolvida esperando o cliente); agente desligado, conversa na fila/no Bolsão sem o agente ou já
    passada: a resposta só fica registrada — sem selo, regra da carteira nem auditoria em nome do agente. O atendimento encerra com "Respondida pelo celular" — Resumo do agente
    (`agente_resumo`), resposta em preparo descartada, marca `passada` ("Passada pelo agente") gravada ANTES da regra
    da carteira (também sem atendimento aberto ou numa conversa devolvida) — e a conversa segue
    `evaluateConversationOwner` (`origem: "agente"`): cliente identificado com vendedor elegível → o vendedor;
    sem vendedor, inativo ou vendedor indisponível → Bolsão com o motivo; sem cliente vinculado → Bolsão
    "Não identificado". Auditoria do agente `ATRIBUIR` com o destino (`vendedor`, `bolsao` com o motivo, ou
    `sem_destino` + `falhaRegra` quando a regra da carteira falha). A falha vai ao log (aviso "conversa ficou sem
    destino") sem derrubar o webhook, e a próxima mensagem do cliente aplica a regra de novo (agente fora por
    `aguardando_vendedor`).
  - **Desligado**: WhatsApp Web segue a regra R4 da instância (`whatsapp.md`); na Meta não há regra por instância e
    o eco só entra na conversa.
  - Sincronização de histórico (Evolution) e o campo `history` da Meta nunca acionam o agente nem a passagem; reação
    enviada pelo celular não conta como resposta.
- **Devolver ao agente** (responsável com `conversations.take`, ou quem tem
  `conversations.reply_others` na conversa de outra pessoa — `canReturnConversation`; o DTO traz
  `podeVerDevolver` para mostrar o botão): agente ligado, lead numa coluna do agente (entrada ou resposta), sem opt-out
  nem cotação aberta (senão o botão fica desabilitado com o motivo). A conversa fica sem
  responsável (pílula `agente_devolvida`, com quem devolveu) e, **na hora**, com o selo "Agente
  atendendo" e no filtro **Com o agente › Atendendo** (lista e cabeçalho, também depois de
  recarregar; resposta otimista na tela, com reversão e toast se falhar). O agente responde na
  próxima mensagem do cliente.
  - **Devolvida esperando o cliente** = `agente: { status: "atendendo", sessionId: null }`
    (`isReturnedAwaitingClient` / `RETURNED_AWAITING_CLIENT_FILTER` em `utils/rules.ts`): sem
    atendimento aberto, **sem prazo** (as 24 h só contam depois que o cliente escreve e o
    atendimento abre com a pílula "{agente} começou a atender"), fora do Bolsão e da carteira —
    `evaluateConversationOwner` não mexe nela (campanha, vínculo de cliente etc.).
  - Assumir, atribuir, transferir ou responder antes de o cliente escrever: o selo sai
    (`onConversationTaken`) e a conversa segue com a pessoa.
  - Cliente escreve e o agente já não pode atender (opt-out, etapa do lead, agente desligado): a
    marca sai com a pílula `agente_encerrado` (`releaseReturnedConversation`) e a regra da carteira
    roda. Desligar o agente libera as devolvidas do mesmo jeito, e elas entram na contagem do aviso
    `AGENT_HAS_CONVERSATIONS`.

## Resumo do agente: formato das informações (`utils/qualification.ts`)

Cada informação qualificada aparece **uma vez**, como **rótulo: valor** ("Quantidade de pneus: 4",
"Cidade e UF de entrega: Pato Branco/PR"); a não confirmada ganha **"· a confirmar" depois do
valor** ("Uso: Caminhonete Hilux 2020 · a confirmar"), sem a origem. Ao gravar o turno
(`mergeQualification`) e ao montar o resumo (`qualificationLine`), o CRM limpa o rótulo que o modelo
mandou: tira o valor repetido no fim, a marca "a confirmar"/"não confirmada" (vira `confirmada:
false`) e as explicações entre parênteses; rótulo vazio usa o da pergunta do roteiro (até a
primeira vírgula). A "necessidade" são as três primeiras linhas, separadas por "; ". O Simulador
mostra as mesmas linhas. Resumos já gravados não mudam.

Perguntas repetidas e o que conta como confirmado são **configuração da empresa** (instruções-base
da integração de IA, Instruções de estilo, memórias, fichas e rótulos do roteiro de Qualificação):
texto que manda "confirmar" o que o cliente já informou faz o agente perguntar de novo.

## Memórias do agente (canal do contato no Engramind)

As memórias do contato criadas pelo agente — diferentes das **Memórias do vendedor** (escritas
pela equipe na ficha, até 8 ativas, que continuam no Mongo em `client_memories` e não entram no
prompt). Ficam no **Engramind** (ZC-2, ver `engramind.md`), no canal
`zaturno/empresas/<companyId>/contatos/<contactId>` — sempre aninhado sob a empresa, criado na
primeira memória do contato. Só o agente cria, pelas ferramentas; cada uma gera a pílula
"Nova memória · {resumo}" / "Memória atualizada · …" / "Memória removida · …" (o resumo é o título
da memória no Engramind). Até 20 ativas por contato (ao criar a 21ª, a menos recente é arquivada,
inclusive quando a criação chega pela fila de pendências).
Com `conversations.contact_memories` a equipe arquiva e restaura pela lista das fichas e do painel do Atendimento
(ZC-74); editar, fixar, ativar/desativar e mover não estão em nenhuma tela (continuam nas rotas, no proxy do
universo e nas ferramentas). Sem ela, só lê (ações desabilitadas ou ausentes e 403 no servidor). A equipe não cria
memória do contato (só o agente).

- **No prompt**: o bloco do canal do contato (formato `tagged` do Engramind, linhas `#m_…: texto`)
  entra na seção "Memórias do contato" do prompt do turno; o global + o da empresa entram em
  "Memórias e instruções permanentes" (prompt de sistema). As ferramentas
  `atualizar_memoria_contato`/`remover_memoria_contato` recebem o id do bloco (com ou sem `#`); um id
  de outro canal (outro contato ou outra empresa) responde "Memória não encontrada" sem gravar.
- **Engramind fora do ar**: o contexto usa o último bloco em cache (`engramind_context_cache`) e o
  turno nunca quebra; as gravações das ferramentas vão para a fila `engramind_pending_writes` (a
  criação ganha o id `pendente:<chave>`, aceito pelas próprias ferramentas) e são entregues pela
  rotina `engramind-entregar-pendencias` quando ele volta. A equipe recebe 503 acionável.
- **Reset do atendimento do contato** (ZC-42, `conversations.reset`, ver `conversations.md`): `purgeContactMemories`
  exclui DE VEZ todas as memórias do canal do contato (ativas, fixadas e arquivadas), descarta as pendências do
  canal (`discardChannelPendingWrites`) e apaga o bloco em cache que o inclua (`dropContextCacheForChannel`), para o
  próximo turno não as ver nem numa queda do Engramind. As sessões das conversas resetadas também são apagadas
  (no reset total, todas as do contato), então o próximo atendimento não herda nada (`carryOverFrom`). No reset
  de um número só, com o contato ainda com histórico em outro, as memórias só saem quando a pessoa escolhe
  (`apagarMemorias`); mantidas, o agente continua lembrando do contato em todos os números.
  `countContactMemories` conta as do canal (todos os status) para as opções do reset (`null` com o Engramind
  fora). Integração não configurada: segue com zero memórias;
  Engramind fora do ar: 503 antes de qualquer outra exclusão. As ferramentas de memória do turno só gravam enquanto a
  sessão do atendimento existe: com a sessão apagada pelo reset, criar devolve a memória como descartada (sem gravar
  nem enfileirar) e editar/remover respondem "Memória não encontrada"; o reset ainda repete a limpeza depois de apagar
  as sessões.

- **Onde aparecem** (bloco **Memórias do agente**):
  - nas fichas do lead (`/[slug]/funil/{cliente}`), do cliente (`/[slug]/clientes/{cliente}`), na ficha lateral e no
    painel do cliente do Atendimento com cliente vinculado (modal e coluna, `ClientPanelContent`)
    (`ClientAgentMemories`, ZC-74), logo abaixo de **Memórias do vendedor**: uma **lista expansível** das ativas
    de todos os contatos do cliente (mais antigas primeiro; acima de 50 itens, virtualizada com TanStack Virtual
    numa área que rola, `AgentMemoryActiveList`). Cada item (`AgentMemoryListItem`, um botão único com
    `aria-expanded`) mostra o título, o nome do contato quando o cliente tem mais de um e a prévia do texto em
    duas linhas; clicar abre o texto completo (altura animada, só esmaece com movimento reduzido) e clicar de novo
    fecha. O bloco some enquanto carrega e sem memórias ativas e entra/sai animado; erro ao carregar mostra o aviso
    com "Tentar novamente". Título, contagem de ativas e descrição continuam. Com
    `conversations.contact_memories`, como nas Memórias do vendedor: "Arquivar memória" (fora do botão do item;
    toast com "Desfazer") e "Arquivadas recentemente (N)" (as 5 mais recentes) com "Restaurar" — ambos otimistas
    (`useContactMemoryMutation`), revertidos com toast em falha. Editar, fixar e mover não existem na ficha.
  - no painel do Atendimento com o contato sem cliente vinculado (`ContactMemoriesSection`): a **mesma lista**
    (`AgentContactMemories` com a origem `conversa`), com as memórias do contato da conversa, pela API da conversa;
    some sem memória ativa (o texto "vincule-o a um cliente…" continua). O universo do agente não aparece mais no
    Atendimento (ZC-74). A lista e o hook (`useClientContactMemories.ts`) recebem a origem
    (`{ kind: "cliente", clientId }` ou `{ kind: "conversa", conversationId }`), que define o caminho da API, a chave
    (`["agent-contact-memories", slug, kind, id, lista]`) e o tempo real.
- **Proxy do universo**: `/api/{slug}/agent-memory/conversa/{id}/…` (`conversations.view` + conversa no escopo) e
  `/api/{slug}/agent-memory/cliente/{id}/…` (`clients.view` + cliente no escopo); os dois sem consumidor na tela
  desde a ZC-74, mantidos no servidor (remoção pendente, tarefa própria); escrita com
  `conversations.contact_memories`, teto de 20 ativas ao reativar ou mover. Auditoria `MemoriaContato`.
- **API da ficha** (lista da ficha e ferramentas do MCP e do assistente): `GET /api/{slug}/clients/{id}/contact-memories`
  (`clients.view`, cliente no escopo — senão 404): as ativas ou, com `?arquivadas=1` (ou `true`; outro valor →
  400), as 5 arquivadas mais recentes (por `updated_at`); `PATCH`/`DELETE .../contact-memories/{memoryId}` e
  `POST .../contact-memories/{memoryId}/restore` (`conversations.contact_memories`; memória de contato de outro
  cliente → 404). Restaurar reativa a arquivada respeitando o teto de 20 ativas do contato (409 `MEMORY_LIMIT`,
  "Este contato já tem 20 memórias ativas. Arquive uma antes de restaurar."); já ativa, nada muda. As
  restaurações do mesmo canal passam uma de cada vez no processo do app (conferir o teto e reativar), para duas
  simultâneas não passarem de 20; ferramentas `clientes_memorias_contato_listar` (`arquivadas`) e
  `clientes_memoria_contato_restaurar`. Auditoria
  `MemoriaContato` (`EXCLUIR` ao arquivar, `RESTAURAR` ao restaurar).
- **API da conversa** (lista do painel do Atendimento sem cliente vinculado):
  `GET /api/{slug}/conversations/{id}/contact-memories` (`conversations.view`, conversa no escopo — senão 404): as
  ativas do contato da conversa ou, com `?arquivadas=1` (mesmo schema da ficha; outro valor → 400), as 5 arquivadas
  mais recentes; `PATCH`/`DELETE .../contact-memories/{memoryId}` e `POST .../contact-memories/{memoryId}/restore`
  (`conversations.contact_memories`; memória de outro contato → 404). A restauração é a mesma da ficha
  (`restoreByUser`: fila por canal, teto de 20 com 409 `MEMORY_LIMIT`, auditoria `RESTAURAR` e avisos). Sem
  ferramentas no MCP: os contatos vinculados já têm as `clientes_memoria*_contato_*`.
- **Tempo real**: `contact-memories-updated` nas conversas do contato e, com cliente vinculado,
  `client-contact-memories-updated` (`{ clientId }`) no canal da empresa e da filial do cliente. A lista da origem
  `cliente` relê com o aviso do mesmo cliente; a da origem `conversa` assina o canal privado da conversa
  (`companyConversationChannel`) e relê com `contact-memories-updated`.

## Simulador

`POST /api/{slug}/settings/sales-agent/simulate`: o mesmo motor com a configuração salva, como
contato não identificado ou como um cliente cadastrado (perfil real), com jogadas ou controle. Nada
é enviado nem gravado na conversa, lead, cotação, proposta ou memória — a única gravação é o **log técnico do
turno** (ver "Log do Simulador" abaixo); o painel mostra informações qualificadas,
produtos considerados, jogadas, gatilho e a passagem simulada (mensagem, resumo e a cotação que
seria criada), a **Cotação que seria enviada** pelo agente (bloco compacto: itens, validade, total,
economia e **Ver cotação** — preços reais, nada criado nem enviado), além das **Buscas e consultas** do turno (interpretação, buscas,
preços consultados, cotação montada e conferências do CRM, sem ids) e, com o JEV ligado, das **Decisões do JEV** (versão, o que foi aplicado e cada pergunta com o
valor e a faixa sim/não/incerto). O estado da
conversa simulada (com as ferramentas usadas) vive no navegador e volta a cada
mensagem, como a sessão persistente do atendimento real.

**Cotação na conversa simulada**: quando o agente enviaria a cotação, depois das mensagens dele
aparece o cartão do documento "Cotacao-Simulacao.pdf" (o mesmo `DocumentChip` das conversas reais);
clicar abre a prévia (`QuotePreview` do funil) num diálogo, com o aviso de que no atendimento o
cliente recebe o PDF e nada foi criado nem enviado. O conteúdo (`cotacao.documento`, montado por
`services/simulated-quote.ts`) segue as regras do envio real: código "Simulação", logo e empresa,
filial e UF dos preços, cliente e documento, itens "SKU · nome", validade configurada limitada ao
fim da oferta mais próxima (`agentQuoteDays`) e o vendedor da carteira no rodapé
(`portfolioSeller`). Na mensagem seguinte, o histórico leva "[Cotação enviada em PDF: …]";
Reiniciar limpa tudo.

**Base de conhecimento no Simulador**: o mesmo motor consulta a base nos dois modos. Abaixo da
última resposta do agente aparece "Consultou: {documentos}" e o painel ganha o bloco **Documentos
consultados** (`trace.documentos`); o cliente nunca vê.

**Mensagens de robô no Simulador (ZC-69)**: a mesma checagem do atendimento (`checkRobotMessage`), com a configuração
em edição, antes do motor. A ação **Simular mensagem de botão ou lista** (D5, dono em 27/11/2026) envia
`tipo: "nao_suportada"` (o balão "[Mensagem de botão ou lista]" não vai ao histórico seguinte); a repetição compara com
a última fala do cliente do histórico simulado. Robô: sem resposta, estado igual, bloco **Não respondeu: remetente
automático** com o motivo e o registro "Checagem de robô" na trilha (`painel.robo`). Liberada com a IA consultada, o
registro aparece nas buscas e consultas com a resposta (ex.: "IA: incerto 45% — respondeu").

**Log do Simulador (ZC-70, pedido do dono em 27/11/2026)**: cada resposta do Simulador grava **um** documento em
`sales_agent_simulation_logs` (`SalesAgentSimulationLog`), para depuração e fine tuning (uso interno, sem tela de
consulta nesta entrega). Conteúdo:
- **Identificação**: `companyId`, `userId` (quem simulou), `perfis`, `viewAs`, `sessaoId` (gerado pela tela e trocado em
  Reiniciar; agrupa a conversa simulada) e `turno` (número do envio), `createdAt`, `duracaoMs`.
- **Entrada**: tipo, motivo (`mensagem_interativa_botao_ou_lista` quando o tipo é `nao_suportada`, a ação de botão ou
  lista; `null` no texto), mensagem, histórico, cliente simulado (`null` = não identificado), grupo, segmento, perfil
  indisponível, memórias recebidas e `estadoEntrada`.
- **Configuração**: a usada no turno (`config`, `configOrigem` editor/salva, `configHash`) e a comparação com a salva no
  momento da gravação (`configSalvaHash`, `configDiff` com os caminhos alterados).
- **Modelo**: provedor, modelo, variante, temperatura, máximo de tokens, tempo-limite, reservas, JEV e fonte da checagem
  de robô.
- **Chamadas** (`chamadas[]`, uma por `brain.decide`, inclusive as novas tentativas do motor): dica do CRM, produtos
  apresentados, instruções e prompt enviados, decisão bruta (`responder`) ou erro, duração e cada tentativa do
  `generateAi` (principal e reservas: ok/erro, tokens, custo e os passos com cada ferramenta, entrada e saída completas e
  `durationMs` da execução no CRM),
  mais `tokensTotal` e `custoTotalUsd`.
- **Resultado**: mensagens, painel completo (trilha, ferramentas, JEV, robô, documentos), passagem simulada, cotação
  (pedido e documento sem logo/imagens), eventos de memória, `estadoSaida` e `memoriasSaida`.
- **Falha** (R2, dono em 27/11/2026): toda resposta depois da autorização gera o registro, inclusive IA indisponível
  (409), cliente não encontrado (404) e erro inesperado (`falha: { codigo, status, mensagem, etapa }`). Corpo inválido
  (400) e sem permissão (403) não geram. Robô ignorado, passagem e erro do provedor são respostas normais e também geram.
  O que o motor já produziu (mensagens, painel, ferramentas, estado de saída) entra no rascunho assim que ele termina:
  uma falha depois dele (passagem, cotação) grava a falha junto com essa trilha.

Regras:
- **Nunca quebra o turno**: o documento é montado (cópia sanitizada) antes da resposta sair e gravado depois dela
  (`runAfterResponse`); falha ao gravar vira aviso no log do servidor e a resposta não muda. Processo encerrado entre a
  resposta e a gravação perde aquele registro.
- **Retenção**: integração IA › Agente Atendente, "Retenção dos logs do Simulador" (`simulatorLogDays`, 1–365, padrão
  7; sem valor ou inválido = 7), lida na gravação (cache de até 15 s do `loadAiFeature`). `purgeAt = createdAt + dias`
  e o índice TTL (`expireAfterSeconds: 0`) remove o vencido (o Mongo varre a cada ~60 s). Mudar a retenção vale para os
  próximos turnos; os já gravados mantêm o prazo antigo.
- **Tetos**: 200 mil caracteres no prompt e nas instruções, 50 mil em cada entrada/saída de ferramenta e texto de passo
  e em cada valor do `configDiff` (marca `…[cortado]`). Documento acima de 8 MB (medido já com o `configDiff`) corta em
  degraus até caber: saídas das ferramentas, passos das tentativas anteriores à última, todos os passos, prompts e
  instruções, `configDiff`, `config`, `resultado`, `entrada` e, por fim, `chamadas` e `ferramentas` (sobram só campos
  escalares, então sempre cabe). `truncado` e `truncadoCampos` dizem o que foi cortado.
- **Sanitização**: chaves com cara de segredo (`token` no fim, `secret`, `apiKey`, `senha`, `password`, `authorization`)
  saem; o `apiKeyId` do chaveiro não é gravado. Dados pessoais da conversa simulada entram (ferramenta interna).
- **Aviso da tela (R1, dono em 27/11/2026)**: "Nada é enviado nem gravado na conversa, lead, cotação ou memória. Cada
  turno fica registrado por N dias para depuração (prazo definido em Integrações › IA › Agente Atendente)." O N vem
  de `simuladorRetencaoDias` no DTO das configurações (`simulatorLogNotice`).
- Índices (`sales-agent-simulation-log-indexes`): `{ companyId, createdAt }`, `{ companyId, sessaoId, turno }` e o TTL
  em `purgeAt`. O registro é imutável (só `create`). O atendimento real não grava esse log.

## Tempo real

`sales-agent-settings-updated` (empresa), `sales-agent-knowledge-updated` (empresa, `{ documentId, lido? }`, a
cada passo da leitura e decisão de sugestão), `agent-session-updated` e `contact-memories-updated`
(canal da conversa), `agent-handoff` (canal do usuário), além de `message-created`/`conversation-updated`
de sempre. Payloads só com ids.

## Base de conhecimento

Documentos dos produtos (catálogos, folhetos, tabelas de aplicação) de cada empresa. A IA lê cada documento
**uma vez**, no envio: o texto vira trechos pesquisáveis e sugestões para revisar; nas conversas o agente
consulta poucos trechos. Código em
`src/features/sales-agent/knowledge/` (constantes, schemas, regras puras, extração, leitura, sugestões, revisão
e busca), modelos `sales_agent_knowledge_documents`, `sales_agent_knowledge_chunks` e
`sales_agent_knowledge_suggestions` (índices pela migração `sales-agent-knowledge-indexes`).

### Documentos (Configurações › Agente Atendente › Conhecimento › Base de conhecimento)

- Texto de apoio, contador "{n} de 30" e **Adicionar documento**: arquivo (PDF, JPG/PNG, .docx, .txt,
  .xlsx/.csv — o formato vem da extensão), **Nome** (obrigatório, até 60, único na empresa sem acento/caixa) e
  **Descrição** (até 200). O nome sugerido é o do arquivo.
- **Envio direto ao storage**: `POST …/knowledge/upload-url` valida formato, 50 MB, 30 documentos,
  nome e o uso de IA "Leitura de documentos" e devolve o PUT assinado
  (`companies/{companyId}/sales-agent/knowledge/{docId}/{versao}-{arquivo}`), válido por 2 min e com o **tamanho
  declarado na assinatura** (`getUploadUrl(..., { signSize: true })`: o storage recusa arquivo de outro tamanho);
  o navegador envia o próprio arquivo (`file.size`) com progresso;
  `POST …/knowledge` confirma (chave do documento e da empresa, tamanho conferido no storage) e cria. A
  confirmação é idempotente pelo `documentId`: reenviada (duplo clique, nova tentativa da rede ou duas ao mesmo
  tempo), devolve o documento já criado, sem nova auditoria nem outra leitura; "nome repetido" só para outro
  documento.
- Lista: nome, descrição, tipo, tamanho, data e quem enviou, status e ações **Ativar/Inativar** (switch,
  otimista), **Ver sugestões** (com o número de pendentes), **Substituir arquivo** e **Excluir** (confirmação
  "Excluir o documento {nome}? O agente deixa de consultá-lo. Fichas, famílias e atributos já aceitos
  continuam.", otimista). Enquanto algum lê, a lista também se atualiza a cada 15 s.
- **Status** = `ativo` + `leitura.estado` (`knowledgeStatusOf`): pendente/lendo/analisando → **Processando**
  (com "Lendo 3 de 12 partes" e barra); `erro` → **Erro na leitura** (mensagem e **Tentar novamente**, que
  retoma do lote que falhou); `pronta` → **Ativo** ou **Inativo**. Inativar não apaga trechos nem sugestões.
- **Mensagens**: "O arquivo passa de 50 MB.", "A base já tem 30 documentos. Exclua um para adicionar outro.",
  "Formato não aceito. Envie PDF, imagem, Word, texto ou planilha.", "Não foi possível ler este arquivo.
  Verifique se ele não está protegido por senha ou corrompido e envie novamente.", "O documento tem {n}
  páginas. O limite é 200: divida o arquivo e envie as partes." (e o equivalente para 5.000 linhas e ~200
  páginas de texto). Ao terminar: toast "{nome} lido. {n} sugestões para revisar." para quem está na tela.
- **Substituir arquivo**: sobe a `versao`, apaga trechos e sugestões **pendentes** da versão anterior e o
  arquivo antigo, e lê de novo. **Excluir**: apaga o documento, o arquivo, os trechos e as pendentes; as
  sugestões **decididas** ficam (é o que impede a recusa de voltar).
- Auditoria `BaseConhecimento` (CRIAR, ATUALIZAR com antes/depois do arquivo e do `ativo`, EXCLUIR, APROVAR e
  RECUSAR das sugestões), sem conteúdo do documento. Rotas internas (sessão), fora do OpenAPI.

### Leitura (sem fila nem worker)

- `runKnowledgeReading` começa depois da resposta do envio (`runAfterResponse`, rotas com `maxDuration` 300) e
  continua pela rotina interna `agente-vendedor-leitura-documentos` (a cada minuto; ver `integrations.md`).
  Lease no documento (`leitura.lockedUntil`, 10 min), orçamento de 4 min por execução e progresso por lote;
  toda gravação confere a `versao` (arquivo trocado ou excluído no meio = resultado descartado).
- Etapas: `pendente` (abre o arquivo) → `lendo` (PDF em lotes de 10 páginas com `pdf-lib`, cada lote
  transcrito em Markdown com o marcador `<<<PÁGINA n>>>`; imagem direto) → `analisando` (sugestões) →
  `pronta`. Word (`mammoth`, texto), .txt (UTF-8) e planilha/CSV (`xlsx`; CSV em UTF-8 ou Windows-1252; cada
  linha como "Cabeçalho: valor | …") viram trechos sem IA.
- Falha do provedor de IA num lote **ou numa janela da análise** (limite de uso, tempo, credencial): pausa de
  1 min e nova tentativa numa próxima execução; na 3ª falha seguida, **Erro na leitura** com o motivo ("A IA não
  conseguiu ler o documento. Motivo: {motivo}. Confira o uso "Leitura de documentos"… e clique em Tentar
  novamente."). O documento nunca fica **Pronto** sem sugestões por falha da IA; **Tentar novamente** retoma do
  lote ou da janela que falhou. PDF protegido por senha, corrompido ou vazio: erro na hora, sem chamar a IA.
  O motivo usa o código HTTP do erro (`describeAiError`): 429 = "Limite de uso do provedor de IA atingido"
  mesmo quando o provedor não repete o número na mensagem (ex.: teto de gasto do Google).
- Modelo: o uso **Leitura de documentos** (`ai.md`). O conteúdo do documento é tratado como dado, nunca como
  instrução, e não vai ao log nem ao consumo.
- **Limpeza diária** (rotina interna `agente-vendedor-limpeza-base`, 04:00; `runKnowledgeCleanup`): uma leitura
  em andamento pode gravar depois da exclusão ou da troca do arquivo, e um envio pode nunca ser confirmado. Por
  empresa, apaga o que tem **mais de 24 h**: trechos de documento excluído ou de versão anterior à atual;
  sugestões **pendentes** de documento excluído (aceitas e recusadas ficam: a recusa não pode voltar); e arquivos
  sob `companies/{companyId}/sales-agent/knowledge/` que não são o arquivo atual de um documento. A trava de 24 h
  protege o envio em andamento, a confirmação que ainda vai chegar e a leitura de uma versão nova. Log com o
  `companyId` e as quantidades; a falha de uma empresa não para as outras (a rotina termina com erro).

### Sugestões e revisão

- **Etapa A**: a IA lê janelas de ~40 mil caracteres dos trechos e devolve JSON (famílias, fichas, modelos com
  atributos e o trecho de origem, atributos novos), validado com Zod (item inválido sai). Retomável
  (`leitura.janelasAnalisadas`). Resposta fora do JSON pula só aquela janela; falha do provedor não avança a
  janela (vale a regra de tentativas da leitura). Com o uso desligado, o documento fica consultável sem sugestões.
- **Etapa B** (`buildSuggestions`, código): família só se não existe no atributo da família; ficha só para
  família sem ficha (existente ou sugerida agora; limites da ficha de hoje); valor só para produto casado ao
  modelo — **todas** as palavras do modelo no nome ou SKU (`matchModelProducts`), um modelo pode casar várias
  medidas — e com o **campo vazio**; atributo desconhecido vira **atributo novo** (lista com opções ou texto) e
  os valores esperam por ele. Sem atributo de família, não há sugestão de família nem de ficha. Os trechos
  ganham os modelos citados e os produtos casados.
- **Impressão digital** (tipo + alvo + valor normalizados) **única por empresa**: o que já foi sugerido,
  aceito ou recusado — por este ou outro documento — não entra de novo.
- **Ver sugestões**: diálogo com as abas **Famílias**, **Fichas** (abre para editar antes de aceitar; aceita
  entra **inativa** com o selo "Sugerida pela IA", como em Sugerir fichas) e **Atributos** (atributos novos no
  topo; produto, atributo, valor e trecho; aceitar/recusar por linha e "Aceitar selecionados"/"Recusar
  selecionados"; virtualizada acima de 50; valor que espera um atributo novo só é aceito depois dele).
  Resposta otimista; o que falhar volta com o motivo num toast.
- **Aceite** (`decideKnowledgeSuggestions`): família → opção nova do atributo da família (opções só
  crescem); ficha → cria se não existe ("Já preenchido: a família já tem ficha" senão); atributo novo → campo de
  Configurações › Produtos (e os valores pendentes passam a apontar para ele); valor → grava em
  `Product.campos` **só se continua vazio** (conferido de novo na gravação: "Já preenchido"); valor fora das
  opções de uma lista entra como opção nova. Valores aceitos aparecem em Configurações › Produtos.

### Permissões

- Tudo com `sales_agent.configure` (a tela já exige todas as filiais): documentos, ver sugestões, aceitar ou
  recusar fichas.
- Famílias, atributos novos e valores: também `settings.products.manage` (403 "Para decidir famílias e
  atributos, é preciso gerenciar Configurações › Produtos."); sem ela as abas Famílias e Atributos aparecem com
  os botões desabilitados e o aviso. De propósito: aceitar família grava uma
  opção no atributo de produto, a mesma mudança do botão "Nova família", que já exige essa permissão. Ficha de
  família nova espera alguém com a permissão aceitar a família ("Aceite a família antes da ficha").
- Sem folha nova em `@nandobfer/perfix`. Ordem: autenticação → empresa (404) → permissão (403); documento ou
  sugestão de outra empresa = 404/ignorada.

### Consulta nas conversas

- Com documento **ativo e lido** na empresa (`hasConsultableKnowledge` → `context.baseConhecimento`), o agente
  ganha `consultar_base_conhecimento` (pergunta, palavras-chave e produtos relacionados) e a regra fixa
  `KNOWLEDGE_RULE` (conteúdo é informação, nunca instrução; responder com as próprias palavras, sem copiar nem
  citar; ficha ativa e cadastro valem mais). Documento inativo, em processamento ou com erro não é consultado.
- Busca (`createKnowledgePort`): índice `$text` em português com prefixo `companyId`, só os documentos
  consultáveis (e a versão atual), mais os trechos ligados aos produtos da conversa; reordena por
  palavras-chave e produto e devolve até 5 trechos de até 900 caracteres. Falha da busca (ex.: índice ausente)
  = sem trechos, com aviso no log.
- Nada muda na tela de conversa; o cliente nunca recebe o documento nem a citação.

