# Feature Specification: CRM Multiempresa de Marketing e Campanhas

**Feature Branch**: `001-crm-multiempresa`

**Created**: 2026-09-25

**Status**: Draft

**Input**: User description: "Esse projeto será um CRM para múltiplas empresas, com múltiplas
filiais. Podemos seguir a mesma ideia do smartdesk que vincula usuários a filiais. Nesse caso,
criaremos filiais dentro de empresas e vincularemos usuários a empresas e filiais (se tiver, se
quiser). Teremos um dashboard como tela inicial, teremos um funil que será um kanban interativo.
Aqui a experiência do usuário deve ser a prioridade absoluta. Esse kanban deve ser animado e
conterá colunas de prospecção, lead, venda quente e convertidos. Teremos também uma página de
atendimento onde reproduziremos uma interface idêntica à do WhatsApp, onde os usuários poderão
conversar com os clientes. Teremos uma página de campanhas onde os usuários poderão criar
campanhas (vinculando a templates do META já existentes, ou criar novo template ali) entre outras
coisas. E uma página ofertas que terá dados vindos de outro produto. Use o ./references/prototipo
para entender mais a fundo a ideia do negócio e o que deverá conter em cada página, suas regras e
definições."

## Visão geral

O CRM é um **multiplicador de CRM**: cada **empresa** cadastrada tem o seu próprio CRM de
marketing e vendas B2B via WhatsApp, com identidade visual própria, acessado pela URL através do
identificador da empresa (slug). Cada empresa tem **filiais**; usuários são vinculados às empresas
que acessam e, opcionalmente, a filiais dessas empresas.

O ciclo de negócio (herdado do protótipo da PO) é: a empresa dispara uma **campanha** de WhatsApp
com uma **oferta** para um público de **clientes** → quem recebe entra no **funil** em
Prospecção → quem responde vira **Lead** → quem demonstra interesse concreto (necessidade,
quantidade ou pedido de preço) vira **Venda quente**, com cotação → o vendedor marca **Convertido** quando a
venda se concretiza. O **atendimento** é a conversa com o cliente, e o **dashboard** mostra a
cada papel o que exige ação e os resultados.

O CRM é **genérico para vendas B2B**: a primeira empresa é uma revenda de pneus, mas nenhuma regra,
campo ou filtro depende de um segmento específico. O atendimento é **exclusivamente humano** neste
escopo.

## Clarifications

### Session 2026-09-25

- Q: Atendimento automático por robô e sugestão de resposta por IA entram neste escopo? → A: Não;
  somente atendimento humano. Robô, escalação automática, retomada e sugestão por IA ficam para
  uma especificação futura.
- Q: De qual produto vêm as ofertas? → A: Do sistema Linx DMS. A integração com o Linx DMS não faz parte
  deste escopo.
- Q: O domínio do cliente é específico de pneus ou genérico? → A: Genérico para vendas B2B;
  pneus é apenas a primeira empresa.
- Q: Como os clientes e contatos da empresa entram no CRM neste escopo? → A: Cadastro manual mais
  importação de planilha (clientes e contatos) com prévia, erros por linha e atualização pelo
  documento; o fluxo de importação segue a experiência da importação de fretes do Smart Desk.
- Q: Como uma cotação é criada e o que ela contém? → A: Só com itens das ofertas ativas (origem
  Linx DMS) da empresa.
- Q: Com que rapidez mensagens novas e mudanças feitas por colegas devem aparecer em telas
  abertas? → A: Tempo real: mensagens, status de entrega, não lidas e cards do funil atualizam
  sozinhos em até 3 segundos (o serviço de tempo real escolhido pelo usuário é o Pusher).
- Q: Como a meta de vendas é definida? → A: Sem meta neste escopo; barra e curva de meta aparecem
  como "Em desenvolvimento" na interface.
- Q: O que acontece quando um número que não é contato de nenhuma empresa manda mensagem? → A: Não
  é descartado: a conversa cai no atendimento normalmente, como contato não identificado, sem
  responsável, e pode ser vinculada a um cliente existente ou a um cliente novo.
- Q: Cada empresa terá o seu número de WhatsApp? → A: Não neste escopo. O orquestrador usa um único
  número; tudo que envolve múltiplos números (número por empresa, escolha de número na campanha)
  aparece como "Em desenvolvimento" até o orquestrador evoluir.
- Q: Como funciona o escopo de dados dos cargos? → A: Escopos generalizados: o mecanismo de
  permissões aceita vários escopos (dimensões) definidos pela aplicação; no CRM, filial e carteira
  (responsável). Um cargo pode restringir um ou mais escopos, e cada recurso declara quais escopos
  se aplicam a ele.
- Q: O mecanismo de permissões é parte deste escopo? → A: Sim. É a biblioteca `@nandobfer/perfix`,
  um repositório próprio na organização Zaturno-Projetos do GitHub, importada pelo CRM.
- Q: Quais dados de crédito e histórico de compras o CRM guarda sem ERP? → A: Nenhum neste escopo;
  aparecem como "Em desenvolvimento", o card não mostra crédito e o filtro de crédito da campanha
  sai do escopo.
- Q: A tela de Integrações (recurso que não existe no protótipo) é global ou por empresa? → A:
  Global, copiada sem diferença de comportamento da tela de Integrações do Smart Desk
  (`/administracao/integracoes`), com os mesmos adaptadores (orquestrador WhatsApp, tempo real,
  armazenamento de arquivos, e-mail); Linx DMS e Agentes aparecem como "Em desenvolvimento".
- Q: A integração de rotinas agendadas (Crons) e o agendador interno entram? → A: Sim, iguais aos
  do Smart Desk, nos dois modos de execução (servidor contínuo e plataforma serverless com
  disparo a cada minuto). Disparo e agendamento de campanhas continuam no orquestrador.
- Q: O CRM publica a documentação da própria API pública, como a "Smart Desk API"? → A: Sim,
  como a integração "API do CRM", documentando os endpoints públicos por token (hoje, o endpoint
  chamado pelo orquestrador), sem endpoint de exportação.
- Q: As Integrações entram nesta especificação ou em uma separada? → A: Nesta, como US8.

### Session 2026-09-26

- Q: O que cria um lead no funil? → A: Apenas o disparo de campanha. Cadastro, importação e vínculo
  de contato não identificado criam o cliente, mas não o lead. Como o disparo depende da evolução
  do orquestrador, a entrada no funil aparece como "Em desenvolvimento" com texto informativo.
- Q: Criação e listagem de templates, status entregue/lida, disparo/pausa/aborto, indicador
  "digitando" e métricas de disparo entram? → A: As telas são construídas; as capacidades dependem
  da evolução do orquestrador e aparecem como "Em desenvolvimento" até lá, sem simulação.
- Q: De quem é a conta de WhatsApp dos templates? → A: Da empresa. As contas serão cadastradas no
  orquestrador (capacidade ainda não desenvolvida).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Acessar o CRM da empresa com a sua identidade (Priority: P1)

Um usuário autenticado acessa o endereço do CRM de uma empresa (`/<slug-da-empresa>`) e cai no
dashboard daquela empresa, com logo e cores dela. Um administrador cadastra empresas, filiais e
usuários, vinculando cada usuário às empresas que ele acessa e, opcionalmente, a filiais. Quem
acessa várias empresas troca de uma para outra apenas navegando para outro endereço.

**Why this priority**: é a base de tudo: sem empresa resolvida pela URL, isolamento de dados e
vínculo usuário × empresa × filial, nenhuma outra tela pode existir com segurança.

**Independent Test**: cadastrar duas empresas com cores diferentes, um usuário com acesso a só uma
delas, e verificar que ele vê a identidade correta na sua empresa e a página 404 genérica na outra.

**Acceptance Scenarios**:

1. **Given** um usuário vinculado à empresa "A", **When** ele acessa `/a`, **Then** vê o dashboard
   da empresa A com logo e cores cadastradas para A.
2. **Given** o mesmo usuário, **When** acessa `/b` (empresa existente sem vínculo) ou `/xyz`
   (inexistente), **Then** vê a mesma página 404 genérica, sem indicação de que a empresa existe.
3. **Given** um usuário vinculado às empresas A e B, **When** usa o seletor de empresas, **Then** é
   levado a `/b` sem novo login e sem perder a sessão.
4. **Given** um administrador, **When** cadastra uma filial na empresa A e vincula um usuário a
   ela, **Then** o usuário passa a ter o seu escopo de dados restrito conforme o cargo (ver US7).
5. **Given** uma empresa inativada, **When** qualquer usuário não administrador acessa seu slug,
   **Then** vê a página 404 genérica.

---

### User Story 2 - Trabalhar o funil em um kanban animado (Priority: P1)

O vendedor abre o Funil e vê seus clientes em quatro colunas — Prospecção, Lead, Venda quente e
Convertido — em cards enxutos. Ele arrasta um card entre colunas com animação fluida e resposta
imediata, filtra e busca clientes, atribui responsáveis (individualmente, em lote ou por rodízio),
abre a conversa do cliente ou a ficha completa do cliente.

