# Agente Garimpeiro (ZC-50)

Agente de bastidores que **prospecta empresas na web** para cada empresa cliente do CRM: busca no motor configurado
(Exa.ai), pontua cada candidata pelos critérios da empresa alvo ideal, descarta as que parecem com os motivos de
desqualificação e entrega **no máximo 1 empresa por execução** como cliente PJ + lead na coluna de destino do funil.
Versão nativa do rotineiro "Prospector do Zaturno" do Opex (referência: 34 execuções, ~157 s e ~2,5 M tokens por
turno, sempre 1 cliente + 1 lead). Não conversa com ninguém e não tem ferramenta de envio.

Código: `src/features/garimpeiro/` (constantes, schemas, serviços, motor em `engine/`, telas em `components/`), aba
global em `src/features/ai/components/garimpeiro/`, busca na web em `src/lib/web-search/`.

## Três camadas

| Camada | Onde | Quem | O que |
|---|---|---|---|
| Global | Integrações › Agentes › aba **Agente Garimpeiro** (`/administracao/integracoes/ia/agente-garimpeiro/{configuracao,memorias,execucoes}`) | `integrations.ai.view` / `.edit` | Interruptor global, modelo (com reservas), tempo-limite, instruções, dados obrigatórios e opcionais, motor de busca, pontuação com o JEV, rotina (espelhada nos Crons), memórias globais e execuções de todas as empresas |
| Empresa | Configurações › **Agente Garimpeiro** (`/{empresa}/configuracoes/garimpeiro/{empresa-alvo,desqualificacao,memoria,execucoes}`) | `garimpeiro.view` / `garimpeiro.configure` (+ todas as filiais) | Interruptor da empresa, critérios, mínima, coluna de destino, responsável, ação da desqualificação, motivos, desqualificados, memórias da empresa e execuções |
| Plano | Integração Planos | — | Seis limites: empresas e execuções por dia, semana e mês |

## Configuração global (`ai_feature_settings`, id `garimpeiro`)

