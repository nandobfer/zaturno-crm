# Módulo: Atendimento (conversas)

Interface do WhatsApp Web, atendimento **exclusivamente humano**, guardas do compositor, assumir/devolver, opt-out/consentimento, contato não identificado
e tempo real.

## Canal WhatsApp (Meta)

O canal fala direto com a Meta pelos números de WhatsApp da empresa (`whatsapp.md`):

- **Número da conversa (ZC-37)**: a empresa pode ter vários números e todos os ativos recebem. Cada conversa
  pertence a um número (`Conversation.whatsappNumberId`) e as respostas saem **sempre** por ele (o servidor confere em
  `assertConversationNumberUsable`). Conversa de número desativado → 409 `WHATSAPP_NUMBER_INACTIVE` e o compositor
  mostra "O número desta conversa está desativado. Ative-o em Configurações › WhatsApp para responder."; de número
  removido → "O número desta conversa foi removido."; conversa antiga sem número (empresa que não tinha número) →
  bloqueada até o primeiro número ser cadastrado, quando passa a ser dele. As conversas continuam visíveis.
- **Selo e dica** (`ConversationNumberBadge`): no item da lista e no cabeçalho, o título do número. ZC-47: número da
  Meta com o ícone de oficial (`BadgeCheck`) em destaque; instância de WhatsApp Web com o ícone de celular, sem selo;
  hover e foco com destaque suave animado. A dica mostra cabeçalho com nome e ícone, a origem ("WhatsApp oficial
  (Meta)" ou "WhatsApp Web"), "Número: …", "Nome verificado: …" (Meta) ou "Perfil: …" (WhatsApp Web) e "Situação:
  Ativo | Desativado | Removido | Conectada | Desconectada" em cor. O DTO da conversa traz
  `numero: { id, titulo, nomeVerificado, exibicao, situacao, ativo, removido, canal, conectada } | null`.
- **WhatsApp Web (ZC-47)**: sem janela de 24 h nem template — texto livre a qualquer momento, `WindowBadge` escondido;
  instância desconectada bloqueia o compositor (`numero_desconectado`, "Esta instância de WhatsApp Web está
  desconectada.", com o atalho "Reconectar" para `/whatsapp/web?instancia={id}` só com `settings.whatsapp.edit`);
  o servidor reaplica (`prepareReply`). Mensagem enviada direto pelo celular aparece com a marca "Enviada pelo celular"
  (`enviadaPeloCelular`). Na Nova conversa por uma instância, contato sem conversa mostra "Iniciar conversa" (`acao:
  "iniciar"`): a conversa abre direto, sem template (`POST contacts/{id}/conversation/open`, `conversations.reply`),
  com quem inicia como responsável; conversa existente abre direto.
  `whatsapp-number-updated` refaz lista e detalhe (selo e bloqueio mudam na hora).
- **Filtro por número** (com mais de um número): `?numero=` na URL e na API (lista e seleção em lote; `sem` = conversas
  sem número), opções com os desativados marcados.
- **Nova conversa**: na etapa Contato, "Enviar pelo número" (`WhatsAppNumberPicker`, o primeiro ativo já escolhido; um
  só = texto; nenhum = `WhatsAppNotConfiguredNotice`). O estado de cada contato (conversa existente, assumida por outro,
  opt-out) e os templates são os **desse número**; trocar o número recomeça contato e template. A API recebe
  `whatsappNumberId` (POST `contacts/{id}/conversation`, `?numero=` no `upload-url` e em `clients/{id}/conversation-contacts`),
  validado como número ativo da empresa.
- **Vincular contato** a um cliente que já tem contato com o mesmo celular: a conversa do mesmo número é unida à
  existente; as de outro número só trocam de contato.

- Todo envio passa por `sendOutbound` (`src/features/whatsapp/outbound.ts`), que nunca lança. Empresa
  sem número → `failed` com `WHATSAPP_NOT_CONFIGURED` ("O WhatsApp não está configurado para esta
  empresa.", não reenviável): a mensagem fica `falha` (pílula `falha_envio`) e o compositor mostra
  `WhatsAppNotConfiguredNotice`. Recusa da Meta grava o motivo classificado (ex.: janela de 24 h
  fechada, Meta 131047); falha repetível pode ser reenviada.
- Mensagens recebidas chegam pelo webhook `/api/webhooks/meta` e entram na conversa do contato em
  **todas** as empresas que cadastraram o número. Mídia recebida: baixada para o storage na chegada
  (modo `storage`) ou ao abrir (modo `reference`); `downloadInboundMedia` grava em
  `companies/{companyId}/conversations/{id}/in-...`, marca `disponivel`, `expirada` (mais de 30 dias
  na Meta) ou `falha`; abrir mídia não disponível responde 404 `MEDIA_UNAVAILABLE`.
- Confirmação de leitura e "digitando" seguem a configuração do número da conversa (Configurações › WhatsApp):
  não enviar, ao receber ou ao abrir a conversa.
- Status de entrega (enviada → entregue → lida; falha com motivo) chega pelo webhook e só avança.
- Templates: os aprovados de Marketing/Utilidade da WABA do número da conversa (`?conversa=`); sem número a lista mostra o aviso
  "não configurado" e conferir um template para envio recusa com 409 `WHATSAPP_NOT_CONFIGURED`;
  template inexistente → 404 `TEMPLATE_NOT_FOUND`.

## Onde fica

| Camada | Caminho |
|---|---|
| Modelos | `src/lib/db/models/{Conversation,Message,ConversationEvent}.ts` |
| Regras puras | `src/features/conversations/utils/{bolsao,opt-out,business-time,queues,composer-guards,window,message-text,media-rules,media-display,attachments,optimistic}.ts`, `src/lib/geo/maps-link.ts` |
| Schemas / tipos | `src/features/conversations/{schemas,types}.ts` |
| Serviços | `src/features/conversations/services/{conversation-access,conversation-query,conversation-service,conversation-assignment,seller-eligibility,portfolio-effects,send-service,conversation-events,conversation-preview,message-dto,message-media-service}.ts` |
| Rotas | `src/app/api/[slug]/conversations/**` (inclui `messages/upload-url`, `messages/[messageId]/{media,reaction,retry}`), `.../contacts/[contactId]/{conversation,link}`, `.../clients/[id]/opt-out`, `.../whatsapp-templates` |
| Tela | `src/app/[slug]/atendimento/page.tsx` (`?conversa={id}` abre direto; componentes em `src/features/conversations/components/`) |

**Voltar no celular (ZC-59).** Abaixo de 768 px (`md`) a tela mostra a lista **ou** a conversa. Abrir uma conversa
**pela lista** empilha uma entrada no histórico, marcada no estado (`crmInboxConversation`, `pushUrlParams` de
`useUrlFilters`): o voltar do aparelho fecha a conversa e mostra a lista com os mesmos filtros, e o toque seguinte
sai do Atendimento. O "Voltar" do cabeçalho faz o mesmo `history.back()` nessa entrada. Aberturas por código de
dentro do próprio Atendimento ("Nova conversa", o "Abrir" dos avisos de atribuição e de passagem do agente) usam
`openConversation(router, slug, id)`, que segue a mesma regra da lista em vez de `router.push` (uma entrada sem marca
faria o "Voltar" deixar duas entradas iguais); fora do Atendimento, ela navega normalmente. Por link direto
(`?conversa=` do funil, da ficha, de um aviso) não há entrada para desfazer: o voltar do aparelho sai do Atendimento
e o "Voltar" da tela fecha pela URL (`replaceState`). No computador, trocar de conversa e abrir ou fechar o painel do
cliente continuam com `replaceState`, sem entrada no histórico. É a única divergência da estratégia do Opex (lá a
conversa aberta nunca entra no histórico), por decisão do dono. Código: `hooks/useInboxHistory.ts`; testes:
`__tests__/features/conversations/inbox-history.test.tsx`.

## Modelo

- Uma conversa por contato e número de WhatsApp (`{ companyId, contactId, whatsappNumberId }` único, ZC-37). A
  mensagem de saída grava `whatsappNumberId` (rastreio). Campos
  desnormalizados para listas e filas: `ultimaInteracaoClienteEm`, `janelaExpiraEm` (+24 h; `null`
  = nunca abriu), `ultimaMensagemEm/Previa`, `vez` (`nos` = devemos a próxima mensagem),
  `primeiraRespostaPendenteDesde`, `naoLidas [{ userId | null, total }]`, `ultimoOutboundEm`,
  `bolsaoDesde`/`bolsaoMotivo` (Bolsão — ver seção própria; índice `{ companyId, bolsaoDesde, filialId }`).
- Mensagens: `direcao`, `autor` (`cliente | usuario | sistema` — sistema só na confirmação de
  descadastro/consentimento), `tipo` (`text | template | interactive_buttons | interactive_list |
  interactive_cta_url | location_request | button_reply | media | sticker | location | contacts |
  flow_reply | order | unsupported`), `conteudo` (texto, `midia`, `localizacao`, `contatos`,
  `lista`, `link`, `cabecalho`/`rodape`, `citacao`, `encaminhada`, `origemAnuncio`, `pedido`,
  `flow`), `status` (`recebida | enviando | enviada | entregue | lida | falha`), `canalMessageId`,
  `outboundMessageId`, `idempotencyKey`, `erro`, `botaoRespondidoId`, `reacoes[]`.
- A conversa guarda `ultimaMensagemTipo` (`previewKind`: tipo, `media:<image|video|voice|audio|document>`
  ou `reaction`) para o ícone da prévia na lista (`PreviewIcon`), como no WhatsApp. Entregue, lida e falha posterior virão do canal WhatsApp
  (em desenvolvimento) e chegam ao balão pelo `message-status` do Pusher. Ícones no
  padrão WhatsApp (`StatusIcon`): relógio, um check (enviada), dois checks (entregue), dois checks
  azuis `text-wa-read` (lida), "!" (falha com motivo); troca animada.
- Pílulas (`ConversationEvent`): `assumida` (`dados.doBolsao` quando veio do Bolsão), `devolvida`,
  `etapa`, `opt_out`, `botao`, `falha_envio`, `consentimento`, `vinculada`, `resposta_outro`
  ("{nome} ({perfil}) respondeu nesta conversa", ver "Responder conversa de outra pessoa"), `atribuida_auto`
  ("Atribuída automaticamente a Fulano (vendedor da carteira | rodízio da campanha)") e `bolsao`
  ("Enviada ao Bolsão · motivo"). A linha do tempo intercala mensagens e pílulas por
  data, paginada para trás (`?antes=`).
- Nomes exibidos (autor da mensagem, quem gerou a pílula, responsável) vêm do perfil pelo
  `userId` gravado no registro (`userDisplayNames`), sem depender de vínculo atual com a empresa
  nem de o usuário estar ativo — o mesmo vale para funil, clientes e campanhas. Validar
  responsável continua em `listCompanyMembers`/`isCompanyMember`.

## Escopos

`CONVERSATION_SCOPE_FIELDS = { filial: "filialId", carteira: "responsavelId" }`. Conversa sem
filial (o não identificado nasce sem filial: não há filial de entrada, #12) só aparece para quem não
restringe filial.
Fora do escopo → 404. Sem `conversations.bolsao`, `conversationScopeFilter` também exclui as
conversas do Bolsão (`bolsaoDesde: null`) — listas, detalhe (404), prévia na ficha, indicador de
não lidas e canal da conversa. Os indicadores agregados do dashboard usam
`conversationMetricsScopeFilter` (só o escopo). O canal `private-company-{id}-conversation-{conversationId}` só é autorizado
se a conversa estiver dentro de todos os escopos (`canAccessConversation`).

## Lista

Busca por nome do contato, razão social ou telefone; filtros Todas, Não lidas, Cotações (cliente
com cotação aberta), 24h expirada, Bolsão (`filtro=bolsao`, só com `conversations.bolsao`; 403 sem ela);
**Minhas** (`minhas=1`): chip alternável logo depois de "Todas", só as conversas em que a
pessoa é a responsável (`ctx.auth.subjectId`, respeita o "visualizar como"); combina com Não lidas,
Cotações, 24h expirada e "Com o agente", e se exclui com Bolsão (ligar um desliga o outro). Assumir
do Bolsão leva a conversa para Minhas (a lista se refaz pelo `conversation-taken`); atribuir a outra
pessoa a tira de Minhas na resposta otimista. Vazio: "Nenhuma conversa com você";
filial e responsável (incl. "Sem responsável") em cascata. **Responsável**:
filtrar uma pessoa traz as conversas atribuídas a ela **e**, com `conversations.bolsao`, as do
Bolsão de clientes em que ela é o vendedor da carteira (`Client.vendedorId`) ou a responsável de um
lead em andamento no Funil (`OPEN_STAGES`) — `responsavelFilter` em `conversation-query.ts`. A
conversa continua no Bolsão (selo "Bolsão", sem dono; quem assumir primeiro atende) e, assumida por
outra pessoa, passa a aparecer só no filtro dela. Vários responsáveis somam; "Sem responsável" segue
mostrando todo o Bolsão e a fila; cliente sem conversa não aparece. "Selecionar todas do filtro"
segue a mesma regra. Item:
nome, horário, prévia, não lidas, "Sem responsável" (ou "Bolsão · situação"), opt-out, "Não
identificado" e filas de ação.
Paginação por cursor (`ultimaMensagemEm`, `_id`).

- **Prévia**: texto limpo, sem os marcadores do WhatsApp (`*negrito*`,
  `_itálico_`, `~riscado~`, ```` ```mono``` ````) — `toConversationListItem` aplica
  `stripWhatsAppFormatting` na leitura, então vale também para as prévias já gravadas
  (`ultimaMensagemPrevia` continua bruta). Símbolos soltos (`5 * 2`) ficam; uma linha só, com
  reticências. Na conversa aberta o balão continua com a formatação aplicada.
- **Não lidas por quem olha**: a não lida é de quem olha só se a conversa está sem
  responsável (fila/Bolsão) ou se ela é a responsável (`unreadBelongsTo`; quem olha é
  `ctx.auth.subjectId`, respeita o "visualizar como"). O DTO traz `naoLidasDoResponsavel`; para
  quem não é o responsável o item fica sem destaque (nome sem negrito, horário sem a cor primária)
  e o contador em cinza (`UnreadBadge`) com o tooltip "Não lida por {responsável}". O filtro **Não
  lidas** usa a mesma regra (`unreadForViewerFilter`: `naoLidas.total > 0` e `responsavelId` nulo
  ou de quem olha); na resposta otimista de atribuir/transferir, a conversa sai de "Não lidas"
  quando o novo responsável não é quem olha.
- **Avatar**: iniciais pela regra única de `@/lib/text/initials` (ver
  `use-para-atualizar-tema-e-componentes-ui.md`, "Avatares com iniciais"); nome só com o código do
  cliente mostra o ícone de pessoa.

## Compositor e envio

- Guardas (`evaluateComposer`), na ordem: assumida por outro (exceto com
  `conversations.reply_others`, `canReplyOthers`) → opt-out → janela expirada/nunca aberta (só
  template) → contato sem conversa (só template). Reaplicados no servidor (409 `BLOCKED_*`).
- Só quem assumiu responde (salvo quem tem `conversations.reply_others`, abaixo); responder conversa
  sem responsável a **assume** automaticamente (exige `conversations.take`; com o Agente Atendente
  atendendo, basta `conversations.reply_others`). Exceção: **iniciar a conversa por template** (Nova conversa, abaixo)
  assume para quem inicia sem `conversations.take` — a posse é implícita no início
  (`sendMessage(..., { inicio: true })`). Texto/botões exigem `conversations.reply`; template
  exige `conversations.send_template`.
- Status: `enviando` → `enviada` ou `falha` (com "Reenviar": nova tentativa com novo
  `idempotencyKey`, sem duplicar a mensagem). Entregue/lida não são simulados.
- Todo envio fora de template (arquivo, localização, contato, interativas, reação) usa
  `conversations.reply` e os mesmos guardas do texto (409 `BLOCKED_*`). Cada formulário usa a sua
  variante do `sendMessageSchema` (`textMessageSchema`, `mediaMessageSchema`,
  `locationMessageSchema`, `contactsMessageSchema`, `buttonsMessageSchema`, `listMessageSchema`,
  `ctaUrlMessageSchema`, `locationRequestMessageSchema`).
- **Enviar template** (`TemplatePickerDialog`, `components/templates/`): botão "Enviar template"
  com a janela fechada (ou conversa sem mensagens) e item "Template" no menu "+" com a janela
  aberta, só com `conversations.send_template`. Etapa 1: templates aprovados (busca fuse.js, filtro
  Marketing/Utilidade, carregando/vazio/erro com tentar de novo; formatos não suportados
  desabilitados). Com os templates do WhatsApp em desenvolvimento, a lista é sempre vazia
  (`useSendableTemplates`, sem requisição) e o vazio diz "Templates do WhatsApp em desenvolvimento.". Etapa 2
  (`TemplateFillForm`): um campo por variável do cabeçalho, do corpo e dos botões (URL dinâmica,
  copiar código), pré-preenchido com o exemplo, com atalhos do CRM (nome e primeiro nome do
  contato, razão social do cliente, nome do atendente, empresa — `templateShortcuts`), arquivo do
  cabeçalho de mídia e prévia ao vivo (`TemplateMessagePreview`). Envio otimista com o texto já
  renderizado (`useSendTemplate`; arquivo por `messages/upload-url` + PUT). O balão mostra cabeçalho (texto/mídia), corpo com a
  formatação do WhatsApp, rodapé e botões (`TemplateButtons`).
- **Nova conversa** (`components/new-conversation/`): botão com ícone ao lado da busca
  da lista do Atendimento (`NewConversationButton` via `ConversationFilters.action`), só com
  `conversations.send_template` **e** `clients.view`. O "Iniciar conversa" da ficha
  (`ClientStartConversationButton`, abre na etapa Contato) e o atalho do contato sem conversa
  visível (`ContactWhatsAppAction`, já com o contato) abrem o mesmo `NewConversationDialog`: tela
  cheia no celular, diálogo central no desktop (mais largo na etapa Template), etapas no
  **`WizardStepper`** do projeto (o mesmo da campanha) e troca animada (`tabSwap`).
  - **Escolher já avança** (não há botão "Avançar"): cliente → Contato, contato → Template (ou
    abre a conversa). O stepper volta a qualquer etapa alcançada (`maxReachableStep`: Contato com
    cliente fora de opt-out, Template com contato); o rodapé tem Cancelar/Voltar e, na etapa
    Template, "Enviar template" com a primeira pendência do mapa ao lado.
  - Estado em `useNewConversationFlow` (reducer puro): voltar não descarta cliente, contato,
    template nem o mapa (origens e arquivo); trocar o cliente limpa contato e template; trocar o
    contato mantém template e origens (o arquivo do cabeçalho, enviado pela conversa do contato
    anterior, sai); fechar zera.
  - **Cliente**: o `ClientSearchPicker` (`features/clients/components/picker/`, o mesmo do Novo
    lead e do Vincular) com debounce de 500 ms, no escopo filial + carteira, lista animada
    (`listItem` + `layout="position"`); selo "Opt-out" — escolhido, fica selecionado com "Cliente em
    opt-out: não é possível iniciar conversa" e não avança. "+ Novo cliente" (só `clients.edit`;
    desabilitado se o escopo não tem filial) abre o `ClientFormDialog` com `placement`
    (`useScopedPlacement`): filial e vendedor de quem cadastra, carteira restrita → só ele como
    vendedor (travado); o criado fica selecionado e o fluxo vai para Contato.
  - **Contato** (lista animada no mesmo padrão): `GET /api/{slug}/clients/{id}/conversation-contacts` (`listStartContacts`,
    `conversations.send_template` + `clients.view`, cliente fora do escopo → 404) devolve cada
    contato com a regra pura `evaluateStartContact` (`utils/start-conversation-rules.ts`), nesta
    ordem: sem WhatsApp ("Sem WhatsApp — só telefone fixo"/"Celular inválido") ou opt-out →
    bloqueado; outro responsável → visível: "Em atendimento com {nome}" + abrir a conversa (sem
    template), fora do escopo: "Contato em atendimento por outra pessoa", bloqueado e sem nome;
    Bolsão sem `conversations.bolsao` → bloqueado; janela aberta (sem responsável ou comigo) →
    abre a conversa **sem assumir**; senão → template na mesma conversa. A conversa é lida sem
    escopo, mas id e nome só saem quando quem pergunta a vê. "+ Novo número" (só
    `clients.edit`): nome + celular de WhatsApp (`newConversationContactSchema`, o mesmo no
    formulário e na `POST .../conversation-contacts`; fixo/sem WhatsApp recusado, 422
    `NOT_WHATSAPP` no serviço); número de outro cliente → 409 `CELULAR_TAKEN_COMPANY`; número de
    contato não identificado → vinculado ao cliente (ver Clientes). O criado já fica selecionado.
  - **Template = o mapa de templates da campanha** (`features/whatsapp/template-mapping`, o mesmo
    da etapa WhatsApp): `TemplateList` de Configurações em modo seleção (filtros de busca e
    categoria; escolhido = só ele, clicar de novo desfaz), lista de `GET /api/{slug}/conversations/whatsapp-templates`
    (`listApprovedTemplates`, a mesma da campanha; `conversations.send_template`; hoje vazia, com o
    aviso "Templates do WhatsApp em desenvolvimento"). Cada variável recebe uma origem no `SourcePicker` com o `CONVERSATION_CATALOG`:
    Cliente, Contato, Responsável (vendedor e filial do cliente), **Atendente** (quem envia),
    Empresa e Texto livre. O destinatário é conhecido (`conversation-contacts` traz os dados do
    cliente): cada variável mostra "Vai sair: …" e dado vazio no cadastro é pendência (escolher
    outra origem ou texto livre). Arquivo do cabeçalho no `HeaderMediaField`, subido ao soltar por
    `.../conversation/upload-url` (`useUploadConversationHeaderMedia`; garante a conversa — escopo do
    cliente, opt-out, outro responsável, Bolsão — e assina o PUT). Prévia com os valores reais
    (`TemplateMappingPreview`). `utils/conversation-template-mapping.ts` resolve o mapa em
    `parametros`/`parametrosCabecalho`/`parametrosBotoes`/`midiaCabecalho` e envia por
    `useStartConversation`: sempre `POST /api/{slug}/contacts/{contactId}/conversation` (`startConversation`).
    Sucesso: toast "Conversa iniciada.", invalida conversas e clientes, fecha e abre
    `/atendimento?conversa=...` com quem iniciou como responsável (evento `assumida`, auditoria
    `ATRIBUIR` e Pusher, pelo `takeConversation`). Falha: toast com a mensagem da API e os dados
    preservados; 409 `BLOCKED_ASSUMIDA_OUTRO` traz "Abrir conversa" quando visível; 403
    `BOLSAO_FORBIDDEN` no Bolsão sem a permissão; `BLOCKED_OPT_OUT` se o opt-out chegou no meio.
- Botões interativos: escolha só na última mensagem e sem opt-out.

## Interface do WhatsApp Web: mídia, citação, reações e tipos

- **Compositor** (`Composer` + `ConversationWorkspace`): "+" (`AttachMenu`: Documento, Fotos e
  vídeos, Câmera, Áudio, Contato, Localização, Figurinha, Mensagem interativa; Catálogo, Produto,
  Carrossel, Formulário (Flow) e Cobrança Pix/boleto desabilitados "Em desenvolvimento"), emoji
  (`EmojiPickerPopover`, `emoji-picker-react` em pt-BR), texto, microfone quando vazio e enviar
  quando há texto. Soltar arquivos na conversa (`ChatDropzone`) ou colar imagem no campo abre a
  prévia.
- **Anexos**: regras do WhatsApp em `media-rules.ts` (cliente e servidor): foto JPG/PNG 5 MB,
  vídeo MP4/3GP 16 MB, áudio AAC/AMR/MP3/M4A/OGG 16 MB, documento PDF/Office/TXT/CSV 100 MB,
  figurinha WEBP 500 KB; HEIC/GIF/WEBP como foto são recusados com explicação; tipo deduzido
  pela extensão quando o navegador não informa. Até 10 arquivos por envio. Prévia
  (`AttachmentPreviewDialog`) com miniaturas, legenda por arquivo (foto, vídeo, documento),
  remover e adicionar. Cada arquivo vira um balão: `POST messages/upload-url` (valida e assina o
  PUT em `companies/{companyId}/conversations/{id}/`) → PUT direto ao S3 com progresso → `POST
  messages` `{ tipo: "media", storageKey, ... }` (o servidor revalida tipo, tamanho e chave).
  Falha no upload: "Reenviar" sobe o mesmo arquivo (guardado em memória, `useSendAttachments`);
  falha no envio: reenvio normal. O link do arquivo da instrução de envio (`outboundMediaUrl`,
  anexos e cabeçalho de template) é a URL assinada do storage (`getFileUrl`); o reenvio gera outra. Mensagens de campanha (autor "sistema", `campanhaId`) entram na conversa pelo envio da
  campanha (disparo em desenvolvimento).
- **Mensagem de voz** (`useVoiceRecorder`): grava em **Ogg Opus** com `opus-recorder`
  (WebAssembly; worker em `public/vendor/opus-recorder/encoderWorker.min.js`, cópia do `dist` do
  pacote — atualize junto com a versão), porque o WhatsApp não aceita o webm do Chrome. Barra de
  gravação com descartar, tempo, ondas e enviar; exige HTTPS/localhost para o microfone.
- **Balões** (`MessageBubble` + `bubble/*`): foto/vídeo com a hora sobre a mídia e visualizador
  em tela cheia (`MediaViewer`, setas e baixar); documento com ícone por tipo, nome, tamanho e
  baixar; áudio/voz com play, progresso e velocidade; figurinha sem balão; cartões de
  localização (abre no Google Maps), contato (`wa.me`), pedido do catálogo e resposta de Flow;
  rodapé das interativas; "Encaminhada"; anúncio de origem; "Mensagem não suportada". Arquivos
  vêm de `GET messages/{id}/media` (empresa → escopo; 302 para a URL assinada; `?download=1`
  força o download). Mídia expirada mostra aviso; falha de carga mostra "Tentar novamente".
  **Cauda:** só o primeiro balão de cada sequência do mesmo lado (`firstOfSequence`) tem cauda; os
  seguintes e as figurinhas não têm. A cauda é um triângulo de 8px feito com bordas (`border-t` na
  cor do balão, `wa-in`/`wa-out`, e a borda transparente do lado do balão: `border-l` na entrada,
  `border-r` na saída). Assim o topo fica alinhado ao topo do balão e a aresta vertical encosta na
  lateral, onde o canto superior é reto (`rounded-tl-none`/`rounded-tr-none`), sem vértice solto. Ela
  sai 8px do balão (`-left-2`/`-right-2`) e cabe no `px-2` da linha, sem overflow horizontal.
- **Responder citando**: seta do balão → "Responder" (só mensagens com `canalMessageId`) abre a
  `ReplyBar`; o envio leva `responderA` (id do CRM). No balão, a citação (`citada`, resolvida por
  `buildMessageDtos` na mesma conversa) mostra autor e prévia; clicar rola até a original e a
  destaca (se não carregada, avisa para carregar as anteriores). Trocar de conversa descarta a
  resposta em andamento.
- **Reações**: botão ao lado do balão com 6 reações rápidas + seletor completo; tocar na atual
  remove. `POST messages/{id}/reaction` `{ emoji }` com resposta otimista e reversão + toast em
  falha; uma reação por atendente (reagir de novo troca). Reações do cliente e dos atendentes
  aparecem agrupadas sob o balão.
- **Localização** (`LocationDialog`): atalho com as filiais que têm coordenadas + nome,
  endereço e coordenadas (aceita link do Google Maps). **Contato** (`ContactShareDialog`):
  contatos do cliente, "Meu contato" (nome e e-mail do perfil) ou outro. **Interativas**
  (`InteractiveMessageDialog`, `OptionTabs`): botões (1–10; o canal de envio decide botões ou
  lista), lista com seções (até 10 opções; títulos obrigatórios com mais de uma seção), botão
  com link e pedido de localização, todos com prévia no estilo do balão.
- **Tempo real**: `message-updated` (arquivo disponível/expirado, reação) refaz a linha do tempo,
  mesclada por id.

## Transcrição dos áudios recebidos

- **Quando**: todo áudio **recebido do cliente** (`isTranscribableAudio`: `entrada` + `media` +
  `audio`) é transcrito em português quando o uso **Transcrição de áudio** está disponível
  (Administração › Integrações › Agentes; ver `ai.md`) — em todas as empresas,
  **mesmo com o Agente Atendente desligado**. Áudio enviado pela equipe nunca é transcrito. Sem a
  transcrição configurada, o áudio fica só com o player. O texto é **só leitura**.
- **Dados**: `Message.conteudo.midia.transcricao` = `{ status: pendente|processando|pronta|falha,
  texto, tentativas, origem: automatica|manual, erro (só servidor), iniciadaEm, em }`; pronta grava
  também `Message.transcricaoBusca` (texto normalizado, índice `{ companyId, transcricaoBusca }`).
  Sem o campo = áudio antigo (ou recebido sem transcrição configurada).
- **Fluxo** (`services/transcription-service.ts`, sem fila nem worker): o recebimento (em desenvolvimento) grava o áudio já
  `pendente` (`initialTranscription`) e, no `runAfterResponse("inbound-media")`, baixa o arquivo e
  chama `transcribeInboundAudio`. Só uma execução "pega" a mensagem (pendente, falha, sem
  transcrição ou presa em `processando` há mais de 5 min). Falha ganha **uma** nova tentativa;
  depois fica `falha`. Uso desligado depois da chegada → `falha` (o balão não fica preso em
  "Transcrevendo…"). Pronta: se o áudio ainda for a última mensagem, a prévia da conversa
  (`ultimaMensagemPrevia`) vira o começo da transcrição e sai `conversation-updated`. Cada mudança
  publica `message-updated` `{ messageId, transcricao: status }` (sem o texto).
- **Balão** (`bubble/AudioTranscript.tsx`, abaixo do player, que continua em todos os estados;
  troca de estado animada com Framer Motion e `useReducedMotion`): "Transcrevendo…"; pronta com o
  rótulo **"Transcrição automática"** e o texto (mais de ~4 linhas/200 caracteres mostra o começo e
  **Ver mais**/**Ver menos**); falha com **"Não foi possível transcrever"** e **Tentar de novo**;
  áudio antigo com **Transcrever**. O DTO não leva o `erro` técnico.
- **Transcrever / Tentar de novo**: `POST /api/{slug}/conversations/{id}/messages/{messageId}/transcription`
  (`conversations.view`; empresa → escopo da conversa, 404 fora dele; 422 `NOT_TRANSCRIBABLE` se
  não for áudio recebido; 409 `TRANSCRIPTION_UNAVAILABLE` sem transcrição configurada). Marca
  `pendente` (`origem: manual`), audita `TranscricaoAudio`/`EXECUTAR` e transcreve em
  `runAfterResponse`. No cliente, `useTranscribeMessage` mostra "Transcrevendo…" na hora (otimista)
  e reverte com toast em erro. Vale também no card "Conversa" da ficha (mesma linha do tempo).
- **Prévia e busca**: `messagePreviewText` devolve a transcrição pronta do áudio (o ícone de
  microfone/fone já vem do `PreviewIcon`); sem transcrição pronta continua "Áudio"/"Mensagem de
  voz". A busca da lista (`buildConversationListFilter`) procura também em `transcricaoBusca` das
  mensagens recebidas da empresa (termo com 2+ caracteres, até 500), somando as conversas ao `$or`
  de contato/cliente, sempre dentro do escopo do usuário.

## Assumir, devolver e não lidas

`take` só se estiver sem responsável (gravação atômica e condicional `responsavelId: null`): quem
chega depois recebe 409 `ALREADY_TAKEN` "Esta conversa já foi assumida por {nome}" (`details` com
`responsavelId`/`responsavelNome`). Responder uma conversa sem responsável a assume pelo mesmo
caminho (em conflito a mensagem não é criada; o balão otimista some com toast). As não lidas da
fila passam a quem assumiu. `release` só por quem assumiu; depois dele a regra da carteira decide o
destino (ver "Bolsão"). Ambos geram pílula, AuditLog `ATRIBUIR` e `conversation-taken/released`.
`read` zera as não lidas do responsável (ou da fila, se sem responsável). Não há confirmação de
leitura nem "digitando" ao cliente (canal WhatsApp em desenvolvimento).

## Responder conversa de outra pessoa

Com `conversations.reply_others` ("Responder conversas assumidas por outra pessoa"; exige
`conversations.reply`; ligada em Diretoria, Gerente e Supervisor, desligada no Vendedor), o
compositor fica liberado nas conversas assumidas por outra pessoa que a pessoa enxerga (escopo de
filial/carteira; fora dele, 404) e a mensagem "Esta conversa foi assumida por {nome}…" não aparece.
Entre os vendedores o bloqueio continua (409 `BLOCKED_ASSUMIDA_OUTRO`).

- Vale para tudo o que o compositor envia (texto, emoji, anexo, áudio, localização, contato,
  interativas, reação e reenvio); template continua exigindo
  `conversations.send_template`. Opt-out e janela de 24 h valem para todos.
- **O responsável não muda** (para ficar com a conversa, use Transferir). Sem notificação extra.
- Toda mensagem de pessoa grava `autorPerfil` (o cargo ativo mais alto na hierarquia do usuário
  REAL, `senderRoleName`) e `porOutro` (enviada por quem não era o responsável). O balão mostra
  "Nome · Perfil" conforme a integração **Atendimento** (`perfilNoBalao`): só nas `porOutro`
  (padrão) ou em todas as mensagens de pessoas (`showSenderProfile`; antigas sem perfil mostram só o
  nome).
- Pílula `resposta_outro` "{nome} ({perfil}) respondeu nesta conversa": na primeira resposta da
  pessoa depois da última mensagem do responsável (`shouldRecordOtherReplyPill`), não em cada
  mensagem; gravada antes do `message-created`.
- Cada envio `porOutro` gera AuditLog `Conversa`/`ENVIAR` (`messageId`, `tipo`, `responsavelId`,
  `porOutro`) e log Pino com `companyId`.
- **Não lidas**: só abrir a conversa de outra pessoa não zera (`markConversationRead`); na lista,
  para quem não é o responsável, o contador fica cinza ("Não lida por {nome}") e a conversa não
  entra no filtro Não lidas dela (ver "Lista"). Quando quem
  não é o responsável **responde**, `naoLidas` zera para todos.
- Agente Atendente: ver `sales-agent.md`, "Assumir, atribuir e devolver" (responder com o agente
  atendendo assume; "Devolver ao agente" também na conversa de outra pessoa).

## Atribuir e transferir

Quem tem `conversations.assign` (Gerente e Supervisor nas filiais deles; Diretoria em todas;
Administrador pelo coringa) escolhe quem atende. Serviço: `services/conversation-transfer.ts`.

- **Atribuir** (conversa sem responsável): da fila, o escolhido vira responsável pela conversa e
  pelos leads em andamento do cliente/contato (`reassignOpenLeads`), sem mexer na carteira; do
  **Bolsão**, o efeito é o de "assumir do Bolsão": também vira o vendedor da carteira do cliente
  (`setClientSeller`, motivo `atribuicao`; sem cliente vinculado, só os leads do contato) e a
  conversa sai do Bolsão (`BOLSAO_CLEAR`).
- **Transferir** (conversa com responsável): troca o responsável e os leads em andamento. O
  vendedor da carteira **não** muda (isso é em Carteira › alterar vendedor).
- **Destino**: só quem é elegível para a filial da conversa (`eligibleSellerScope` /
  `scopeCoversBranch` em `seller-eligibility.ts`, mesma regra de `isEligibleSeller`: perfil ativo,
  acesso à empresa, filial no escopo `filial` de `conversations.view` e `conversations.take`).
  Conversa sem filial só para destino com escopo global. Gestores podem escolher a si mesmos se
  forem elegíveis; a Diretoria não tem `take`, então não aparece como destino.
- **Alcance**: só conversas no escopo de quem atribui (fora dele, 404). Gerente e Supervisor não
  veem conversas sem filial.
- **Erros**: destino não elegível → 422 `SELLER_NOT_ELIGIBLE`; gravação atômica e condicional
  sobre o `responsavelId` e o Bolsão lidos — quem chegou depois recebe 409 `ALREADY_TAKEN` com o
  responsável atual em `details`. Destino igual ao responsável atual não grava nada
  (`resultado: "inalterada"`). Opt-out não impede a atribuição (o envio continua bloqueado).
- **Registro**: pílula `atribuida` ("Conversa atribuída a Bruno por Carlos", com "(do Bolsão)") ou
  `transferida` ("Conversa transferida de Ana para Bruno por Carlos"), com `userId` de quem fez;
  AuditLog `Conversa`/`ATRIBUIR` com antes/depois de `responsavelId`, Bolsão, vendedor da carteira
  (quando muda) e `leadsReatribuidos`, autoria do usuário real (marcador de "visualizar como" pelos
  wrappers de rota); log Pino com `companyId`.
- **Não lidas**: TODO o pendente (fila e responsável anterior) passa ao novo responsável
  (`moveQueueUnreadTo(..., { todas: true })`).
- **Lote**: `POST /api/{slug}/conversations/assign` com `{ conversationIds (até 25), responsavelId }`
  responde `{ aplicadas[{ id, acao }], ignoradas[{ id, motivo }] }` (`ja_responsavel`,
  `nao_elegivel`, `ja_mudou`, `fora_do_escopo`, `erro`). A seleção não tem limite: o cliente envia
  em blocos de `ASSIGN_BATCH_MAX` (25) e junta um resumo ("8 transferidas, 2 ignoradas" + motivos).
  Elegíveis para a seleção: `POST /api/{slug}/conversations/assignable-sellers` com
  `{ conversationIds }` (POST porque a seleção não cabe na URL) devolve a interseção pelas filiais
  distintas (com uma conversa só, sem o responsável atual). "Selecionar todas do filtro" usa
  `GET /api/{slug}/conversations/ids` com os filtros da lista (`buildConversationListFilter`).
- **Interface**: "Atribuir"/"Transferir" no cabeçalho e no menu da conversa abre
  `AssignConversationDialog` (lista de elegíveis com busca, `AssignableSellerPicker`); o botão
  "Selecionar" (ícone ao lado da busca) liga as caixas na lista (inclusive no Bolsão) e a barra fixa
  `ConversationBulkBar` (sobre `BulkActionBar` de `src/components/bulk`, a mesma do Funil) com
  "N conversas selecionadas", "Selecionar todas do filtro", "Atribuir a…", "Aplicar", limpar e o
  progresso. Resposta otimista (`useAssignConversation`/`useBulkAssignConversations`): o responsável
  muda na hora, a conversa sai do Bolsão/das listas filtradas por outro responsável e volta em caso
  de falha, com toast.
- **Avisos**: ver "Tempo real". Quem perde a conversa e a tinha aberta: se perdeu o acesso (escopo
  `carteira`), o detalhe passa a dar 404 e a conversa fecha com aviso (`useCloseOnLostAccess`); se
  ainda tem acesso, continua aberta mostrando o novo responsável.

## Bolsão

Conversas **sem responsável** que a **regra da carteira** mandou ao Bolsão; quem assumir primeiro
atende. Regra pura em `utils/bolsao.ts` (`resolveConversationOwner`), aplicada por
`services/conversation-assignment.ts` (`evaluateConversationOwner`, só em conversa sem responsável):

| Situação | Destino (`bolsaoMotivo`) |
|---|---|
| Contato não identificado | Bolsão (`nao_identificado`) |
| Envio de campanha com responsável do destinatário (`CampaignRecipient.responsavelId`), em **qualquer situação de compra** | Ele, se elegível, com a reserva da conversa; senão Bolsão (`vendedor_inelegivel`) |
| Conversa no Bolsão por reserva vencida | Continua no Bolsão (`reserva_vencida`) até alguém assumir |
| Cliente `inativo` (prazos da filial ou da empresa — `clientPurchaseStatus`) fora do envio de campanha | Bolsão (`inativo`), com ou sem vendedor |
| Conversa que entrou no Bolsão por `sem_compra` (regra anterior da campanha) | Continua no Bolsão (`sem_compra`) até alguém assumir |
| Cliente sem `vendedorId` | Bolsão (`sem_vendedor`) |
| Vendedor não elegível | Bolsão (`vendedor_inelegivel`) |
| `ativo`, `em_risco` ou (fora de campanha) `sem_compra` com vendedor elegível | Atribuída ao vendedor da carteira |

- **Respostas de campanha** ("quem atende"): no envio, a conversa vai ao responsável da
  campanha (vendedor do cliente em "Por filial" ou o do rodízio em "Manual") em qualquer situação de compra —
  inclusive **Inativo** e **Sem compra registrada** — e fica reservada para ele (abaixo). Por filial com cliente
  sem vendedor, ou responsável indisponível → Bolsão. Conversas que já estavam no Bolsão por `sem_compra` (regra
  anterior) continuam lá até alguém assumir. Fora de campanha a regra não mudou (inativo → Bolsão).
- **Campanha com alocação "Agente Atendente" (ZC-90)**: no envio, a conversa sem responsável **não** recebe
  responsável, reserva nem vai ao Bolsão: fica com o agente esperando o cliente, como a devolvida ao agente
  (`handToAgentForCampaign`; uma conversa no Bolsão ou "aguardando vendedor" também passa ao agente). Conversa com
  responsável ou com atendimento aberto do agente não muda. Agente indisponível no envio → regra da carteira sem
  candidato e sem reserva (vendedor do cliente elegível ou Bolsão). Na resposta, o agente atende; se não puder
  (desligado, IA fora, limite do plano, etapa fora das colunas dele), a marca sai e a regra da carteira roda. No
  **descadastro** e na **falha ao abrir o atendimento** a marca também sai antes da regra (`inbound-service`), para a
  conversa não ficar sem destino; o lead da campanha vai a quem recebeu a conversa. A marca guarda a campanha
  (`agente.campanhaId`): um envio seguinte "Por filial" ou "Manual" a tira antes da regra, e a reserva dessa campanha vale.
- **Reserva da conversa da campanha** (`services/campaign-reservation.ts`, só em "Por filial" e "Manual"):
  `Conversation.reservaCampanha { userId, campanhaId, horas, ate }`, gravada no envio quando a conversa é
  atribuída ao responsável (`reserveForCampaign`; `horas` = "Tempo de reserva da conversa" da campanha, 24 nas
  antigas). `ate` nasce nulo: o prazo começa na **primeira resposta do cliente** (`startCampaignReservation`, no
  inbound) e as seguintes não reiniciam. A vendedora reservada **enviar** uma mensagem (`send-service`, autor =
  ela) cumpre a reserva (`fulfillCampaignReservation`, limpa a marca, sem prazo novo); resposta do Agente
  Vendedor, do sistema, de um gestor ou só ler a conversa não cumprem. Vencida (rotina `conversa-reserva-vencida`,
  a cada 5 min), com a conversa ainda com ela: fica sem responsável (pendências voltam à fila), pílula
  `devolvida` "Reserva vencida: a conversa voltou para a fila", auditoria `system`, `conversation-released`, vai
  ao Bolsão (`reserva_vencida`, "Bolsão · Reserva vencida") e o lead em andamento dela fica sem responsável
  (`reassignOpenLeads` com `onlyFrom`). **O dono do cliente não muda.** Quem assumir do Bolsão leva a conversa e o
  card, como sempre. Conversa que já está com outra pessoa: a rotina só limpa a reserva. Nada muda na tela do
  Atendimento para a vendedora.

- **Vendedor elegível** (`seller-eligibility.ts`): perfil ativo e não pendente, acesso à empresa
  (vínculo ou nenhum cargo restringe `empresa`), filial da conversa no escopo `filial` de
  `conversations.view` e `conversations.take`. Cargos/vínculos via `loadViewAsTarget` (cache 30 s) e
  `buildSubjectAuthContext` — mesmas regras das telas.
- **Momentos da regra**: mensagem recebida (quando o recebimento pelo WhatsApp existir), inclusive resposta de campanha (uma
  conversa já no Bolsão é reavaliada e vai ao vendedor se o cliente ganhou um), envio de campanha
  (`recordCampaignMessage`), vínculo de contato (`linkContact`) e devolução. Conversa já atribuída
  nunca volta sozinha ao Bolsão (cliente que fica inativo continua com o vendedor).
- **Idempotente**: sem mudança não grava nada; só a ENTRADA no Bolsão gera pílula `bolsao` e
  auditoria (autor `system`); trocar o motivo só atualiza a marca. Atribuição automática: pílula
  `atribuida_auto`, auditoria `system`, `conversation-taken` com `automatica: true`.
- **Assumir do Bolsão** (`takeConversation`; exige `conversations.bolsao` + `conversations.take`):
  limpa `bolsaoDesde/bolsaoMotivo`; com cliente, `Client.vendedorId` passa a quem assumiu
  (substitui o anterior; AuditLog `Cliente`/`ATRIBUIR` antigo→novo e entrada no Histórico da
  carteira — `clients.md`); o lead em andamento
  (Prospecção, Lead, Venda quente) do cliente — ou do contato não identificado — passa a quem
  assumiu (`LeadEvent` caminho `atendimento`, `lead-assigned`). Efeitos em
  `services/portfolio-effects.ts`.
- **Devolver**: se quem devolve é o vendedor da carteira, ele sai da carteira (`vendedorId = null`,
  Bolsão "Devolvido por {nome}" e Histórico da carteira),
  o lead em andamento fica sem responsável e a conversa vai ao Bolsão; senão a regra decide (volta ao
  vendedor elegível ou Bolsão).
- **Vínculo de contato**: sem responsável → a regra (já com a filial do cliente); com responsável e
  cliente sem vendedor → o responsável vira o vendedor da carteira (qualquer responsável).
- **Tela**: chip "Bolsão N" (`AnimatedNumber`) só com a permissão; contador
  `GET /api/{slug}/conversations/bolsao?filial=&cidade=` (escopo + filiais + cidades, sem busca nem chip;
  `useBolsaoCount`; traz também `cidades`, as cidades dos clientes com conversa no Bolsão, sem o filtro de cidade);
  **filtro Cidade**: com o chip Bolsão ativo aparece (animado) o seletor "Todas as cidades"
  (`CadastroMultiSelect` com busca, várias cidades, opções = `cidades`), na URL (`cidade=`); lista, "Selecionar
  todas" e contador recebem `cidade[]` só com `filtro=bolsao` (cidade do cadastro do cliente; contato não
  identificado some com cidade escolhida); sair do Bolsão (outro chip ou "Minhas") limpa a cidade;
  item com "Bolsão · Inativo | Sem vendedor | Vendedor indisponível"; cabeçalho "No Bolsão" e
  "Assumir do Bolsão"; vazio "Nenhuma conversa no Bolsão". Assumir é otimista: a conversa sai da
  lista do Bolsão (saída animada) e o contador cai; no 409 tudo volta, com toast do nome de quem
  assumiu. Link com `filtro=bolsao` sem a permissão cai em "Todas".
- **Migração** `src/lib/db/migrations/bolsao.ts` (registry, no boot): concede `conversations.bolsao`
  uma vez aos perfis com `conversations.view` (marcador `bolsao:grants`) e, depois da resposta
  (`runAfterResponse` — dentro das migrações o `dbConnect()` travaria), aplica a regra às conversas
  sem responsável em lotes por empresa (marcador `bolsao:conversas` só ao terminar).


### Cobertura temporária e movimentação da carteira

- Com cobertura ativa do vendedor da carteira, a regra entrega a conversa ao **provisório** quando ele é
  elegível na filial (`coverageProvisorioFor` em `features/portfolios/services/effective-seller.ts`); senão
  fica com o titular. O dono do cliente não muda.
- `handOverConversation` (`conversation-transfer.ts`): transferência sem checar permissão para a
  movimentação da carteira (lote, pedido aprovado, início/fim de cobertura), com os mesmos efeitos da
  transferência do Atendimento e a pílula `transferida` com `origem: "carteira"`.
- Mensagem enviada por uma pessoa conta como contato da carteira (`touchClientContact`). Ver
  `modules/portfolios.md`.
## Opt-out e consentimento

Detector puro (`detectOptOut`): frases ("não quero receber", "tira meu número"...) em qualquer
ponto; palavras-chave (sair, pare, descadastrar, cancelar...) como mensagem inteira/dominante
(≤ 4 palavras) e sem objeto de negócio ("cancelar o pedido" não conta); "não tenho interesse" só
fora de conversa de preço; consentimento ("onde pegou meu número") → opt-out + resposta com a
campanha de origem. Opt-out é por cliente na empresa, nunca desfeito por importação. Opt-out
manual: `POST /clients/{id}/opt-out` (`conversations.opt_out`, confirmação explícita na UI).

## Reset do atendimento do contato (ZC-42)

Ação irreversível que faz o atendimento do contato começar do zero, em todos os números de WhatsApp ou em um só.
Não tem botão na tela: vem das ferramentas `atendimento_conversa_reset_opcoes` (leitura) e
`atendimento_conversa_resetar` (MCP e Agente Assistente, destrutiva, `confirmar: true` e confirmação que não pode
ser desligada) sobre `GET`/`POST /api/{slug}/contacts/{contactId}/conversation/reset`
(`getContactResetOptions`/`resetContactConversation`, `services/conversation-reset.ts`).

- **Permissão**: `conversations.reset` (sensível), só o Administrador nasce com ela, nas duas rotas. Ordem: 401 →
  404 genérica da empresa → 403 sem a chave → contato da empresa (senão 404 "Contato não encontrado") → escopo
  `filial`/`carteira` (e Bolsão) de `conversations.view`: quando as memórias saem, **todas** as conversas do
  contato precisam estar no escopo (a memória é do contato); quando ficam, só as resetadas. A leitura das opções,
  os 422 de escolha e o 404 de número (que revelam os números e o histórico do contato) também exigem todas as
  conversas do contato no escopo. Fora disso, o mesmo 404 "Contato não encontrado", sem reset parcial.
- **Por número** (regra pura em `utils/conversation-reset-scope.ts`, a mesma da leitura das opções e do reset).
  Corpo `{ numero?, apagarMemorias? }` (`conversationResetSchema`): `numero` = id do número, `"sem"` (conversas
  antigas sem número) ou `"todos"`.
  - Empresa com **um número cadastrado ou nenhum** (ativo ou desativado): o número nunca é pedido e, se vier, é
    ignorado; o reset alcança todas as conversas do contato. O mesmo vale quando o contato tem conversa em um
    número só (ou em nenhum), ou com `numero: "todos"`.
  - Empresa com mais de um número e o contato em dois ou mais, sem `numero`: 422 `WHATSAPP_NUMBER_REQUIRED` com os
    rótulos ("Escolha o número da conversa: Comercial (+55 …), Suporte ou todos os números."). As opções são só
    os números em que o contato tem conversa — inclusive desativado ("desativado"), removido ("Número removido") e
    "Conversas antigas sem número" — mais "Todos os números". `numero` (fora `"todos"`) sem conversa do contato:
    404 "Conversa do contato nesse número não encontrada", também na empresa com um número só (nunca vira reset
    total).
  - **Memórias** do Agente Atendente (do contato, valem em todos os números): saem sozinhas quando o reset deixa o
    contato sem histórico (≥ 1 mensagem) em outro número; se outro número continua com histórico, apagá-las é
    escolha da pessoa (`apagarMemorias`; ausente → 422 `MEMORY_CHOICE_REQUIRED`, nada apagado). Memórias apagadas
    num reset por número gravam `herancaDesde` nas conversas resetadas: o próximo atendimento ali não herda
    qualificação das sessões dos outros números (ver `sales-agent.md`). Mantidas, a herança segue como antes.
  - **Opções** (`GET`): `{ contato: { id, nome }, precisaNumero, numeros: [{ numero, rotulo, numeroExibicao,
    situacao, mensagens, apagaMemorias }], memorias: { quantidade } }` — "todos" só quando `precisaNumero`;
    `apagaMemorias` = resetar aquela opção leva as memórias junto sem perguntar (sempre, sem escolha de número);
    `quantidade: null` com o Engramind indisponível (a leitura não falha). Sem credencial do número. O assistente
    lê as opções antes de pedir a confirmação, pergunta o número e a escolha das memórias quando preciso, e o
    cartão de confirmação mostra o contato, o número legível, "Mensagens apagadas: N" e "Apagar também as
    memórias do contato: sim (M memórias)/não" — inclusive quando elas saem sozinhas —, sem ids.
- **O que apaga**, nas conversas resetadas: as mensagens, as pílulas (`conversation_events`), as sessões do Agente
  Atendente (`agent_sessions` dessas conversas; no reset total, todas as do contato — o próximo atendimento não
  herda apresentação, qualificação nem produtos), os arquivos de mídia da pasta da conversa
  (`companies/{id}/conversations/{conversa}/`) que as mensagens usavam e, quando saem, as memórias do agente
  sobre o contato no Engramind (excluídas de vez em todos os status, com as pendências do canal e o bloco em cache —
  ver `sales-agent.md`).
- **O que zera** nas conversas resetadas (que continuam existindo, porque cotações e propostas apontam para elas):
  responsável, Bolsão, reserva da campanha, agente, prévia e tipo da última mensagem, vez, não lidas, primeira
  resposta pendente e último envio. Na próxima mensagem do cliente valem a regra da carteira e a elegibilidade do
  agente, como numa conversa nova. As conversas dos outros números não mudam.
- **O que não muda**: a janela de 24 h (é a da Meta), o cadastro do cliente e do contato, opt-out e consentimento,
  leads, cotações, propostas (e os PDFs delas, que têm cópia no storage próprio), destinatários de campanha, as
  Memórias do vendedor, o consumo do plano e as tentativas de envio (`whatsapp_send_attempts`). Relatórios que
  contam mensagens ou sessões do agente deixam de contar as resetadas.
- **Ordem e falhas**: a regra do número e das memórias antes de qualquer escrita; o Engramind primeiro (quando as
  memórias saem) — fora do ar, 503 acionável e nada é apagado no Mongo; os arquivos por último, por melhor
  esforço (falha vai ao log e `arquivos: 0`). Tudo é idempotente: repetir devolve zeros.
- **Resposta**: `{ contatoId, numero, conversas, mensagens, eventos, sessoesAgente, memoriasApagadas, memorias,
  arquivos }` (`numero` = id, `"sem"` ou `"todos"`).
- **Auditoria**: entidade `Contato`, ação `EXCLUIR`, com as conversas, o `numero`, `memoriasApagadas` e as
  quantidades em `antes` e `depois: { operacao: "reset_atendimento" }` (com a origem `mcp`/`assistente`). Log Pino
  com `companyId`.
- **Tempo real**: `conversation-updated` na lista de cada conversa resetada, `conversation-reset` no canal dela (a
  linha do tempo aberta descarta o cache — `resetQueries` — em vez de mesclar por id) e, quando as memórias saem,
  o aviso das memórias do contato (`notifyContactMemories`).
- Um turno do agente em preparo no momento do reset é descartado na conferência antes do envio (a sessão não
  existe mais). Depois da exclusão das sessões a porta de memória do turno (`contactMemoryPort`) não grava, edita
  nem remove mais nada, e, quando as memórias saem, uma **2ª limpeza** delas roda em seguida, levando o que o
  turno gravou entre a 1ª limpeza e a exclusão das sessões (falha nessa 2ª limpeza vai ao log e não desfaz o reset).

## Contato não identificado

Criado pelo recebimento de mensagens em cada empresa que cadastrou o número, **sem filial** e sem responsável
(não há empresa nem filial de entrada, #12). `POST
/contacts/{contactId}/link` (`clients.edit`) com `{ clientId }` ou `{ novoCliente }` e
`converterEmLead?` (com `novoCliente`, cliente e vínculo são gravados na mesma transação: se outra pessoa
vinculou antes, responde 409 `ALREADY_LINKED` e o cliente não é cadastrado): preserva conversa e histórico; se o cliente já tem contato com o mesmo celular,
mescla (mensagens e pílulas migram para a conversa do contato existente); aplica a filial do
cliente; propaga `optOutEm`; pílula `vinculada`; AuditLog. O contato já entra no funil em
Prospecção pela primeira mensagem (lead sem cliente); no vínculo esse lead passa ao cliente ou é
mesclado no lead que ele já tinha, e "Vincular e converter em lead" o leva para Lead (ver
`modules/funnel.md`, "Vínculo"). A resposta traz `leadId` e `leadMesclado`. A conversa de contato
não identificado mostra o lead sem cliente dele (`leadId` por `contactId`).

## Regras da campanha no atendimento

Conversa que veio de campanha (a mensagem mais recente com `campanhaId`) mostra, abaixo do cabeçalho, o
aviso recolhível "Regras da campanha · código · nome · período" (`CampaignRulesBanner`, entrada e
abertura animadas). `GET /api/{slug}/conversations/{id}/campaign` (`conversations.view`; escopo da
conversa, fora dele 404; `services/conversation-campaign.ts`) devolve a campanha só enquanto ela vale (não
abortada e com a data fim do período a partir de hoje; campanha antiga sem período, até encerrar) — senão
`null`, e o aviso não aparece. Sem regras registradas também não aparece.

## Agente Atendente

Conversa sem responsável de lead em Prospecção/Lead pode ser atendida pelo Agente Atendente (detalhes em
`sales-agent.md`). No atendimento: `Conversation.agente` (`atendendo`/`passada`) vira o selo "Agente
atendendo"/"Passada pelo agente" na lista e no cabeçalho, e o chip **Com o agente** filtra
(`agente=atendendo|passadas|todas` na URL; `GET /api/{slug}/conversations?agente=`). Enquanto o agente
atende, a regra da carteira não roda (sem responsável e fora do Bolsão). Mensagens do agente têm
`autor: "agente"` (balão "Agente · {nome}", ícone próprio). Pílulas novas: `agente_inicio`,
`agente_passagem`, `agente_encerrado`, `agente_memoria`, `agente_devolvida`, `agente_cotacao`, `agente_robo` (ZC-69: "O agente
não respondeu: remetente automático (mensagem de botão ou lista | mensagem repetida | menu automático | reconhecido pela
IA)", uma por mensagem ignorada; a conversa fica como estava, sem carteira — ver `sales-agent.md`, "Mensagens de robô");
`agente_resumo` é o card
**Resumo do agente** (só para a equipe, expansível). Assumir, atribuir ou transferir encerra o
atendimento do agente; o responsável (ou quem tem `conversations.reply_others`, na conversa de outra
pessoa) pode **Devolver ao agente**: a conversa fica na hora com "Agente atendendo" (e no filtro
**Com o agente › Atendendo**), sem prazo e fora do Bolsão até o cliente escrever. O painel lateral
mostra as **Memórias do agente** (memórias registradas pelo agente) na mesma lista expansível das fichas (ZC-74, ver
`sales-agent.md`): com cliente vinculado, as de todos os contatos do cliente; sem vínculo, as do contato da conversa,
atualizadas em tempo real pelo canal da conversa.

## Consultar estoque

Com fonte de estoque na empresa e `stock.view`, o painel do cliente da conversa (`ClientSidePanel`)
mostra o botão **Consultar estoque** (`StockLookupDialog`): busca o produto por nome ou código (2+
letras) e mostra o disponível, a situação e a atualização na **filial do cliente** primeiro, depois
nas demais filiais, sem sair da conversa (`GET /api/{slug}/stock/lookup?busca=&clienteId=`). Ver
`stock.md`.

## Propostas e dados da fonte no painel do cliente

O painel do cliente da conversa (`ClientSidePanel`) tem o mesmo fluxo de propostas da ficha
completa, com os mesmos componentes: ordem **Etapa no funil → Cotações → Propostas → Contatos → …**.

- **Cotações** recebe `onPropose`: cada cotação aberta e com itens ganha **Gerar proposta**
  (`proposals.create`), que abre o assistente **Nova proposta** com ela.
- **Propostas** é a `ProposalsSection` da ficha (`proposals.md`): Nova proposta, versões com
  entrega e selos, PDF, Enviar/Reenviar, Gerar nova versão, resultado e desfazer; mesmas
  permissões, estado vazio, erro com tentar de novo, faixas 1/3/rolagem e lead perdido só leitura.
  Contato não identificado não mostra a seção.
- O assistente (`ProposalWizard`) abre por cima do painel (modal ou coluna). Fechar ou concluir
  volta para o painel aberto; fechar o painel ou trocar de cliente descarta o assistente.
- O destinatário do envio (Enviar/Reenviar e etapa Envio do assistente) já vem com o **contato da
  conversa** (`ConversationView` passa `contactId`); se ele não puder receber, vale a regra da ficha.
- Tempo real: com o painel aberto, `useLeadDocumentsRealtime(leadId, clientId)` ouve `lead-updated`
  e `lead-moved` **do lead aberto** nos canais da empresa do escopo e refaz cotações, propostas,
  destinatários e a ficha. Painel fechado ou sem lead não assina canal.
- **Painéis da fonte**: no fim do painel, depois de **Histórico**, entra a `ClientSourcePanels` da
  ficha (`clients.md`): **Crédito do cliente**, **Histórico de compras** e **Frota**, lidos na hora,
  com o aviso da situação da fonte acima. Só os painéis ligados em Configurações › Ficha do cliente,
  na ordem de lá, e para quem tem a permissão de cada um; erro afeta só o cartão. Empresa sem fonte
  ou com os painéis desligados não mostra nada no lugar (os antigos cartões "Em desenvolvimento"
  saíram). Contato não identificado não mostra os painéis.

## Painel do cliente ao lado da conversa

O conteúdo do painel (`client-panel/ClientPanelContent`) é um só, em dois formatos escolhidos por
`useClientPanelLayout` (tela `useMediaQuery("(min-width: 1024px)")` + largura da área do atendimento
`useElementWidth`):

- **Coluna** (`client-panel/ClientDockedPanel`), com tela ≥1024px **e** área que comporta as duas
  mínimas (conversa 420px + painel 320px; `utils/client-panel-width.ts`): clicar no nome do contato
  ou no ícone de painel do `ChatHeader` recolhe a lista de conversas e filtros para a esquerda
  (largura animada com Framer Motion; a lista fica montada, `inert` e `aria-hidden`, preservando
  rolagem e filtros), a conversa ocupa o espaço livre e o painel abre à direita, com rolagem só no
  conteúdo. O compositor continua visível e utilizável. O **X** do painel (ou o ícone do cabeçalho,
  que alterna) fecha e restaura as duas colunas, devolvendo o foco ao ícone. Com o painel aberto, o
  nome do contato só leva o foco ao título do painel. A coluna não fecha com Esc (os diálogos dela
  propagam a tecla). A barra de atribuição em lote some enquanto a lista está recolhida (a seleção
  fica guardada).
- **Largura arrastável**: a borda esquerda do painel é um divisor (`ColumnResizeHandle` +
  `useResizeHandle`, `role="separator"`). Arrastar (mouse, toque, caneta) para a esquerda alarga o
  painel e estreita a conversa; limites: painel ≥320px e conversa ≥420px (máximo do painel = área −
  420). Teclado: setas ±16px (Shift ±64px), Home = máxima, End = mínima. Duplo clique volta à largura
  inicial (380px; 440px com tela ≥1280px). A largura **não é guardada**: vale enquanto o painel está
  aberto (inclusive ao trocar de conversa) e volta à inicial ao fechar; redimensionar a janela a
  reajusta aos limites. Arrastando, a largura acompanha o cursor sem animação.
- **Cabeçalhos alinhados**: o cabeçalho da conversa e o do painel usam a mesma altura
  (`CHAT_HEADER_HEIGHT`, `h-16`, em `components/chat-layout.ts`), o mesmo fundo (`bg-wa-panel`) e a
  mesma borda inferior; o do painel fica fixo fora da área com rolagem.
- **Modal** (`ClientSidePanel`, `Sheet`) por cima da conversa abaixo de 1024px ou quando a área não
  comporta as duas mínimas (ex.: 1024px com o menu do app aberto).
- Estado na URL: `?conversa={id}&painel=cliente` (omitido quando fechado). Recarregar mantém o
  painel; `painel=cliente` sem conversa é ignorado; trocar de conversa mantém o painel (agora com o
  novo cliente); voltar à lista ou perder o acesso à conversa limpa os dois parâmetros.
- Enquanto a largura é desconhecida (hidratação), nenhum dos formatos aparece, para o modal não
  piscar antes da coluna.
- A lista só recolhe com a conversa aberta de fato (`ConversationView` avisa por `onReadyChange`):
  carregando ou em erro (ex.: link com `painel=cliente` para conversa inexistente ou sem acesso), a
  lista continua visível e utilizável, para a pessoa nunca ficar sem saída.
- Sem permissão nova: as seções mantêm as permissões delas.

## Horário comercial, SLA e filas

`business-time.ts`: seg–sex 08–18, `America/Sao_Paulo` (UTC−3 fixo), sem feriados. `nextBusinessStart` e
`describeBusinessStart` dão o próximo início do expediente ("amanhã"/"na segunda" a partir das "8h") —
usados na mensagem de passagem do agente.
`queues.ts`: `sla_estourado` (60 min comerciais em conversa assumida; tempo sem responsável não
conta), `sem_responsavel_aguardando`, `janela_expirando` (≤ 2 h), `aguardando_resposta`,
`janela_fechada_cotacao`, `abandonada` (vez nossa > 2 dias úteis), `parada` (≥ 3 dias corridos sem
mensagem, exceto abandonadas). `mostUrgent` ordena "Próximas ações" nessa prioridade.

## Tempo real

Servidor publica `message-created`/`message-status` no canal da conversa e
`conversation-updated`/`conversation-taken`/`conversation-released` nos canais de lista (sem
filial → só `-all`), com payload mínimo `{ conversationId, responsavelId, bolsao }` (+ `automatica`
na atribuição pela regra). A lista invalida também o contador do Bolsão, então a conversa assumida
some do Bolsão para todos. Atribuir/transferir publica `conversation-taken` (listas e conversa) e
`conversation-assigned` só nos canais `private-user-{id}` de quem recebe e de quem perde a conversa
(`{ companyId, conversationId, acao, deUserId, deNome, paraUserId, paraNome, porUserId, porNome,
contatoNome }`); `useConversationAssignmentNotifications`, montado no `CompanyShell` (qualquer tela
da empresa aberta, só eventos dessa empresa), mostra "Carlos transferiu a conversa com X para você"
(ou "atribuiu") com a ação "Abrir" e, para quem perdeu, "Carlos transferiu a conversa com X para
Bruno". O cliente assina em hooks da feature, mescla mensagens por id (sem duplicar
ao reconectar) e faz polling de 30 s sem Pusher.

## Testes

`__tests__/features/conversations/{reply-others,sender-profile,conversation-transfer,assign-ui,bolsao-rule,seller-eligibility,conversation-assignment,bolsao-take,bolsao-migration,bolsao-ui,opt-out,business-time,composer-guards,ConversationView,media-rules,optimistic,send-media,MessageBubbleMedia}.test.*`,
`__tests__/features/whatsapp/outbound.test.ts`, `__tests__/app/api/conversations.test.ts`.

## Contexto do anúncio no balão (ZC-93)

O balão mostra só o título e o tipo ("Veio de um anúncio", "Veio de uma publicação" ou origem não confirmada), sem link. `message-dto.ts` remove o identificador do clique e as URLs, também das mensagens antigas. Ver `marketing.md`.
