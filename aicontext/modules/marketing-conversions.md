# Marketing › Conversões

Eventos comerciais configuráveis e histórico de conversões (ZC-95, E04 do épico Marketing). Código em `src/features/marketing/conversions`; telas em `src/features/marketing/components/{settings,conversions}`. Origem, autorização e prazos: `marketing.md`.

A avaliação local nunca envia nada. Os destinos externos são a Meta Ads (ZC-99, `marketing-meta-web.md`), a Meta Ads — WhatsApp (ZC-100, `marketing-meta-whatsapp.md`) e o Google Ads (ZC-98, `marketing-google-ads.md`), que só transmitem depois de ativados e são independentes entre si: o mesmo marco gera uma entrega por destino, com modo, identidade e rotina próprios. Conversion Leads (E10) usam o mesmo contrato, `destination-contract.ts`.

## Eventos

Cada empresa escolhe nome, descrição e o fato do CRM que o evento representa. As sugestões só preenchem o formulário; nada nasce ativo sozinho.

| Acontecimento | Quando conta | Referência |
|---|---|---|
| `criacao_lead` | lead criado, por qualquer caminho | — |
| `submissao_site` | cada formulário recebido de um site, mesmo que reaproveite um lead aberto | site ou formulário |
| `entrada_coluna` | primeira entrada na coluna, movido ou criado nela | chave da coluna de andamento |
| `compromisso` | compromisso do tipo agendado e vinculado a um lead | id do tipo |
| `primeira_cotacao` | primeira cotação da oportunidade | — |
| `venda` | lead convertido com cotação aceita, pelo total dos itens aceitos | — |

- Toda edição efetiva cria uma versão imutável (`marketing_event_versions`, vigência `[inicio, fim)`). A versão guarda a chave e o nome da coluna ou do tipo naquele momento, que não mudam ao renomear ou remover. Vale a versão do instante do fato, mesmo processado depois. Nada anterior à configuração ou à ativação do Marketing é reconstruído.
- A edição envia a `versao` lida; divergência responde 409 `MARKETING_EVENT_CONFLICT`.
- Coluna ou tipo removido ou indisponível deixa o evento em "Requer atenção"; nunca é trocado por outro de mesmo nome. Desativar é sempre possível.

## Do fato à conversão

1. **Fato durável.** O movimento do lead, a cotação aceita e o `LeadEvent` são gravados na mesma transação (também na criação do lead, na mudança automática e na criação da cotação). O evento nasce com a pendência em `LeadEvent.marketing`; o compromisso guarda os fatos em `Appointment.marketing.fatos`. O envio de formulário guarda a dele em `MarketingSubmission.marketing` (ZC-99). Parar logo depois não perde nada. O aceite exige as mesmas linhas, na mesma ordem, com as quantidades e os preços usados no cálculo do total (409 `STALE_QUOTE`), e a mudança no compromisso, o estado lido (409 `STALE_APPOINTMENT`).
2. **Ocorrência** (`marketing_conversions`). Única por `companyId + identidade`, que depende só do fato. Dois eventos sobre o mesmo fato dividem a ocorrência.
3. **Avaliação** (`marketing_conversion_deliveries`, tentativas em `marketing_conversion_attempts`). Confere plano, Marketing ligado, evento ativo, contato único e as autorizações de atribuição **e** de compartilhamento, válidas no instante do fato e agora.

Situações: Pendente, Simulado, Bloqueado (com os impedimentos), Falha, Cancelado e Substituído. Nos destinos externos, também Aguardando comprovação, Prazo encerrado, Recebido pela plataforma e Resultado incerto. A situação da ocorrência é a da avaliação local; a de cada destino vem em `destinos`.

### Correções

- Reabrir a venda cancela a ocorrência; reconverter atualiza **a mesma**, com o valor novo. O histórico fica em `marketing_conversion_revisions`.
- Reagendar só muda a data prevista. Cancelar, trocar o tipo ou o lead do compromisso corrige.
- Mescla: as ocorrências vão ao sobrevivente com o mesmo id. Marco repetido vira um (vale o vigente; entre dois, o mais antigo) e o outro fica guardado em `consolidadaEm`.
- Correção de venda vale mesmo com o Marketing desligado.

## Rotina `marketing-conversoes`

A cada minuto (Integrações › Crons): até 100 itens por fila e 30 s por rodada. Cada item é reservado por 2 min com um token; concluir exige o mesmo token. Falha repete com espera de 1 min a 1 h, até 20 vezes. Fila, tentativa e situação visível da falha mudam na mesma transação: uma parada no meio é retomada. Fatos do mesmo lead são lidos em ordem; os do compromisso, na ordem em que foram gravados. As gravações da fila não mexem em `updatedAt`/`updatedBy` do registro de origem.

A migração `marketing-conversions` cria os índices únicos no boot, antes da rotina.

## Privacidade e prazos