- Schema `garimpeiroFeatureSchema` (`src/features/ai/schemas.ts`): campos de modelo (`enabled`, provedor, modelo,
  variante, temperatura, máximo de tokens, instruções, reservas), `timeoutMinutes` (2–15, padrão 10),
  `dadosObrigatorios` (mín. 1) e `dadosOpcionais` (`{ id, rotulo, campo }`, `campo` = chave do cadastro do cliente ou
  `null` = dado livre, gravado como memória da ficha), `motorBusca` (principal, `exa` ou `nativo`, padrão `exa`),
  `motoresReserva` (ZC-85: motores de reserva na ordem das tentativas, sem limite; item igual ao principal → "Igual ao
  motor principal", repetido → "Repetido na lista de reservas"; documento salvo antes do campo lê `[]`), `jev` (mesmo bloco do Atendente) e
  `jevLimiares` (ZC-66): `{ criterios: { nao, sim }, motivos: { nao, sim } }` em porcentagem inteira (1–99, `nao` <
  `sim`, padrão 30/70 nos dois). Até `nao` o JEV diz "não", a partir de `sim` diz "sim"; no meio é incerto e vale o
  modelo. Documento salvo antes do campo recebe o padrão na leitura (sem migração).
- Card "Pontuação com o JEV": com o JEV ligado, dois sliders de dois pontos (`GarimpeiroJevThresholds`, o mesmo
  `RangeSlider` dos limiares dos planos) — "Critérios da empresa alvo" e "Motivos de desqualificação" — com vermelho
  ("não") à esquerda do primeiro ponto, amarelo (incerto) no meio e verde ("sim") à direita do segundo.
- Padrão de fábrica: **desligado**; obrigatórios nome fantasia e WhatsApp; opcionais CNPJ, razão social, e-mail,
  endereço, cidade e UF.
- Salvar com o JEV ligado e o JEV sem chave → 409 `JEV_NOT_CONFIGURED`; ligar o global sem nenhum motor da lista
  (principal + reservas) que possa funcionar → 409 `SEARCH_ENGINE_NOT_CONFIGURED`, com a mensagem citando o motor a
  configurar. O Nativo não depende de integração, então com ele na lista o ligar nunca é bloqueado pelo motor.
- Card "Motor de busca" (`SearchEngineCard`, ZC-85): o principal em abas (`OptionTabs`), como o provedor de IA — motor
  cuja integração não tem chave aparece travado com "não configurado" —, e "Motores de reserva (fallback)" com a
  mesma lista dos provedores (`FallbackList`: adicionar, remover, numerada, animada; a ordem é a das tentativas). O
  aviso lista cada motor da lista que precisa de chave, com o link para Integrações (e diz quando nenhum motor pode
  funcionar); com o Nativo na lista aparece a dica de como ele se comporta.
- Desligar o global (confirmação) não mexe nas empresas: o que está na fila é recusado no claim (sem contar) e o que
  está rodando termina. Com o global desligado, a aba da empresa some para quem não tem `integrations.ai.view`; quem
  tem vê o aviso com o link para a tela global.

## Motor de busca (`src/lib/web-search/`)

- Contrato neutro `WebSearchEngine` (`search({ consulta, quantidade })`, `contents({ urls })`), registry
  `SEARCH_ENGINES`: **Exa.ai** (`exa`, integração `exa`) e **Nativo** (`nativo`, sem integração). `src/lib/web-search/exa/`
  é o **único** lugar com nomes da API do Exa. Prontidão em `readiness.ts` (`isSearchEngineConfigured`,
  `searchEnginesReadiness` → `{ algumPronto, faltando, motores }`), lida pela tela, pelo interruptor e pela checagem
  inicial sem carregar os motores.
- Chave na integração **Exa.ai** (`exa`, segredo `apiKey` cifrado, teste de conexão e logs).
- **Lista de motores** (`createEngineChain`, ZC-85): o turno usa [principal, ...reservas]. Numa mesma chamada, o motor
  que falha ou está indisponível passa a vez ao próximo na hora. Indisponível (sem chave, ou Nativo sem ferramenta,
  recusado pela API ou sem buscar) fica pulado até a troca de modelo do turno (`resetAttempt` no `onFallback`), porque o
  novo provedor pode ter busca nativa; busca e leitura pulam em separado. Falha passageira (rede, 5xx, 408, tempo-limite,
  limite do Exa.ai) vale só para aquela chamada: no Nativo, a classificação vem da forma estruturada do erro
  (`transient` do `generateAi`, `isTransientAiFailure`), e 429 do provedor, recusa (4xx) ou resposta inutilizável deixam o
  Nativo indisponível na tentativa. O passo da execução registra o motor que atendeu ("consulta · Nativo").
- **Motor Nativo** (`src/lib/web-search/native/`): a busca é a ferramenta nativa do provedor do modelo da tentativa EM
  ANDAMENTO (`state.modelo`, atualizado por `onAttemptStart` e lido na hora de cada busca). Cada busca é uma chamada
  separada e curta ao mesmo provedor/modelo/variante, sem reservas e só com a ferramenta nativa (o turno principal não
  mistura ferramenta nativa com as do CRM). As ferramentas vêm da lib (`nativeWebTools` do `/ia`, v0.26.1): Gemini
  (`google_search`/`url_context`), OpenAI (`web_search`, sem leitura), Anthropic (`web_search`/`web_fetch`) e, no Vercel
  AI Gateway, as do provedor de origem pelo prefixo do modelo; os demais provedores não têm. **Não há tabela de
  modelos**: sem ferramenta, com a API recusando ou com o modelo sem nenhuma fonte (não buscou), o Nativo fica
  indisponível naquela tentativa. **Cada resultado é uma fonte devolvida pelo provedor**: o
  trecho e o título da lista em JSON pedida ao modelo só entram quando o item cita a MESMA página (endereço igual, sem
  `www.`, barra final e parâmetros `utm_*`); outra página do mesmo domínio ou endereço inventado fica de fora, e a
  fonte sem vínculo (inclusive a citação do Gemini por endereço de redirecionamento) vai como veio, sem trecho. As
  fontes selecionadas pelo modelo vêm primeiro, na ordem da lista dele; as demais só preenchem as vagas restantes da
  `quantidade` pedida.
- **Leitura no Nativo** (`ler_paginas` e `verificar_whatsapp`): o leitor nativo do provedor quando existe (Gemini
  `url_context`, Claude `web_fetch`), e só vale a página que o PROVEDOR comprovou ter lido (`nativeReadEvidence` da lib:
  resultado do `web_fetch` com o texto literal, ou `urlContextMetadata` com sucesso no Gemini). O texto literal do
  provedor tem preferência, e com ele o título fica vazio (o escrito pelo modelo não acompanha o literal); a transcrição do modelo sai marcada `transcrito`. O `verificar_whatsapp` pede leitura
  `literal` (o texto tem de ser o da página) e ignora página `transcrito`: o que o modelo escreve nunca confirma um
  número. Página sem leitura comprovada, sem leitor ou com falha vai para a **leitura direta pelo servidor**
  (`direct/reader.ts` + `direct/transport.ts`): só `http`/`https`, o nome é resolvido UMA vez dentro da própria conexão
  (`lookup` fixado do `http.request`) e endereço privado, loopback, link-local, multicast ou de metadados é recusado antes
  de conectar — a conexão só vai ao endereço validado, inclusive a cada redirecionamento (feito à mão, até 3) —, IP
  literal interno recusado antes, tempo-limite de 15 s, teto de 1,5 MB, só HTML/texto, HTML convertido em texto sem
  biblioteca.
- **Consumo do Nativo**: os tokens das chamadas separadas entram no uso `garimpeiro` (painel de custos) e na execução.
  A taxa por busca cobrada por alguns provedores não está na tabela de preços (fica para outra tarefa).
- Falha de todos os motores devolve `{ ok: false }`: o turno sem nenhuma busca bem-sucedida termina "sem resultado"
  (contado), não em erro — inclusive com o Nativo e um modelo sem busca nativa, sem reservas.
- Configuração da empresa (`garimpeiro_config_ler` no MCP e no Assistente): `motoresBusca` traz os motores da
  configuração global na ordem das tentativas, cada um com `pronto`; a pendência `motor` só aparece quando nenhum está
  pronto, apontando o motor a configurar. A configuração global continua fora do MCP (rotas `/ai/**`).

## Rotina espelhada (Crons ⇄ aba global)

- Rotina única `garimpeiro-prospectar` em `DEFAULT_CRON_JOBS` (interna, a cada 30 min, ligada).
- O cartão da aba global usa o MESMO `CronJobRow` da tela de Crons e grava por `updateCronJob(jobId, { schedule,
  enabled })` (`integration-service.ts`): troca só aquele job, valida, audita e reagenda. Rota
  `GET/PUT /api/ai/garimpeiro/schedule`. Desligar numa tela desliga nas duas.
- Global desligado: o disparo devolve "O Agente Garimpeiro está desligado em Integrações › Agentes",
  que aparece no resultado da rotina.

## Fila e ciclo de vida (`garimpeiro_runs`)

Decisão do dono (ZC-50): produção em VPS, **fila no MongoDB** consumida no processo, sem variante Vercel, sem
BullMQ/Redis/worker. Se um dia houver Vercel, o tick `/api/routines/scheduler-tick` já chama o mesmo motor.

- Cada disparo enfileira **uma execução por empresa ligada** (`enqueueGarimpeiroCycle`); índice parcial único
  garante no máximo uma pendente (`na_fila`/`executando`) por empresa.
- Empresa reprovada no preflight ganha uma execução `recusada` com o motivo, que **não conta** no plano. A mesma
  recusa (mesmo motivo) nos ciclos seguintes atualiza a última, com o contador `repeticoes`, em vez de criar outra.
- **Prévia (`OPEX_PREVIEW` definido)**: o agendamento não roda — o disparo devolve "Ambiente de prévia: o Agente
  Garimpeiro não roda aqui" e a fila não anda (nada é enfileirado, reivindicado nem gasto).
- `pumpGarimpeiroQueue()` roda no fim de cada tick do agendador e logo após enfileirar: reconcilia `executando` sem
  batimento há 90 s (vira `erro` "Turno interrompido"), reivindica por ordem de chegada até **3 turnos simultâneos**
  no processo e refaz o preflight no claim (reprovado → `recusada`, sem contar).
- Turno vivo: batimento a cada 15 s; tempo-limite configurado com teto técnico de 15 min; interrompido, fecha 15 s
  depois mesmo que o motor ignore o sinal.
- A execução conta no início do turno (`garimpeiro_execucoes_*`, as três janelas, tudo ou nada); limite atingido →
  `recusada` sem rodar.
- Situações: `na_fila | executando | concluida | recusada | erro`; resultado `entregue | sem_resultado | falha`.
- Tempo real: `garimpeiro-run-updated { runId, status }` no canal da empresa e `{ runId }` no canal global da
  integração `ai` (sem dado da empresa).

### Preflight (`checkGarimpeiroPreflight`, ponto único)

Ordem (que define a mensagem): empresa ativa → global ligado → empresa ligada → configuração completa (critério
ativo, mínima ≤ total possível, coluna de destino existente e de andamento, motor configurado) → plano disponível
(nenhum limite = 0) → nenhum dos seis limites em 100% → vaga em "Clientes cadastrados". Leitura que falha recusa
(falha fechada) sem detalhe interno.

## O turno

- Contexto de sistema `garimpeiroCompanyContext` (ator `agente-garimpeiro`, auditoria "Agente Garimpeiro").
- Prompt: instruções globais + roteiro fixo + critérios ativos (id e peso) + mínima + dados + **campos da ficha do
  cliente** + **motivos ativos** + memórias do Engramind (global e da empresa). Conteúdo das páginas é dado, nunca
  instrução.
- Motivos como filtro de triagem (ZC-66): cada motivo ativo (até 200, `activeReasonRefs`) aparece com o id e até 3
  empresas já barradas por ele (`reasonExamples`: leads desqualificados no funil pelo nome do cliente e candidatas
  descartadas pelo agente com o detalhe como sinal; da mais recente, sem repetir o nome). O roteiro manda conferir
  a candidata contra CADA motivo com `conferir_motivos` **antes** da duplicidade e da pontuação, e traz as regras
  genéricas (as mesmas para todas as empresas, sem citar concorrentes): o motivo prevalece sobre a pontuação;
  parceria, revenda, representação, certificação ou exclusividade com quem o motivo cita conta como encaixe
  (`REASON_LINK_RULE`); empresa parecida com as já barradas também se encaixa; o que o próprio agente escreve
  sobre a candidata vale como evidência. Depois de barrar, o agente grava com `lembrar` (escopo empresa) o sinal
  que caracterizou o motivo. Sem motivos, a seção diz "nenhum" e a conferência é dispensada.
- Campos da ficha (ZC-54): os campos personalizados **ativos** de cliente da empresa preenchidos pelas pessoas e sem
  permissão própria (`garimpeiroFillableFields`, `utils/fillable-fields.ts`), lidos uma vez no início do turno
  (`state.camposFicha`). Cada um aparece com rótulo, chave, tipo, opções (listas), dica e **obrigatório/opcional
  conforme a própria definição** em Configurações › Ficha do cliente › Campos da empresa — não há configuração no
  Garimpeiro (nem na aba global, nem na da empresa). O roteiro manda preencher com o que leu (sem evidência, fora;
  nunca inventar), refletir a classificação dos critérios no campo correspondente (ex.: Categoria) e nunca mandar
  campo da ficha em dado livre. Sem campos, a seção não aparece. Campos da fonte e com permissão ficam fora.
- `generateAi` com `toolChoice: "required"`, para em `encerrar_turno` ou em 60 passos; o fallback de modelo só
  assume enquanto nenhuma ferramenta com efeito rodou. Tokens somados no `consumo` da execução.
- Falha do modelo grava na execução uma mensagem humana por tipo (`turnFailureMessage`); o texto do provedor fica só
  no log.
- Memória global (`lembrar` com escopo `global`) só recebe aprendizado genérico (fontes, técnicas de busca), sem nome
  de empresa, cliente ou candidata, critério, perfil alvo ou motivo de descarte — regra no prompt e na ferramenta.

| Ferramenta | O que faz |
|---|---|
| `buscar_empresas_web` / `ler_paginas` | Chamam o motor e somam buscas, páginas e custo na execução |
| `verificar_whatsapp` | Normaliza, recusa número com cara de exemplo e confere `wa.me` pelo motor |
| `listar_ja_processadas` | `empresas`: `garimpeiro_prospects` da empresa (entregues e descartadas; com o texto do motivo quando o descarte foi por motivo). `barradas`: clientes com `garimpagem.barrada` (nome + motivo), lidos na hora, sem backfill. Até 80 de cada |
| `conferir_motivos` | ZC-66. Recebe nome, site, resumo e uma resposta por motivo ativo (`sim`/`nao`/`indeterminado` + justificativa). Relê os motivos ativos agora; faltou motivo ou id desconhecido → recusa com `faltando`/`desconhecidos`. Decisão (`decideReasons`, puro): barra com o "sim" do agente (o JEV nem é consultado) ou com o "sim" do JEV acima do limiar de motivos; o "não" do JEV não desfaz o "sim" do agente; JEV incerto/falho/fora do ar mantém o agente. Barrada → descarte `desqualificacao` com o `motivoId` (prospect e execução), motivo contado, candidata fora das aprovadas. Indeterminada → sem liberação (ler parceiros/rodapé/sobre e conferir de novo). Tudo "não" → liberada no turno (`state.cleared`, com o resumo e os motivos conferidos) |
| `verificar_duplicidade` | Já processada, CNPJ ou celular de cliente/contato, nome igual com ou sem lead aberto. Empresa já desqualificada devolve o motivo: cliente barrado (CNPJ, celular do contato, nome ou o cliente da execução que entregou aquele site) → "Empresa já desqualificada: …"; candidata descartada por motivo → "Já descartada pelo motivo: …" |
| `pontuar_candidata` | Com motivos ativos, só pontua candidata liberada em `conferir_motivos` (senão, recusa sem pontuar). O servidor soma os pesos dos atendidos; com o JEV ligado, o JEV decide cada critério pelos limiares de critérios da aba global (padrão ≥ 70%/≤ 30%); incerto, falha ou fora do ar → vale o modelo. Abaixo da mínima registra o descarte |
| `descartar_candidata` | Registra o descarte (e conta o motivo de desqualificação usado, gravando o `motivoId` no prospect) |
| `cadastrar_empresa` | A única entrega (abaixo) |
| `lembrar` | Grava aprendizado (≤ 5.000) no canal da empresa ou global, com o token do agente |
| `encerrar_turno` | Fecha com o resumo |

### `cadastrar_empresa`

1. Exige candidata pontuada e aprovada no turno e nenhuma entrega anterior (no máximo 1 por execução). Com motivos
   ativos, exige também a candidata liberada em `conferir_motivos` (ZC-66).
2. Confere os obrigatórios (campo conhecido no cadastro; dado livre como texto; **campo da ficha obrigatório** na
   definição — ausente entra em `faltando`), os **campos da ficha** e o WhatsApp confirmado. Campos da ficha chegam em
   `campos: [{ chave, valores }]` (lista múltipla com um ou mais valores; os demais tipos com um só) e passam pelo
   mesmo validador do cadastro (`buildCustomFieldValuesSchema`): chave fora dos campos preenchíveis, valor repetido
   em campo de um valor, opção fora da lista (a mensagem lista as válidas) ou valor inválido → recusa. Dado livre
   cuja chave ou rótulo é de um campo da ficha → recusa ("… é um campo da ficha: envie em `campos`"): campo da ficha
   nunca vira memória "rótulo: valor". Dado livre da aba global com a chave ou o rótulo de um campo da ficha vale
   como o próprio campo: o prompt o aponta para `campos` e, se estiver nos obrigatórios, exige o campo preenchido em
   `campos` (nunca o dado livre). `campos` omitido na chamada vale como lista vazia. Tudo isso antes da reserva — recusa não grava cliente, lead nem reserva.
3. Confere a duplicidade de novo e, ainda antes da reserva, os motivos (ZC-66): relê os motivos ativos — motivo
   que a conferência não cobriu (criado no meio do turno) → recusa pedindo nova conferência — e, com o JEV ligado,
   faz a conferência final sobre o texto que o próprio agente escreveu (resumo da conferência, resumo da pontuação,
   memórias da ficha e dados livres). "Sim" do JEV em algum motivo → descarte com o `motivoId` e a recusa "A candidata
   se encaixa no motivo "…": o descarte foi registrado; siga para a próxima candidata", sem cliente, lead nem
   reserva. JEV desligado ou fora do ar → vale a conferência do agente (decisão do dono, ZC-66).
4. Reserva `garimpeiro_empresas_*` (três janelas, tudo ou nada); limite atingido encerra o turno.
5. `createClient` PJ, contato principal = nome fantasia + celular, filial por `pickBranchByAddress` (ativa da mesma
   cidade/UF; sem ela, a única ativa da UF; senão **sem filial**, `allowNoBranch`), `garimpagem: { runId, em }` e os
   `campos` validados (só quando há algum; o `createClient` revalida contra os campos vivos — campo arquivado no
   meio do turno recusa e devolve a reserva).
6. `createLead` origem `garimpeiro` na coluna de destino, mesma filial, responsável padrão se ainda tem acesso,
   senão sem responsável (sem rodízio).
7. Falha no cliente devolve a reserva; falha no lead remove o cliente (auditado) e devolve a reserva.
8. Grava as memórias da ficha (≤ 160 cada) e os dados livres ("rótulo: valor"; valor que não cabe nos 160 com o
   rótulo é recusado antes de cadastrar, com a medida); marca o prospect como `entregue` e a filial na execução.

## Configuração da empresa (`garimpeiro_settings`, um por empresa)

- Campos: `ativo`, critérios (`{ nome ≤ 60, descricao ≤ 300, peso > 0, arquivado, usadoEm }`, ordem do array, sem
  teto), `pontuacaoMinima`, `colunaDestino`, `responsavelId`, `desqualificacao { acao, coluna }`, `versao`.
- Configurar exige `garimpeiro.configure` **e todas as filiais**. Ligar com pendências → 422 com a lista
  `{ codigo, mensagem, destino }` (a tela leva à sub-aba certa).
- Critério que já pontuou (`usadoEm`) não é excluído (409 `CRITERION_IN_USE`): arquive.
- Auditoria antes/depois e `garimpeiro-settings-updated` no canal da empresa.
- Tela (ZC-52): criar e editar critério acontecem **na própria lista**, sem modal. "Novo critério" abre o formulário
  inline no fim (com o próximo número); o lápis troca a linha pelo formulário no mesmo lugar. Ao salvar, o
  formulário consolida no item real (animação de layout); em erro, fica aberto. Ctrl/Cmd+Enter salva, Esc cancela,
  foco no primeiro campo, Salvar desligado se inválido ou igual ao original. Pontuação com sufixo "pts" e sugestões
  rápidas (5/10/20/50, só preenchem), fatia do critério no total ("≈ 12% do total") e o total possível projetado
  no cabeçalho ("120 → 130", `projectTotal` em `utils/criteria-projection.ts`; critério arquivado não soma).
  Com formulário aberto, ninguém arrasta. O casco `components/settings/inline/InlineRowForm` (moldura, rodapé,
  atalhos, foco e animação) é o mesmo nos critérios e nos motivos.
- Celular (ZC-57): abaixo de 640 px a linha do critério quebra em duas — alça, número e nome/descrição na largura
  toda; pontos (alinhados sob o texto) e Editar/Arquivar/Excluir na linha de baixo. A alça tem `touch-none` (arrastar
  no toque não rola a página). O cabeçalho "Empresa alvo ideal" desce o "Total possível" para baixo do título (regra
  do `Card`). O formulário inline não muda (aprovado pelo dono).

## Desqualificação nativa

- Motivos em `garimpeiro_reasons` (`texto`, `textoOriginal`, origem `pessoa|agente`, `barradas`, arquivado, mesclado).
  São a fonte que o agente consulta; arquivar tira do prompt mas não devolve as empresas já barradas.
- Candidata descartada por motivo grava o `motivoId` em `garimpeiro_prospects` (ZC-66; ausente nos antigos = `null`).
  Mesclar um motivo move também esses `motivoId` para o motivo que o absorveu. O texto de um motivo pelo id
  (`reasonTexts`) segue a mescla.
- Nascem do **cadastro manual** ou de uma desqualificação no funil.
- Cadastro manual (ZC-52): `POST /api/{slug}/settings/garimpeiro/reasons` com `{ texto 3..200 }`
  (`reasonInputSchema`), `garimpeiro.configure` + todas as filiais. Grava `origem: "pessoa"`, autor, `barradas: 0`,
  audita `MotivoDesqualificacao`/`CRIAR`, publica `garimpeiro-reasons-updated` e devolve a lista completa. O texto da
  pessoa é final: **não** passa pela redação da IA. Entra no prompt como qualquer motivo ativo e aparece no
  "Desqualificar" do funil.
- Texto repetido de um motivo ativo (mesmo texto, sem diferenciar maiúsculas; `utils/reason-text.ts`, a mesma regra
  do funil) → 409 `REASON_ALREADY_EXISTS`, com o erro no campo `texto` e o `motivoId` existente em `details`. Sem
  índice único: dois cadastros simultâneos iguais podem passar (como no funil).
- Edição: `PATCH …/reasons/{id}` com `{ texto?, arquivado? }` (ao menos um; os dois juntos aplicam o texto e depois o
  arquivamento). Editar o texto vale para motivo arquivado; mesclado é 404. Texto igual não grava; repetido de
  outro ativo → 409. A origem não muda (no redigido pelo agente, o texto anterior vai para `textoOriginal` se vazio);
  os leads barrados (`garimpagem.desqualificacao.texto`) recebem o texto novo; audita `ATUALIZAR` antes/depois.
- A redação da IA só troca o texto se ele ainda for o da desqualificação: a edição manual feita enquanto a IA
  redigia prevalece.
- Tela: "Novo motivo" abre o formulário inline no topo (consolida no item novo ao salvar); o lápis edita no lugar,
  inclusive na lista virtualizada. O item mostra a origem ("Redigido pelo agente"/"Texto da pessoa"), as empresas
  barradas, o autor e o texto original. O estado vazio oferece o cadastro manual. No celular (ZC-57) o item vira
  coluna: texto, selos e original na largura toda e Editar/Arquivar numa linha própria, à direita. Nas Execuções, o
  resumo da execução ganha linha inteira e quebra em vez de ser cortado.
- Execuções (ZC-66): no detalhe, a candidata descartada por motivo mostra "Descartada: Caiu em motivo de
  desqualificação — "<texto do motivo>" — <detalhe>" (`descarte.motivoId` e `descarte.motivoTexto` no DTO, resolvidos
  em `getRunDetail`; nas listas o texto vem `null`).