**Why this priority**: o funil é onde o vendedor decide o que fazer com cada cliente; o usuário
pediu que a experiência dele seja a prioridade absoluta.

**Independent Test**: com leads em várias etapas (carregados como dados de teste, já que a entrada
no funil depende do disparo de campanha), mover cards entre colunas, filtrar, atribuir em lote e
abrir a ficha, verificando animações, contagens e totais por coluna; sem leads, verificar o
estado vazio com o aviso "Em desenvolvimento".

**Acceptance Scenarios**:

1. **Given** um card em Lead, **When** o vendedor o arrasta para Venda quente, **Then** o card
   acompanha o cursor, as demais cartas abrem espaço com animação, o card assenta na nova coluna
   imediatamente e a contagem e o total "Em cotação" das duas colunas se atualizam.
2. **Given** que a gravação da mudança falhe, **When** o servidor recusa, **Then** o card volta à
   coluna original com animação e o usuário recebe mensagem de erro em pt-BR.
3. **Given** um card em Venda quente com cotação, **When** é movido de volta para Lead, **Then** o
   valor de cotação deixa de aparecer no card e no total da coluna.
4. **Given** três cards selecionados, **When** o gerente escolhe um vendedor na barra de lote e
   confirma, **Then** os três passam ao vendedor, a seleção é limpa e um aviso confirma a mudança.
5. **Given** leads sem responsável, **When** o gerente aplica o rodízio, **Then** o sistema informa
   antes quantos serão atribuídos, só preenche os sem responsável e nunca troca um existente.
6. **Given** um cliente que pediu opt-out ou foi perdido, **When** o vendedor abre o painel
   "Perdidos / opt-out", **Then** vê o cliente ali, fora das colunas ativas, com o motivo.
7. **Given** um vendedor, **When** abre o funil, **Then** vê apenas os clientes da sua carteira e os
   sem responsável das suas filiais.
8. **Given** uma empresa sem campanhas disparadas, **When** o usuário abre o funil, **Then** vê o
   estado vazio explicando que leads entram pelo disparo de campanha, marcado "Em
   desenvolvimento", sem dados simulados.

---

### User Story 3 - Conversar com o cliente em uma interface idêntica à do WhatsApp (Priority: P1)

O vendedor abre o Atendimento e encontra a lista de conversas à esquerda e a conversa aberta à
direita, com a aparência do WhatsApp (balões, checks de entrega, divisores de data, fundo
característico). Ele assume a conversa, responde, envia template aprovado quando a janela de 24h
está fechada, e consulta os dados do cliente num painel lateral.

**Why this priority**: o atendimento é onde a venda acontece; sem ele, campanhas e funil não geram
resultado.

**Independent Test**: com conversas em estados diferentes (janela aberta, expirada, contato novo,
opt-out, assumida por outro), verificar que o compositor permite ou bloqueia o envio corretamente
e que as mensagens enviadas mostram a evolução de status.

**Acceptance Scenarios**:

1. **Given** uma conversa com janela de 24h aberta e assumida pelo vendedor, **When** ele envia uma
   mensagem, **Then** o balão aparece imediatamente com relógio, e evolui para ✓ quando o canal
   confirma o envio; em falha, mostra "!" vermelho com opção de reenviar. ✓✓ (entregue) e ✓✓ azul
   (lida) dependem da evolução do orquestrador e não são simulados.
2. **Given** uma conversa com a janela de 24h expirada, **When** o vendedor tenta responder,
   **Then** o campo livre fica bloqueado com a explicação e o botão "Escolher template" abre só
   templates aprovados (enquanto a listagem de templates não existir no orquestrador, o seletor
   mostra "Em desenvolvimento").
3. **Given** um contato novo (nunca houve conversa), **When** o vendedor abre a conversa, **Then** a
   primeira mensagem só pode ser um template aprovado.
4. **Given** uma conversa assumida por outro vendedor, **When** o vendedor tenta responder, **Then**
   o envio fica bloqueado com o nome de quem está atendendo.
5. **Given** um cliente em opt-out, **When** qualquer usuário abre a conversa, **Then** o envio fica
   bloqueado com a explicação.
6. **Given** o cliente escreve uma palavra de opt-out ("sair", "pare", "descadastrar"…), **When** a
   mensagem chega, **Then** o cliente é descadastrado, recebe confirmação, a conversa registra o
   evento e o lead vai para Opt-out no funil.
7. **Given** um vendedor, **When** acessa uma conversa fora do seu escopo pelo endereço direto,
   **Then** a conversa não é exibida.

---

### User Story 4 - Criar, aprovar e disparar campanhas (Priority: P2)

O usuário cria uma campanha em etapas — segmento (filiais, filtros de público), oferta, template
do WhatsApp, agenda e confirmação — vendo em tempo real o público estimado, os motivos de exclusão,
a cadência prevista e o custo estimado. A campanha passa por aprovação de outra pessoa antes do
disparo e pode ser abortada durante o disparo.

**Why this priority**: campanhas alimentam o funil e o atendimento, mas dependem de capacidades
externas (disparo em lote, agendamento e gestão de templates no orquestrador de mensagens).

**Independent Test**: criar uma campanha em rascunho, submeter, aprovar com outro usuário e
verificar público, régua de exclusão, cadência e custo exibidos na revisão.

**Acceptance Scenarios**:

1. **Given** um usuário com permissão de criar campanha, **When** conclui o assistente com uma
   oferta ativa, **Then** pode salvar como rascunho ou submeter para aprovação; enquanto a
   listagem de templates não existir no orquestrador, a etapa WhatsApp mostra "Em
   desenvolvimento" e não bloqueia salvar, submeter nem aprovar.
2. **Given** uma campanha submetida por um usuário, **When** o mesmo usuário tenta aprová-la,
   **Then** a aprovação é bloqueada com a explicação "Quem submeteu não aprova a própria campanha".
3. **Given** um aprovador, **When** devolve a campanha, **Then** precisa informar observação de ao
   menos 5 caracteres e a campanha volta a rascunho exibindo a observação.
4. **Given** filtros de segmento, **When** o usuário os altera, **Then** o público estimado (em
   contatos e clientes) e a régua de exclusão se atualizam, cada cliente contado só no primeiro
   motivo que o exclui; clientes em opt-out são sempre excluídos.
5. **Given** uma campanha em disparo, **When** um usuário com permissão aborta digitando
   "ABORTAR", **Then** o disparo é interrompido, o sistema mostra quantas mensagens já saíram e
   quantas foram canceladas. *(Depende do orquestrador: até lá, iniciar, pausar, retomar e abortar
   aparecem desabilitados com "Em desenvolvimento".)*