- Contato e origem só ficam na ocorrência com a atribuição autorizada. Encerrar uma autorização bloqueia as ocorrências que a usaram.
- Eliminar os dados de Marketing do contato apaga ocorrências, revisões, processamentos e tentativas e tira da fila os fatos pendentes, pelo lead gravado em cada fato (o compromisso pode já ter mudado de lead); lead, cotação e compromisso ficam. A data do marco no compromisso (`marketing.validoEm`) vira `null`, mesmo com a fila vazia.
- Ocorrências, revisões e a data do marco no compromisso seguem o prazo da **Jornada** e entram na estimativa de impacto da redução; tentativas, o de **Evidências**. A leitura esconde o vencido antes da limpeza (`marketing-retencao`).

## Permissões

`marketing.view` consulta e simula, no alcance do lead; `marketing.configure`, com todas as filiais, cria e altera. O valor só sai para quem tem `quotes.view` sobre o lead. Conversão de compromisso só aparece, no histórico e na prévia, para quem usa a Agenda (`agenda.own`) e vê aquele compromisso (`agendaItemFilter`). `marketing.manage_sends` controla os envios (`marketing-meta-web.md`, `marketing-meta-whatsapp.md`, `marketing-google-ads.md`).

## Telas, rotas e ferramentas

- Configurações › Marketing › Conversões (`/{empresa}/configuracoes/marketing/conversoes`): eventos, sugestões, histórico de versões e simulação.
- Bloco **Conversões** em "Origem e jornada", na ficha e no lead sem cliente.
- `/api/{slug}/marketing/events` (`options`, `{eventId}`, `{eventId}/versions`) e `/api/{slug}/leads/{id}/marketing/conversions` (`{conversionId}`, `simulate`). `simulate` lê os registros reais, resolve a data do fato, a versão e a desativação como a rotina e não grava nada. A data do compromisso é a do vínculo atual com o lead e o tipo (`Appointment.marketing.validoEm`); eliminada ou vencida (`null`), a prévia não acha o fato, e só o compromisso que nunca teve o campo usa a data de criação, sujeita ao mesmo prazo.
- MCP e Assistente: `marketing_eventos_listar|opcoes`, `marketing_evento_ler|versoes|criar|alterar`, `marketing_conversoes_listar`, `marketing_conversao_ler|simular`. Criar e alterar pedem confirmação.
- Tempo real: `marketing-updated` (configuração) e `lead-updated` com `marketing: true` (conversões).

## Contrato dos destinos

Cada destino implementa `DestinationConnector` (destino, modo, capacidades e `processar`) e recebe um `DeliveryRequest`, montado por `services/delivery-request.ts`; nunca os documentos do banco. O simulador local (`LOCAL_CONNECTOR`) usa o mesmo caminho.

- `envelope`: identidade estável, revisão, fato, valor, origem por referência e ajuste. Na versão 2, `origem.caminhoRegistro` é como o fato entrou no CRM e `origem.canalConversao`, o canal comprovado (`null` = sem comprovação).
- `avaliacao`: elegibilidade, impedimentos, autorizações por referência, sinais ausentes e prazo, conforme as `capacidades` do destino.
- `execucao`: modo, situação, número da tentativa e histórico da revisão no destino, por modo.
- `revalidar()`: relê tudo e devolve `envelope` e `avaliacao` novos; obrigatório logo antes de cada transmissão, que usa só esse envelope. `null` = a revisão deixou de valer.

Cada modo tem os próprios resultados positivos (`MODE_RESULTS`): `simulado`; `validado`; `enviado`, `aceito`, `processado` e `atribuido`. A rotina pega o destino local em simulação e os processamentos com vínculo da Meta (`conexaoId`), separados pelo `canal` do conector; os do Google Ads (`google.acaoId`) têm rotina própria.

Destino (canal, conexão, conta e ação) e modo fazem parte da chave do processamento: conectar uma plataforma depois não transmite as simulações antigas. `validacao_externa` é, na Meta, o teste manual do vínculo, sem processamento; no Google Ads, uma entrega avulsa pedida por uma pessoa. Resultado `incerto` precisa ser conferido na plataforma antes de repetir.

## Testes

`__tests__/features/marketing/{conversion-rules,event-definition-service}.test.ts`, `conversion-{settings,history}.test.tsx` e `conversions-mongo.integration.test.ts` (só com `MONGODB_TEST_URI`, replica set descartável).

### Meta — Formulários (ZC-101)

O processador distingue `formularioMeta` de WhatsApp e compartilha a reserva, a proteção das saídas e a conclusão. A mescla une `marcosFormulario`. O histórico distingue o estágio externo, o conjunto e o modo. Veja [Conversion Leads](marketing-meta-conversion-leads.md).

## Painel de Marketing (ZC-102)

A seleção de eventos dos indicadores é por definição na configuração da empresa. Veja [Painel](marketing-dashboard.md).