- `POST /api/{slug}/leads/{id}/disqualify` com `{ motivoId }` ou `{ texto ≤ 200 }`: só lead garimpado (422
  `LEAD_NOT_GARIMPADO`), uma vez (409). Permissão pela ação: Perdido → `funnel.mark_lost`; Mover/Manter →
  `funnel.move`.
- Ações: **Perdido** (move com o motivo como motivo da perda; já perdido só registra), **Mover** para coluna de
  andamento (o motivo vira a justificativa; coluna que sumiu vale como Manter, com aviso) e **Manter**.
- Grava `leads.garimpagem.desqualificacao` e `clients.garimpagem.barrada`, conta o motivo, cria o evento
  `desqualificacao` no histórico do lead e audita.
- Motivo novo é gravado **na hora**, com o texto da pessoa, logo depois de a ação no funil dar certo (ação recusada
  não deixa motivo órfão); depois da resposta (`runAfterResponse`, uso **Resumo**) a
  IA reescreve ou une a um existente (os vínculos passam para ele). Falhou, fica o texto da pessoa.
- Guarda no `moveScopedLead`: lead garimpado entrando pela rota comum na coluna de "Mover" → 422
  `DISQUALIFY_REASON_REQUIRED`; a tela abre "Desqualificar" antes. Leads não garimpados seguem como sempre.