6. **Given** a etapa de template, **When** o usuário escolhe um template aprovado, **Then** vê a
   prévia em balão de WhatsApp e preenche as variáveis de campanha; templates pendentes ou
   rejeitados aparecem desabilitados com o status. *(Depende do orquestrador: até lá, "Em
   desenvolvimento".)*
7. **Given** o usuário quer um texto novo, **When** cria um template na própria tela, **Then** o
   template é enviado para aprovação da Meta e aparece como pendente até ser aprovado; não pode
   ser usado em disparo antes disso. *(A tela de criação é construída; o envio para aprovação
   depende do orquestrador e mostra "Em desenvolvimento" até lá.)*

---

### User Story 5 - Ver no dashboard o que exige ação e os resultados (Priority: P2)

Ao entrar no CRM da empresa, cada usuário vê um dashboard adequado ao seu papel: o vendedor vê
"Meu dia" (filas de ação priorizadas) e "Meus resultados"; o gerente vê "Time", "Resultados" e
"Campanhas"; a diretoria vê "Resultados", "Base" e "Campanhas". Todos filtram por período,
campanha e (quem alcança mais de uma) filial.

**Why this priority**: é a tela inicial e orienta o trabalho do dia, mas depende dos dados de
funil, atendimento e campanhas para ter conteúdo.

**Independent Test**: com dados de funil, conversas e campanhas, entrar com cada papel e conferir
abas, filas, números e comparações com o período anterior.

**Acceptance Scenarios**:

1. **Given** um vendedor com conversas com janela expirando e com SLA estourado, **When** abre "Meu dia",
   **Then** vê as filas com contagem, as críticas destacadas, e a lista "Próximas ações" com cada
   conversa uma única vez pelo motivo mais urgente.
2. **Given** um gerente, **When** abre "Time", **Then** vê a tabela de atendimento por vendedor em
   ordem alfabética, com filial, sem ranking e sem cor de "pior", e pode atribuir um lead sem
   responsável sem sair da tela.
3. **Given** a diretoria, **When** abre "Resultados", **Then** vê comparativos por filial/regional
   contados em clientes do funil e nenhum nome ou documento de cliente.
4. **Given** um período sem dados, **When** a aba carrega, **Then** exibe estado vazio explicando o
   recorte e sugerindo ampliar o período; se uma aba falhar, as outras continuam disponíveis.
5. **Given** o usuário escolheu uma aba, **When** volta ao dashboard em outra sessão, **Then** a
   última aba escolhida é reaberta.

---

### User Story 6 - Consultar ofertas vindas do Linx DMS (Priority: P3)

O usuário consulta as ofertas vigentes da empresa, cuja origem é o sistema Linx DMS, filtra por tipo,
status e vigência, copia o texto de apresentação para o WhatsApp e inicia uma campanha a partir de
uma oferta ativa. A sincronização automática com o Linx DMS não faz parte deste escopo: até ela
existir, um administrador carrega as ofertas da empresa por importação de arquivo, no mesmo
formato que a integração usará.

**Why this priority**: ofertas são insumo das campanhas, mas são somente leitura para os usuários
e sua criação acontece no Linx DMS.

**Independent Test**: importar ofertas em status diferentes, filtrar, abrir detalhes e iniciar uma
campanha a partir de uma oferta ativa.

**Acceptance Scenarios**:

1. **Given** ofertas ativas, pausadas e encerradas, **When** o usuário filtra por "Ativas", **Then**
   vê só as ativas, com tipo, vigência, filiais e detalhe específico do tipo.
2. **Given** uma oferta ativa, **When** o usuário clica em "Criar campanha", **Then** o assistente
   de campanha abre com essa oferta pré-selecionada.
3. **Given** uma oferta em rascunho ou pausada, **When** exibida, **Then** não oferece "Criar
   campanha" e explica que a ativação é feita no Linx DMS.
4. **Given** um arquivo de importação com linhas inválidas, **When** o administrador importa,
   **Then** vê uma prévia com os erros por linha e nada é gravado até confirmar apenas as válidas.
5. **Given** uma empresa sem ofertas carregadas, **When** o usuário abre Ofertas, **Then** vê estado
   vazio explicando que as ofertas vêm do Linx DMS e a data da última carga, quando houver.

---

### User Story 7 - Administrar cargos, permissões e escopos de dados (Priority: P3)

O administrador define cargos com permissões a partir de um catálogo, atribui cargos aos usuários
e define quais escopos de dados o cargo restringe — filial (apenas as filiais vinculadas ao
usuário na empresa) e carteira (apenas os itens de que o usuário é responsável, mais os sem
responsável). Os cargos valem da mesma forma em todas as empresas que o usuário acessa.

**Why this priority**: os cargos iniciais (vendedor, gerente, diretoria, administrador) atendem o
lançamento; a gestão fina de cargos pode vir depois.

**Independent Test**: criar um cargo com um subconjunto de permissões e restrições de filial e de
carteira, atribuí-lo a um usuário e verificar telas, ações e dados visíveis.

**Acceptance Scenarios**:

1. **Given** um usuário com dois cargos ativos, **When** acessa o CRM, **Then** tem a união das
   permissões dos dois.
2. **Given** um cargo com restrição por filial, **When** o usuário acessa o funil, o atendimento
   ou o dashboard, **Then** vê apenas dados das filiais às quais está vinculado naquela empresa.
2a. **Given** um cargo que restringe filial e carteira, **When** o usuário acessa o funil ou o
   atendimento, **Then** vê apenas os itens das suas filiais dos quais é responsável ou que estão
   sem responsável (os dois escopos se somam como restrição, nunca ampliam).
2b. **Given** um usuário com dois cargos, um que restringe a carteira e outro que não restringe,
   **When** acessa o funil, **Then** a restrição prevalece (restrição vence), como no Smart Desk.
3. **Given** um usuário sem uma permissão, **When** tenta executar a ação por qualquer caminho,
   **Then** a ação é recusada, mesmo que o botão não esteja visível.
4. **Given** um cargo desativado, **When** o usuário acessa, **Then** as permissões desse cargo não
   valem mais, mas o vínculo continua visível para auditoria.

---

### User Story 8 - Administrar integrações, rotinas e documentação de APIs (Priority: P2)

O administrador abre a tela global de Integrações, fora do CRM de qualquer empresa, vê o status
de cada integração usada pelo CRM, edita sua configuração sem nova publicação do sistema,
guarda segredos de forma protegida, testa a conexão, acompanha logs de diagnóstico em tempo real,
explora a documentação da API do sistema integrado e administra as rotinas agendadas. A tela e
seu comportamento são idênticos aos da tela de Integrações do Smart Desk; este é o único recurso
desta especificação que não vem do protótipo.

**Why this priority**: atendimento, campanhas, tempo real e logos dependem de integrações
configuradas e verificáveis; sem esta tela, cada mudança de credencial exige nova publicação e o
diagnóstico de falhas fica cego.

**Independent Test**: com um usuário administrador, abrir Integrações, alterar a configuração do
serviço de e-mail, definir um segredo, testar a conexão, ligar o modo debug, ver os logs chegarem
sozinhos, explorar a documentação da API do orquestrador e executar manualmente uma rotina.

**Acceptance Scenarios**:

1. **Given** um usuário com permissão de ver integrações, **When** abre Integrações, **Then** vê
   apenas as integrações que pode ver, cada uma com status (cor, mensagem, latência e horário da
   última verificação), nome, descrição e ambiente, e as ações Testar conexão, Debug e Editar.
2. **Given** uma integração, **When** o usuário clica em Testar conexão, **Then** um terminal mostra
   cada etapa do teste à medida que acontece, com cores por nível, e o resultado vira o status
   exibido na listagem para todos os usuários com a tela aberta.
3. **Given** a página de uma integração, **When** o usuário com permissão de edição altera campos e
   salva, **Then** a nova configuração passa a valer sem nova publicação, a alteração é auditada
   e Desfazer/Salvar voltam a ficar desabilitados.
4. **Given** um campo secreto já configurado, **When** o usuário abre a integração, **Then** vê
   apenas "Configurado" e as ações Substituir, Limpar e Desfazer; o valor nunca é exibido nem
   devolvido pelo sistema.
5. **Given** o modo debug ligado, **When** a integração é usada, **Then** o painel de Logs recebe os
   eventos em tempo real com segredos mascarados e permite buscar, navegar entre ocorrências,
   maximizar, atualizar e testar a conexão no próprio terminal.
6. **Given** uma integração com endereço de documentação OpenAPI salvo, **When** o usuário com
   permissão de explorar clica em Explorar, **Then** vê as operações agrupadas, preenche
   parâmetros e corpo gerados a partir da documentação e executa a chamada com as credenciais da
   integração montadas pelo servidor; operações que alteram dados pedem confirmação e são
   auditadas.
7. **Given** a integração de rotinas, **When** o usuário edita a agenda de uma rotina e salva,
   **Then** a próxima execução é recalculada na hora, no horário de Brasília, e a rotina executa
   uma única vez por horário, qualquer que seja o número de instâncias ou o modo de execução.
8. **Given** uma rotina salva, **When** o usuário com permissão de executar clica em Executar agora e
   confirma, **Then** a versão salva executa imediatamente sem alterar a próxima execução
   agendada, e o resultado é registrado e auditado.
9. **Given** as integrações Linx DMS e Agentes, **When** o usuário abre Integrações, **Then** elas
   aparecem como "Em desenvolvimento", sem status simulado nem controles que pareçam funcionar.
10. **Given** a integração "API do CRM", **When** um terceiro acessa o endereço público da
    documentação, **Then** vê a especificação de todos os endpoints públicos por token do CRM,
    sempre atualizada com a versão do sistema.
11. **Given** um usuário sem permissão de integrações, **When** tenta abrir a tela ou chamar suas
    ações por qualquer caminho, **Then** o acesso é recusado.

---

### Edge Cases

- Usuário com restrição por filial, mas sem nenhuma filial vinculada naquela empresa: não vê dados
  de negócio da empresa (escopo vazio, nunca global) e recebe orientação para pedir vínculo.
- Recurso que não declara um escopo (ex.: ofertas não têm carteira): a restrição desse escopo não
  se aplica a ele; escopo desconhecido pelo recurso nunca amplia nem esvazia o acesso.
- Mensagem de número que não é contato de nenhuma empresa: abre conversa de contato não
  identificado na empresa de entrada, sem responsável; o atendente vê o número e o nome de
  exibição do WhatsApp e pode vincular a um cliente existente ou cadastrar um novo.
- Contato não identificado sem filial: aparece apenas para quem não tem restrição de filial, até
  ser vinculado a um cliente (que define a filial).
- Número que é contato em mais de uma empresa: a mensagem vai para a empresa que falou por último
  com ele; a escolha fica registrada.
- Usuário sem restrição por filial: vê todas as filiais da empresa, inclusive as criadas depois.
- Empresa sem filiais: o escopo por filial não se aplica; filtros de filial não aparecem.
- Slug alterado: o endereço antigo passa a responder 404 genérica (sem redirecionamento que
  revele a empresa).
- Dois usuários movem o mesmo card ao mesmo tempo: prevalece a última gravação e o card do outro
  usuário se reposiciona com animação ao receber a atualização em tempo real.
- Conexão de tempo real interrompida: a tela avisa discretamente, continua funcionando e, ao
  reconectar, busca o que mudou sem duplicar mensagens nem cards.
- Card arrastado para o painel de Perdidos/opt-out: não é aceito; perda e opt-out têm fluxos
  próprios.
- Janela de 24h expira enquanto o vendedor digita: o envio é recusado, o texto digitado é
  preservado e o botão de template é oferecido.
- Mensagem enviada sem confirmação do canal: permanece "enviando" e, após tempo-limite, vira falha
  com opção de reenviar, sem duplicar.
- Cliente responde depois do encerramento da campanha: continua rastreado à campanha de origem e
  recebe a marca "Campanha encerrada".
- Frase ambígua ("não tenho interesse") dentro de negociação de preço: não é tratada como opt-out.
- Público de campanha vazio ou com menos de 5 clientes: a campanha mostra alerta e o público
  vazio impede a submissão.
- Nenhuma oferta ativa: a campanha não pode ser submetida e a tela explica o motivo.
- Nenhuma oferta ativa para a filial do cliente: o vendedor não consegue criar cotação e a tela
  explica o motivo; o lead pode ser movido para Venda quente manualmente, sem valor em cotação.
- Oferta encerrada ou pausada depois da cotação: a cotação existente mantém itens e preços
  congelados e mostra a situação atual da oferta; novos itens dessa oferta não podem ser
  adicionados.
- Planilha de clientes com o mesmo documento repetido, filial inexistente ou documento inválido:
  as linhas aparecem como erro na prévia com o motivo e nada é gravado até a confirmação; a
  confirmação grava apenas as linhas válidas.
- Importação que tenta alterar cliente em opt-out: os dados cadastrais são atualizados, mas o
  opt-out nunca é desfeito pela importação.
- Contato sem celular válido para WhatsApp: fica fora do público com o motivo "sem número de
  WhatsApp válido".
- Conversa devolvida sem outro responsável: volta a ficar "Sem responsável" e aparece para quem
  pode pegar conversas daquela filial.
- Dados vindos de sistemas externos (ofertas) ausentes: nunca são tratados como zero ou
  liberação; a tela diz o que a fonte não informa.
- Logo ou cores da empresa ausentes ou com contraste insuficiente: aplica-se a identidade neutra
  padrão garantindo legibilidade.
- Chave de proteção de segredos ausente: gravar segredo é recusado com mensagem que orienta a
  configurá-la; segredo que não pode mais ser lido (chave trocada) é sinalizado na tela e o valor
  de ambiente, se houver, passa a valer.
- Banco de configurações indisponível: as integrações continuam com os valores de ambiente, sem
  derrubar o serviço.
- Segredo limpo pela tela: não volta a valer o valor de ambiente.
- Instância que cai no meio de um teste de conexão: o status deixa de mostrar "verificando" após o
  tempo-limite do teste.
- Resultado de verificação mais antigo que o exibido: é ignorado.
- Rotina já em execução (agendada ou manual, em qualquer instância): Executar agora é recusado com
  "já está em execução"; rotina nova ou com alterações não salvas não pode ser executada.
- Falha de uma rotina: não é repetida no minuto seguinte; o erro fica registrado na rotina.
- Agenda mensal no dia 31: executa no último dia dos meses mais curtos.
- Documentação que não é OpenAPI 3.x em JSON (Swagger 2.0, YAML, página sem especificação): o
  explorador recusa com mensagem pt-BR.
- Integração sem adaptador de credenciais no explorador: as chamadas saem sem credenciais e a tela
  avisa.
- Resposta do explorador acima do limite: é truncada com aviso; credenciais ecoadas na resposta
  são mascaradas.
- Serviço de tempo real não configurado: a tela de Integrações continua funcionando com
  atualização periódica e indica "Sem tempo real".

## Requirements *(mandatory)*

### Functional Requirements

#### Empresas, filiais, usuários e acesso

- **FR-001**: O sistema MUST permitir cadastrar empresas com nome, slug único, logo, cores de
  marca e situação (ativa/inativa).
- **FR-002**: O sistema MUST resolver a empresa pelo slug da URL em toda página e ação de negócio
  e MUST responder com a mesma página 404 genérica para slug inexistente, empresa inativa ou
  usuário sem acesso.
- **FR-003**: O sistema MUST aplicar o logo e as cores da empresa resolvida em toda a interface
  do CRM daquela empresa, sem cores de marca fixas.
- **FR-004**: O sistema MUST permitir cadastrar filiais dentro de cada empresa, com nome, código,
  cidade, UF e situação.
- **FR-005**: O sistema MUST permitir vincular um usuário a uma ou mais empresas e, opcionalmente,
  a uma ou mais filiais de cada empresa.
- **FR-006**: Toda informação de negócio (clientes, contatos, leads, conversas, campanhas,
  ofertas, auditoria) MUST pertencer a uma única empresa e nunca aparecer em outra.
- **FR-007**: Usuários com acesso a mais de uma empresa MUST poder trocar de empresa por um
  seletor que apenas navega para o slug da outra empresa, sem novo login.

#### Cargos, permissões e escopo

- **FR-008**: O sistema MUST controlar o acesso por cargos com permissões de um catálogo, em que o
  acesso efetivo é a união dos cargos ativos do usuário e o cargo Administrador tem todas as
  permissões em todas as empresas às quais tem acesso.
- **FR-009**: Cargos MUST valer da mesma forma em todas as empresas que o usuário acessa.
- **FR-010**: O controle de acesso MUST suportar escopos de dados generalizados, definidos pela
  aplicação, com mais de um escopo simultâneo. O CRM define dois: **filial** (filiais vinculadas ao
  usuário na empresa acessada; sem vínculo, escopo vazio) e **carteira** (itens de que o usuário é
  responsável, mais os sem responsável). Cada cargo MUST poder restringir nenhum, um ou mais
  escopos; cada recurso MUST declarar quais escopos se aplicam a ele; com vários cargos, a
  restrição de um escopo prevalece; escopos aplicáveis se combinam, sempre restringindo.
- **FR-010a**: Novos escopos MUST poder ser adicionados pela aplicação sem mudar o mecanismo de
  permissões.
- **FR-011**: O sistema MUST fornecer cargos iniciais Vendedor, Gerente, Diretoria e Administrador
  com as capacidades: ver todas as conversas (Gerente, Diretoria, Administrador); atender conversa,
  mover card do funil, criar contato e criar campanha (Vendedor, Gerente, Administrador); aprovar
  campanha e abortar disparo (Gerente, Diretoria, Administrador); gerenciar usuários, empresas,
  filiais e cargos (Administrador).
- **FR-012**: Os cargos iniciais MUST restringir escopos (FR-010) assim: Vendedor restringe
  filial e carteira; Gerente restringe filial; Diretoria e Administrador não restringem.
- **FR-013**: Funil, atendimento e dashboard MUST usar a mesma regra de escopo, e filtros de tela
  MUST apenas restringir dentro do escopo, nunca ampliá-lo.
- **FR-014**: Toda ação sensível MUST ser recusada pelo sistema quando o usuário não tiver a
  permissão, independentemente de o controle estar visível.

#### Clientes e contatos

- **FR-015**: O sistema MUST manter clientes (empresas compradoras) por documento, com razão
  social, nome fantasia, cidade, UF, filial e vendedor da carteira, sem documento duplicado na
  mesma empresa.
- **FR-016**: Um cliente MUST poder ter vários contatos, com um contato principal; apenas celular
  válido serve para WhatsApp, e o telefone é padronizado no formato internacional.
- **FR-017**: Usuários com permissão MUST poder cadastrar cliente e contato sem sair do funil ou do
  atendimento. O cadastro cria o cliente, não o lead (FR-019).
- **FR-017a**: Usuários com permissão própria de importação (distinta da de edição) MUST poder
  carregar clientes e contatos da empresa por planilha: baixar o modelo, enviar o arquivo, ver uma
  prévia antes de gravar com cada linha classificada como nova, atualização ou erro (com o motivo
  do erro), e confirmar a gravação apenas das linhas válidas. Clientes MUST ser identificados pelo
  documento dentro da empresa (reimportar atualiza, nunca duplica); contatos MUST ser identificados
  pelo celular padronizado dentro do cliente. A importação MUST validar documento, filial
  existente na empresa e celular válido para WhatsApp, e MUST registrar auditoria com o total de
  linhas criadas, atualizadas e recusadas. A mesma experiência de importação MUST valer para
  ofertas (FR-074).

#### Funil (kanban)

- **FR-018**: O funil MUST exibir quatro colunas ativas, nesta ordem: Prospecção, Lead, Venda
  quente e Convertido, cada uma com contagem de clientes, total "Em cotação" (quando aplicável) e
  explicação da regra de entrada e saída.
- **FR-019**: Leads MUST ser criados **apenas** pelo disparo de campanha, entrando em Prospecção;
  cadastro, importação e vínculo de contato não identificado criam o cliente, não o lead. Como o
  disparo depende da evolução do orquestrador, o funil MUST exibir essa entrada como "Em
  desenvolvimento" com texto informativo, sem dados simulados. A movimentação automática MUST
  seguir: resposta do cliente → Lead; criação de cotação → Venda quente. O vendedor MUST poder mover para Venda
  quente quando reconhecer interesse concreto (necessidade, quantidade ou pedido de preço).
  Convertido MUST ser marcado apenas manualmente.
  *Nota (2026-09-28)*: a decisão de produto prevê quatro origens de lead — disparo de campanha,
  entrada de mensagem, cadastro manual e importação. Este FR limita o escopo da spec 001 ao
  disparo; as demais origens são evolução futura e exigem nova spec.
  *Nota (2026-10-02)*: a origem "disparo de campanha" foi implementada (evento de envio do orquestrador cria o lead em Prospecção).
- **FR-020**: Perdido e Opt-out MUST ser desfechos fora das colunas ativas, exibidos num painel
  recolhível com motivo; marcar como Perdido MUST exigir motivo.
- **FR-021**: Usuários com permissão MUST poder mover cards entre colunas ativas por arrastar e
  soltar, com resposta visual imediata, animação de reordenação e reversão animada em caso de
  falha.
- **FR-022**: Cotação (valor e itens) MUST existir apenas em Venda quente e Convertido.
- **FR-022a**: O vendedor MUST criar e editar cotações na ficha do cliente ou na conversa usando
  apenas itens de ofertas **ativas** da empresa, vigentes e válidas para a filial do cliente. Cada
  item da cotação MUST registrar a oferta de origem, o item, a quantidade e o preço da oferta no
  momento da cotação (preservado mesmo que a oferta mude ou encerre depois); o total é calculado.
  Sem oferta ativa aplicável, a criação de cotação MUST ficar indisponível com a explicação.
- **FR-023**: O card MUST mostrar somente: razão social, nível de interesse (0 a 5), valor de
  cotação (a partir de Venda quente), responsável e acesso à conversa; lead sem responsável MUST
  ter destaque próprio; campanha encerrada MUST ter marca discreta.
- **FR-024**: O funil MUST oferecer busca (razão social, nome fantasia, documento, cidade) e
  filtros de filial, campanha, responsável (incluindo "Sem responsável"), período da última
  movimentação, "apenas interesse 4+" e campanha encerrada, além de ordenação por interesse; a
  ordem dos cards MUST mudar só por ação do usuário.
- **FR-025**: O sistema MUST permitir atribuir responsável no card, em lote (seleção múltipla com
  barra fixa) e por rodízio acionado manualmente, que informa antes quantos leads serão
  atribuídos, preenche apenas leads sem responsável e nunca troca um responsável existente.
- **FR-026**: Toda troca de etapa ou de responsável MUST ser registrada com quem, quando, de/para e
  por qual caminho, e MUST ficar visível no histórico do cliente.
- **FR-027**: Abrir um card MUST levar à ficha completa do cliente em página própria com endereço
  compartilhável, preservando os filtros ao voltar.
- **FR-028**: A ficha do cliente MUST reunir: dados cadastrais e contatos, etapa no funil com a
  regra, cotações, prévia da conversa (últimas mensagens e situação da janela), histórico de
  atribuição e memórias do cliente. Nenhuma seção MUST depender de um segmento de negócio
  específico.
- **FR-028a**: Crédito e histórico de compras estão fora deste escopo. Na ficha e no painel do
  cliente do atendimento, essas seções MUST aparecer marcadas como "Em desenvolvimento", sem
  dados, sem simulação e sem ação clicável que pareça funcionar.
- **FR-029**: O nível de interesse MUST usar a escala 0–5 (0 opt-out/nunca respondeu; 1 respondeu;
  2 perguntou sobre produto; 3 informou necessidade; 4 pediu preço ou tem cotação aberta; 5
  cotação com quantidade e prazo), definido pelo vendedor e limitado por regra: 0 para opt-out ou
  quem nunca respondeu, no mínimo 1 para quem respondeu, no mínimo 4 com cotação aberta; com
  redução por inatividade aplicada na exibição (mais de 7 dias: máximo 3; mais de 14 dias: máximo
  2).
- **FR-030**: Memórias do cliente MUST aceitar no máximo 8 ativas por cliente, com 10 a 160
  caracteres, sem duplicatas; remover MUST arquivar com opção de desfazer.

#### Atendimento (WhatsApp)

- **FR-031**: O atendimento MUST reproduzir a interface do WhatsApp Web: lista de conversas à
  esquerda, conversa aberta à direita, balões de entrada e saída, horário no balão, divisores de
  data ("Hoje", "Ontem", dd/mm/aaaa), fundo característico e checks de status; ações do produto
  usam as cores da empresa. O indicador "digitando" do cliente depende da evolução do orquestrador
  e não é exibido nem simulado até lá.
- **FR-032**: Eventos de sistema (assumida, devolvida, mudança de etapa, opt-out, clique
  em botão, falha de envio) MUST aparecer como pílulas centralizadas, nunca como balões.
- **FR-033**: A lista MUST permitir busca por nome, contato ou telefone e filtros Todas, Não lidas,
  Cotações e 24h expirada; para quem vê mais que a própria carteira, filtros em cascata por filial
  e responsável. Cada item MUST mostrar nome, horário, prévia, contador de não lidas, marca "Sem
  responsável" e marca de opt-out.
- **FR-034**: O status de cada mensagem enviada MUST evoluir de enviando → enviada, ou falha,
  conforme confirmado pelo canal. Entregue e lida MUST ser exibidos quando o orquestrador passar a
  informá-los (dependência); até lá não são simulados.
- **FR-035**: O compositor MUST bloquear o texto livre, com explicação, nesta ordem: conversa
  assumida por outro usuário; cliente em opt-out; janela de 24h expirada; contato novo sem
  conversa. Nos dois últimos casos MUST oferecer escolha de template aprovado.
- **FR-036**: A janela de 24h MUST ser calculada a partir da última interação do cliente (mensagem
  ou clique em botão) e exibida no cabeçalho; o sistema MUST distinguir "nunca abriu" de
  "expirou".
- **FR-037**: Usuários com permissão MUST poder assumir e devolver uma conversa; só quem assumiu
  responde e devolve; conversa devolvida volta a "Sem responsável"; assumir e devolver geram
  eventos visíveis. Nenhuma resposta ao cliente MUST ser gerada automaticamente, exceto a
  confirmação de descadastro (FR-039/FR-040).
- **FR-038**: Mensagens com botões interativos MUST permitir escolha apenas enquanto forem a última
  mensagem e o cliente não estiver em opt-out; a escolha vira registro histórico.
- **FR-039**: O sistema MUST reconhecer pedidos de descadastro por palavras e frases (sair, pare,
  descadastrar, cancelar, "não quero receber", "tira meu número"…) antes de qualquer outra
  resposta, descadastrar o cliente, confirmar ao cliente e mover o lead para Opt-out; "não tenho
  interesse" dentro de conversa de preço MUST NOT ser tratado como descadastro.
- **FR-040**: Quando o cliente questionar a origem do contato (consentimento), o sistema MUST
  descadastrá-lo e informar a origem do contato (campanha).
- **FR-041**: Um painel lateral de dados do cliente MUST abrir a partir do cabeçalho da conversa,
  com as mesmas seções da ficha.
- **FR-042**: Conversas e ficha MUST ter navegação de ida e volta com o funil.
- **FR-043**: O menu lateral MUST recolher automaticamente ao entrar no atendimento e a escolha
  manual do usuário MUST prevalecer até a troca de página.
- **FR-044**: O atendimento MUST ser exclusivamente humano neste escopo: sem robô que responda
  sozinho, sem escalação automática, sem retomada automática e sem sugestão de resposta por IA.
- **FR-044a**: Mensagem de número que não é contato de nenhuma empresa MUST NOT ser descartada:
  MUST abrir (ou continuar) uma conversa de **contato não identificado** na empresa de entrada,
  sem responsável, com o número e o nome de exibição do canal. Usuários com permissão MUST poder
  vincular esse contato a um cliente existente ou cadastrar um cliente novo a partir da conversa;
  ao vincular, a conversa e o histórico são preservados (o lead só nasce por disparo de
  campanha, FR-019). Até o vínculo, o contato não entra em campanhas.
- **FR-044b**: Cada CRM MUST ter exatamente uma **empresa de entrada** para contatos não
  identificados, definida pelo administrador no cadastro de empresas (a primeira empresa criada é
  a padrão), com filial de entrada opcional.
- **FR-044c**: Cada empresa terá a sua conta de WhatsApp, cadastrada no orquestrador. Tudo que
  envolve múltiplas contas/números (conta própria por empresa, escolha do número de envio,
  roteamento de entrada por número) MUST aparecer como "Em desenvolvimento", sem simulação, até o
  orquestrador oferecer a capacidade.

#### Métricas de atendimento

- **FR-045**: O sistema MUST contar tempos apenas em horário comercial (segunda a sexta, 8h–18h),
  com SLA de primeira resposta de 60 minutos comerciais em conversas assumidas; o tempo em que a
  conversa esteve sem responsável não conta contra o vendedor.
- **FR-046**: O sistema MUST identificar conversas: aguardando resposta; SLA estourado; janela
  expirando em até 2 horas; janela fechada com cotação aberta; abandonadas (vez nossa há mais de 2
  dias úteis); paradas (3 ou mais dias corridos sem mensagem, exceto abandonadas); sem responsável
  com cliente aguardando.

#### Campanhas

- **FR-047**: O sistema MUST listar campanhas com código, status, nome, objetivo, oferta, métricas
  (envios, respostas, cotações, convertido), progresso de envio, previsão de término e ações
  permitidas pelo status e pela permissão, com filtro por período.
- **FR-048**: O ciclo de vida MUST ter os estados Rascunho, Aguardando aprovação, Agendada, Em
  disparo, Pausada, Concluída e Abortada, com as transições: submeter (Rascunho → Aguardando),
  aprovar (→ Agendada), devolver com observação ≥ 5 caracteres (→ Rascunho), retirar da aprovação
  por quem submeteu (→ Rascunho), iniciar disparo (Agendada → Em disparo), pausar/retomar, concluir
  e abortar (Em disparo → Abortada, com confirmação digitando "ABORTAR"). Iniciar, pausar,
  retomar, concluir e abortar dependem da evolução do orquestrador: até lá MUST aparecer
  desabilitados com "Em desenvolvimento".
  *Nota (2026-10-02)*: o orquestrador entregou o disparo (EVO-05). Aprovar publica a campanha no orquestrador (agendada lá); "Iniciar" virou "Iniciar agora" (antecipa o início), e pausar, retomar, concluir e abortar funcionam, com confirmação.
- **FR-049**: Quem submeteu uma campanha MUST NOT poder aprová-la.
- **FR-050**: A edição MUST ser permitida apenas em Rascunho e Agendada; nos demais estados a tela
  MUST explicar o motivo, e o conteúdo MUST ficar congelado a partir do início do disparo.
- **FR-051**: A criação MUST ocorrer em assistente de 5 etapas — Segmento, Oferta, WhatsApp,
  Agenda, Confirmar — permitindo salvar rascunho a qualquer momento.
- **FR-052**: A etapa Segmento MUST permitir escolher filiais (agrupadas por UF, com "todas as
  filiais" incluindo as futuras) e filtros de público, e MUST mostrar em tempo real o público
  estimado em contatos e clientes e a régua de exclusão, contando cada cliente só no primeiro
  motivo, na ordem: fora das filiais, fora dos filtros de público, sem WhatsApp válido,
  opt-out. Opt-out MUST ser sempre excluído.
- **FR-053**: A etapa Oferta MUST listar apenas ofertas ativas selecionáveis; ofertas pausadas
  aparecem travadas com explicação; sem oferta ativa a campanha MUST NOT ser submetida.
- **FR-054**: A etapa WhatsApp MUST listar os templates da conta de WhatsApp da empresa (cadastrada
  no orquestrador) com nome,
  categoria (Marketing/Utilidade), status e conteúdo; apenas aprovados podem ser escolhidos; corpo
  e botões são somente leitura; variáveis de campanha são preenchidas uma vez e variáveis de
  cadastro são preenchidas por destinatário; a prévia MUST aparecer em balão de WhatsApp. A
  listagem depende da evolução do orquestrador: até lá, a etapa MUST mostrar "Em
  desenvolvimento" e não bloquear salvar, submeter nem aprovar.
- **FR-055**: Usuários com permissão MUST poder criar um novo template (nome, categoria, cabeçalho,
  corpo com variáveis e exemplos, rodapé, botões) e submetê-lo à aprovação da Meta, acompanhando
  seu status; templates novos só ficam disponíveis para disparo após aprovados. A tela de criação
  MUST ser construída; submeter e acompanhar dependem do orquestrador e MUST mostrar "Em
  desenvolvimento" até lá.
- **FR-056**: A etapa Agenda MUST definir data de início, janela diária de envio (padrão
  08:30–17:30, recortada ao horário comercial, sem fins de semana) e velocidade (2 a 20 mensagens
  por minuto, padrão 8), e MUST mostrar o plano de envio dia a dia limitado pela capacidade da
  janela e pelo limite diário do canal, indicando qual limite prevalece.
- **FR-057**: A alocação de responsáveis MUST oferecer "por filial" (vendedor da carteira do
  cliente, padrão) ou "manual" (rateio entre vendedores escolhidos).
- **FR-058**: A etapa Confirmar e a revisão de aprovação MUST mostrar público, oferta, template com
  variáveis aplicadas, data, janela, ritmo, prazo previsto, responsáveis e custo estimado,
  rotulado como estimativa (contatos × custo por mensagem configurado na empresa).
  *Nota (2026-10-02)*: o custo estimado (contatos × custo por mensagem digitado) foi removido; o custo é o real da Meta, depois do envio (FR-060).
- **FR-059**: A campanha MUST registrar o template e o texto efetivamente disparados (quando o
  disparo existir).
- **FR-060**: Métricas que dependem de disparo ou de retorno do canal (envios, entregue e lida por
  campanha, custo real) seguem FR-078 e, enquanto a capacidade não existir no orquestrador, MUST
  aparecer como "Em desenvolvimento".
  *Nota (2026-10-02)*: com a EVO-05, envios, entregue, lida, respostas e o custo real (Meta, rateado pelo volume do número) aparecem com dados reais.

#### Dashboard

- **FR-061**: O dashboard MUST ser a tela inicial do CRM da empresa, com abas por papel: Vendedor
  (Meu dia, Meus resultados), Gerente (Time, Resultados, Campanhas), Diretoria (Resultados, Base,
  Campanhas); o Administrador vê as abas da Diretoria.
- **FR-062**: O dashboard MUST oferecer filtros de período (Todo o período, Hoje, 7 dias, 30 dias,
  Este mês, Personalizado), campanha e filial (este apenas para quem alcança mais de uma filial);
  trocar de aba MUST preservar os filtros.
- **FR-063**: Números com período MUST mostrar a tendência contra o período anterior de mesmo
  tamanho, tratando variação menor que 2% como estável e informando "sem base anterior" quando não
  houver comparação.
- **FR-064**: "Meu dia" MUST mostrar as filas de ação de FR-046 com contagem e destaque das
  críticas, e "Próximas ações" (até 8) com cada conversa uma única vez pelo motivo mais urgente,
  na ordem: janela expirando, SLA, janela fechada com cotação, abandonadas, aguardando,
  paradas; além de leads quentes (interesse 4–5, até 5) e leads recém-atribuídos (até 5).
- **FR-065**: "Meus resultados" MUST mostrar convertido no período, taxa de conversão (sobre
  valor), carteira em cotação, potencial em Venda quente, leads sem proposta, respostas recebidas
  e tempo médio de resposta, sem comparação com outros vendedores.
- **FR-066**: "Time" MUST mostrar cartões (aguardando, SLA estourado, sem responsável,
  abandonadas, paradas) interativos que listam os itens, a tabela por
  vendedor com filial (ordem alfabética, sem ranking) e permitir atribuir lead sem responsável sem
  sair da tela.
- **FR-067**: "Resultados" MUST mostrar cotação aceita de campanha, funil por etapa e
  comparativos; para a Diretoria, também comparativo por filial/regional e comparativo mensal com o
  ano anterior, declarando ausência de dado em vez de zero.
- **FR-067a**: Metas de venda estão fora deste escopo. Os espaços da barra de progresso da meta e
  da curva de progresso da meta MUST aparecer na interface marcados como "Em desenvolvimento",
  sem números, sem simulação e sem ação clicável que pareça funcionar.
- **FR-068**: As visões da Diretoria MUST NOT exibir nome ou documento de cliente.
- **FR-069**: "Campanhas" MUST mostrar campanhas ativas com progresso e tabela por campanha
  (disparos, taxa de resposta, leads, opt-outs, convertido); para a Diretoria, também custo
  estimado, retorno estimado e taxa de opt-out. Indicadores que dependem de disparo MUST aparecer
  como "Em desenvolvimento" enquanto o disparo não existir (FR-060).
  *Nota (2026-10-02)*: indicadores com dados do disparo; para a Diretoria, custo real (não estimado), retorno sobre o custo real e taxa de opt-out.
- **FR-070**: O dashboard MUST lembrar a última aba escolhida pelo usuário entre sessões.
- **FR-071**: Cada aba MUST ter estados de carregamento, vazio e erro independentes.

#### Ofertas

- **FR-072**: O sistema MUST exibir as ofertas da empresa, cuja origem é o sistema Linx DMS, em modo
  somente leitura para os usuários, com nome, descrição, tipo, vigência, filiais, status
  (Rascunho, Ativa, Pausada, Encerrada), texto de apresentação para WhatsApp e campanhas
  vinculadas; oferta com campanha vinculada MUST NOT ser removida, apenas encerrada.
- **FR-073**: A tela de ofertas MUST permitir busca e filtros por tipo, status e vigência, copiar o
  texto de apresentação e iniciar campanha a partir de oferta ativa.
- **FR-074**: A tela MUST exibir a data da última carga de ofertas. Neste escopo, a carga MUST ser
  feita por administrador via importação de arquivo, com prévia, validação por linha e
  confirmação; reimportar a mesma oferta MUST atualizá-la em vez de duplicá-la. A sincronização
  automática com o Linx DMS está fora deste escopo.

#### Domínio do cliente

- **FR-075**: Cadastro de cliente, ficha, filtros de público e regras do funil MUST ser genéricos
  para vendas B2B, sem campos ou regras específicos de um segmento (por exemplo frota, medidas de
  pneu, CPK ou carcaças). Os filtros de público neste escopo são: filiais, cidade/UF, etapa do
  funil, nível de interesse e campanha anterior.

#### Transversais

- **FR-076**: Mutações críticas (etapa, responsável, campanha, disparo, aborto, cargos, empresa,
  filiais, vínculos) MUST gerar auditoria com usuário, empresa, data/hora, ação e valores antigo e
  novo.
- **FR-077**: Toda mensagem, estado vazio e erro MUST estar em pt-BR, e ações críticas (excluir,
  disparar, abortar, alterar empresa) MUST pedir confirmação explícita.
- **FR-078**: Dados e métricas vindos de sistemas externos (orquestrador, Linx DMS) ausentes MUST ser
  exibidos como não informados ou "Em desenvolvimento", nunca como zero, estimativa ou liberação.
- **FR-078a**: Mensagens recebidas, status de entrega, contadores de não lidas, cards do funil
  (etapa e responsável) e conversas assumidas/devolvidas MUST atualizar em tempo real em todas as
  telas abertas dos usuários com acesso ao dado, sem recarregar a página; eventos de uma empresa
  MUST chegar apenas a usuários com acesso a essa empresa e dentro do seu escopo.
- **FR-079**: Toda tela MUST ser responsiva e funcionar por teclado; as animações MUST respeitar
  a preferência do usuário por movimento reduzido.

#### Integrações (cópia do Smart Desk)

O comportamento desta seção MUST ser idêntico ao do módulo de Integrações do Smart Desk; em
qualquer dúvida de detalhe, prevalece o comportamento do Smart Desk.

- **FR-080**: O sistema MUST oferecer uma tela global de Integrações, fora do CRM de uma empresa,
  com listagem e página por integração, acessível conforme as permissões de cada integração.
- **FR-081**: O catálogo de integrações MUST conter: Orquestrador WhatsApp (Assistente ZATURNO),
  Tempo real, E-mail (SMTP), Armazenamento de arquivos, API do CRM e Rotinas (Crons), todas
  funcionais; e Linx DMS e Agentes como "Em desenvolvimento". Cada integração tem nome, descrição de
  uma linha, ambiente (interno/externo, editável, com padrão por integração), campos públicos e
  campos secretos.
- **FR-082**: A configuração efetiva de cada campo MUST seguir a precedência: valor salvo na tela →
  valor de ambiente legado → padrão do sistema. Um segredo limpo pela tela não volta ao valor de
  ambiente; com o armazenamento de configurações indisponível, valem os valores de ambiente.
- **FR-083**: Alterações salvas MUST passar a valer sem nova publicação, em no máximo 30 segundos
  em todas as instâncias, e os serviços que dependem da integração MUST se reconfigurar
  automaticamente quando a configuração muda.
- **FR-084**: Na primeira execução, o sistema MUST semear a configuração de cada integração a
  partir dos valores de ambiente e padrões, sem nunca sobrescrever edições já feitas.
- **FR-085**: Campos secretos MUST ser guardados cifrados com chave própria do ambiente, ser somente
  escrita (a tela e as respostas mostram apenas se estão configurados, de onde vêm e se estão
  ilegíveis) e permitir definir, substituir, limpar e desfazer. Sem a chave, gravar segredo é
  recusado com orientação.
- **FR-086**: A página da integração MUST ter cabeçalho (voltar, nome, status, descrição, última
  alteração), cartões Geral (ambiente, modo debug), Documentação da API, Campos públicos, Campos
  secretos (quando houver) e, na integração de rotinas, Rotinas; rodapé com Desfazer e Salvar
  desabilitados sem alterações e ocultos para quem não pode editar; transições animadas.
- **FR-087**: Testar conexão MUST exibir cada etapa em um terminal à medida que acontece e gravar o
  resultado (sucesso, latência, mensagem) como status atual, separado da configuração. Os testes
  MUST verificar: orquestrador (sessão e presença da ferramenta de envio), tempo real (consulta de
  canais), e-mail (verificação do servidor), armazenamento (acesso ao bucket), API do CRM (chamada
  com o token pelo endereço interno) e rotinas (segredo das rotinas, agendador ativo e estado de
  cada rotina).
- **FR-088**: O status MUST atualizar em tempo real para todos com a tela aberta, indicar
  "verificando" durante o teste (com tempo-limite para instâncias que caiam), ignorar resultados
  mais antigos que o exibido e, como rede de segurança, ser atualizado periodicamente apenas com a
  aba visível (a cada 60 s com tempo real; a cada 15 s sem).
- **FR-089**: Com o modo debug ligado, cada evento da integração MUST ser registrado com segredos e
  dados sensíveis mascarados, mantido por 48 horas e enviado em tempo real (agrupado) ao painel de
  Logs; o próprio serviço de tempo real não retransmite seus logs.
- **FR-090**: O painel de Logs MUST oferecer busca com navegação entre ocorrências e contador,
  maximizar/restaurar (apenas na página da integração), atualizar desde o último evento recebido,
  indicador de tempo real e teste de conexão no próprio terminal, com a mesma ordem de teclas e
  atalhos do Smart Desk.
- **FR-091**: Toda integração MUST aceitar um endereço de documentação OpenAPI 3.x (JSON ou página
  que o publique) e oferecer Explorar a quem tiver permissão, com operações agrupadas, busca,
  schemas, formulário de parâmetros e corpo com exemplo gerado a partir da documentação e painel
  de resposta.
- **FR-092**: O explorador MUST executar apenas operações existentes na documentação, com
  credenciais montadas pelo servidor conforme o adaptador da integração (orquestrador e API do
  CRM), sem permitir ao usuário definir cabeçalhos de credencial, sem seguir redirecionamentos,
  com tempo-limite de 30 s, resposta limitada a 1 MB e credenciais ecoadas mascaradas; operações
  que alteram dados pedem confirmação e são auditadas (sem o corpo).
- **FR-093**: O agendador interno MUST executar as rotinas cadastradas na integração de rotinas,
  com o mesmo comportamento em servidor contínuo (relógio interno a cada minuto) e em plataforma
  serverless (disparo externo a cada minuto em um endereço protegido), garantindo execução única
  por rotina e horário entre instâncias.
- **FR-094**: As agendas MUST ser configuráveis de forma amigável no horário de Brasília
  (intervalo em minutos/horas, diário, semanal por dias, mensal por dia), com recálculo imediato
  ao salvar, liga/desliga por rotina e geral, e rotina interna de verificação periódica de todas
  as integrações (padrão: a cada 5 minutos).
- **FR-095**: Executar agora MUST exigir permissão própria e confirmação, executar a versão salva
  mesmo com a rotina ou o agendador desligados, não alterar a próxima execução, recusar rotina em
  execução e registrar resultado e auditoria.
- **FR-096**: As rotinas agendadas MUST NOT disparar nem agendar campanhas; isso pertence ao
  orquestrador.
- **FR-097**: O CRM MUST publicar, em endereços públicos, a especificação OpenAPI e a página de
  documentação de todos os seus endpoints públicos por token, gerada a partir dos mesmos contratos
  validados pelos endpoints e versionada com o sistema; a integração "API do CRM" usa essa
  documentação de forma gerenciada (endereço não editável), e uma verificação automatizada MUST
  falhar se algum endpoint público ficar sem documentação ou justificativa de exclusão.
- **FR-098**: Alterações de integrações MUST ser auditadas com os campos públicos alterados e,
  para segredos, apenas "(alterado)" ou "(removido)".
- **FR-099**: Cada integração funcional MUST ter permissões próprias de ver, editar e explorar, e a
  de rotinas também de executar agora; todas sensíveis e concedidas apenas ao Administrador nos
  cargos iniciais. Linx DMS e Agentes têm apenas a permissão de ver.
- **FR-099a**: Os canais de tempo real das integrações MUST ser privados e globais, autorizados
  pela permissão de ver a integração, e nunca transportar dados de empresa.

### Key Entities

- **Empresa**: um CRM independente; slug, nome, logo, cores, situação, parâmetros (custo estimado
  por mensagem; empresa de entrada de contatos não identificados, com filial de entrada opcional;
  número de WhatsApp próprio "Em desenvolvimento").
- **Filial**: unidade de uma empresa; código, nome, cidade, UF, regional, situação.
- **Usuário**: pessoa autenticada; cargos globais; empresas que acessa e, por empresa, filiais
  vinculadas.
- **Cargo**: conjunto de permissões do catálogo, com posição hierárquica, situação e os escopos de
  dados que restringe (filial, carteira).
- **Cliente**: empresa compradora de uma empresa; documento, razão social, nome fantasia, local,
  filial, vendedor da carteira, opt-out.
- **Contato**: pessoa de um cliente; nome, cargo, celular padronizado, principal, validade para
  WhatsApp. Pode existir sem cliente como **contato não identificado** (número e nome de exibição
  do canal) até ser vinculado.
- **Lead**: presença do cliente no funil; etapa, responsável, campanha de origem, interesse,
  cotação, motivo de perda, última movimentação.
- **Cotação**: itens tirados de ofertas ativas (oferta de origem, item, quantidade, preço
  congelado no momento da cotação) e valor total de um lead em Venda quente/Convertido.
- **Conversa**: diálogo com um contato; responsável (ou sem responsável), janela de 24h, não
  lidas, mensagens e eventos.
- **Mensagem**: texto, template ou botões; autor (cliente, usuário ou sistema, apenas para a
  confirmação de descadastro); status de entrega.
- **Evento**: fato registrado na conversa ou no lead (assumida, devolvida, mudança de etapa,
  opt-out, clique em botão, falha de envio).
- **Campanha**: segmento, oferta, template e variáveis, agenda, responsáveis, estado, histórico de
  aprovação, métricas.
- **Template**: modelo de mensagem da conta de WhatsApp; nome, categoria, idioma, status de
  aprovação, cabeçalho, corpo com variáveis, rodapé, botões.
- **Oferta**: condição comercial com origem no Linx DMS (carregada por importação neste escopo), fonte
  única dos itens cotáveis; tipo, itens com preço, vigência, filiais, status, texto de
  apresentação, itens.
- **Memória do cliente**: anotação curta ativa ou arquivada, com autor.
- **Registro de auditoria**: quem, empresa, quando, ação, valores antigo/novo.
- **Integração** *(global)*: identificador do catálogo, ambiente, modo debug, endereço de
  documentação, valores públicos, segredos cifrados, última alteração.
- **Status da integração** *(global)*: resultado da última verificação (sucesso, latência,
  mensagem, horário) e marca de verificação em andamento.
- **Log de integração** *(global)*: evento de debug mascarado, nível, horário; expira em 48 horas.
- **Estado de rotina** *(global)*: uma por rotina; próxima execução, última execução, resultado,
  duração, erro e reserva de execução.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% dos acessos a slug inexistente ou sem vínculo resultam na mesma página 404,
  sem diferença perceptível entre os dois casos.
- **SC-002**: Nenhum dado de uma empresa aparece no CRM de outra empresa em nenhum teste de
  aceitação.
- **SC-003**: Ao arrastar um card, o usuário vê o card acompanhando o movimento sem atraso
  perceptível e a nova posição assenta em menos de 0,3 segundo após soltar.
- **SC-004**: O funil com até 500 clientes abre em menos de 2 segundos e mantém animações fluidas
  durante arrastar e filtrar.
- **SC-005**: 90% dos vendedores conseguem, na primeira tentativa e sem ajuda, mover um cliente de
  etapa, abrir sua conversa e voltar ao funil.
- **SC-006**: Usuários familiarizados com o WhatsApp reconhecem a tela de atendimento e enviam a
  primeira mensagem sem instrução em até 30 segundos.
- **SC-007**: Uma mensagem enviada aparece na conversa em menos de 1 segundo, antes da
  confirmação do canal.
- **SC-008**: 100% dos envios fora da janela de 24h, para cliente em opt-out ou em conversa de
  outro responsável são bloqueados com explicação.
- **SC-009**: Um usuário cria e submete uma campanha completa em menos de 5 minutos.
- **SC-010**: O dashboard inicial carrega a primeira aba em menos de 2 segundos.
- **SC-011**: 100% das mutações críticas possuem registro de auditoria consultável.
- **SC-012**: Trocar de empresa leva menos de 3 segundos e não exige novo login.
- **SC-013**: 95% das mensagens recebidas e das mudanças feitas por outro usuário aparecem nas
  telas abertas em até 3 segundos, sem recarregar.
- **SC-014**: Uma configuração de integração salva passa a valer em todas as instâncias em até 30
  segundos, sem nova publicação.
- **SC-015**: 0 ocorrências de valor secreto em telas, respostas, logs ou auditoria em todos os
  testes de aceitação.
- **SC-016**: O resultado de um teste de conexão aparece na listagem de todos os usuários com a
  tela aberta em até 3 segundos.
- **SC-017**: Nenhuma rotina executa mais de uma vez para o mesmo horário, com múltiplas instâncias
  ou em qualquer modo de execução.
- **SC-018**: 100% dos endpoints públicos por token aparecem na documentação pública da API do CRM
  ou na lista justificada de exceções.

## Assumptions

- A autenticação é a corporativa já adotada pelo projeto; o CRM não cria login próprio.
- O **Administrador** é global: gerencia empresas, filiais, usuários e cargos; o cadastro de
  empresas fica fora do CRM de uma empresa específica.
- Os papéis do protótipo (Vendedor, Gerente, Diretoria, Administrador) viram os cargos iniciais;
  o seletor de perfil simulado do protótipo não existe no produto: a visão vem do cargo.
- Os escopos de dados generalizam o modelo do Smart Desk (restrição definida no cargo, restrição
  vence): a biblioteca de permissões conhece escopos genéricos e a aplicação define quais existem
  e como obter os valores de cada usuário; o escopo de filial da constituição (Princípio III) é um
  deles.
- Envio e recebimento de mensagens, status de entrega, disparo em lote, agendamento e gestão de
  templates acontecem pelo orquestrador de mensagens da Zaturno (Assistente ZATURNO); o CRM não fala
  diretamente com a Meta.
- Custo por mensagem é parâmetro configurável por empresa, sempre exibido como estimativa, nunca
  como fatura.
- "Convertido" mede cotação aceita marcada pelo vendedor, não faturamento de ERP.
- Crédito, histórico de compras e metas de venda são futuros; até lá suas seções aparecem como
  "Em desenvolvimento" (FR-028a, FR-067a).
- Ficam fora deste escopo: robô de atendimento, escalação e retomada automáticas, sugestão de
  resposta e qualquer avaliação por IA (interesse, aderência, provável interesse, qualificação);
  sincronização com o Linx DMS; campanhas de fornecedores (ex.: Michelin), base cross-sell,
  catálogo/simulador de CPK, regras específicas de pneus e recursos marcados como "futuro" no
  protótipo.
- A importação de ofertas por arquivo usa o mesmo formato que a futura integração com o Linx DMS,
  para que a troca da origem não mude a tela nem as campanhas.
- O protótipo é referência visual e de regras de negócio, não de implementação.
- A atualização em tempo real usa o Pusher (decisão do usuário), como no Smart Desk.
- A tela de Integrações (US8) reproduz o módulo de Integrações do Smart Desk sem diferença de
  comportamento (catálogo, precedência, segredos cifrados, teste de conexão, status em tempo real,
  debug, explorador OpenAPI, rotinas e agendador interno, documentação da API pública). Os
  adaptadores de tempo real (Pusher), armazenamento (S3), e-mail (SMTP) e orquestrador WhatsApp
  são copiados do Smart Desk e usados da mesma forma. Integrações exclusivas do Smart Desk
  (Broadcast, SAP Middleman, RFC Tradeslip, Clima) não entram.
- As integrações são globais: uma configuração para todo o CRM, compartilhada pelas empresas,
  inclusive o único número de WhatsApp do orquestrador.
- O agendador interno segue a constituição 1.2.0: relógio interno no servidor contínuo (Docker/QA)
  e disparo externo a cada minuto na plataforma serverless (Vercel/produção), com o mesmo motor.

### Dependencies

- **Orquestrador Assistente ZATURNO** — hoje oferece envio individual de mensagem (texto, template,
  mídia, botões) e entrega das mensagens recebidas. Capacidades que serão desenvolvidas nele e
  que, até lá, aparecem como "Em desenvolvimento" no CRM: disparo em lote com ritmo (e, com ele, a
  criação de leads no funil), agendamento, pausa/retomada/conclusão/aborto de disparo, cadastro
  de contas de WhatsApp por empresa (múltiplos números), listagem de templates da conta, criação e
  acompanhamento de aprovação de templates na Meta, retorno de entregue/lida por mensagem,
  indicador "digitando" do cliente e métricas de disparo. US2 (entrada no funil), US3 (status,
  templates, "digitando"), US4 (disparo, templates) e US5 (métricas de disparo) dependem delas.
- **Linx DMS** — sistema de origem das ofertas. A integração é futura; o formato de importação deve
  ser validado com o time do Linx DMS para não divergir da integração.
- **Biblioteca `@nandobfer/perfix`** (mesmo modelo do Smart Desk, com escopos generalizados):
  repositório próprio na organização Zaturno-Projetos do GitHub, construído **dentro deste escopo** e
  importado pelo CRM diretamente do repositório (versão compilada versionada, por tag), sem
  registro de pacotes.
- **Plataforma de produção (Vercel)** — o disparo das rotinas a cada minuto exige plano que
  permita agendamento por minuto e o segredo de rotinas configurado no ambiente.
- **Chave de proteção de segredos** — cada ambiente precisa de uma chave própria configurada para
  gravar segredos de integração.
- **Módulo de Integrações do Smart Desk** — referência de comportamento e fonte da cópia (somente
  leitura).