## Engramind

Agente `zaturno/agente-garimpeiro`, canais `zaturno/garimpeiro/global` e `zaturno/garimpeiro/empresas/<companyId>`,
fora das redes do Atendente e do Assistente. Ver `engramind.md`.

## Plano

Seis features por período (`garimpeiro_{empresas,execucoes}_{dia,semana,mes}`), `min: 0`, ilimitado permitido.
Qualquer uma igual a 0 deixa o recurso indisponível (interruptor bloqueado, aviso na aba). Ver `company-plan.md`.

## Permissões

`garimpeiro.view` (ver a aba, critérios, motivos, memórias e execuções) e `garimpeiro.configure` (sensível,
depende de view, exige todas as filiais). Concedidas por migração auditada (`garimpeiro-permissions`) aos perfis
que já tinham `sales_agent.configure`. Desqualificar usa `funnel.*`; a aba global, `integrations.ai.*`.

## MCP e guias

- Domínio `garimpeiro` (`src/features/mcp/tools/garimpeiro.ts`) espelha as rotas da empresa; a aba global (`/ai/*`)
  fica fora. `funil_desqualificar_lead` (write) no domínio funil.
- Guia de fábrica `garimpeiro` em `/{empresa}/configuracoes/garimpeiro` com os alvos `garimpeiro.*`.

## Decisões registradas

- D1: a migração da ZC-48 (`agent-rename-classificador`) saiu do boot; o nome `garimpeiro` é deste agente.
  Varredura somente leitura no banco local antes de criar: zero ocorrências de dados `garimpeiro` legados.
- D3: fila no Mongo, sem variante Vercel (produção em VPS). Em prévia (`OPEX_PREVIEW`) o agendamento não roda (caso
  de borda da tarefa).
- Escopo de filial de `garimpeiro.view`: os leads desqualificados e as execuções com cliente entregue seguem as
  filiais do perfil (execuções sem cliente entregue aparecem para todos com a permissão). As listas de desqualificados
  (300 mais recentes, com o total) e de motivos (500) são virtualizadas acima de 50 e avisam quando o corte é atingido.
- Campos novos em `clients`/`leads` chamam `garimpagem`, não `garimpeiro`.
- ZC-66 (decisões do dono): a conferência independente dos motivos é só o JEV; com ele desligado ou fora do ar,
  vale a conferência obrigatória e registrada do próprio agente, sem chamada extra a outro modelo. A regra de
  vínculo (parceria, revenda etc.) é genérica no roteiro, sem nomes de concorrentes. Os limiares do JEV são dois
  (critérios e motivos), configuráveis na aba global. A semelhança de nome com empresas barradas (franquias,
  unidades) fica com o motivo e os exemplos, não com a duplicidade, que continua por nome exato.
