# Marketing › Meta Ads — WhatsApp

Devolve à Meta os resultados comerciais dos anúncios que abrem conversa no WhatsApp (Click-to-WhatsApp, ZC-100, E07 do épico Marketing). Código em `src/features/marketing/conversions/destinations/meta-whatsapp`; telas em `src/features/marketing/components/meta-whatsapp`. Origem e autorização: `marketing.md`. Ocorrências, rotina e contrato dos destinos: `marketing-conversions.md`.

Três informações nunca se confundem: a **origem** (qual anúncio trouxe o contato), o **resultado** (o fato do CRM) e o **canal** (onde o resultado aconteceu). Venda de anúncio fechada na loja fica no histórico e não é enviada.

## Contrato da Meta

Conversions API for Business Messaging, Graph `v27.0` (`META_ADS_API_VERSION`), separada da versão do atendimento.

- Envio: `POST /{datasetId}/events` com `action_source: business_messaging`, `messaging_channel: whatsapp`, `whatsapp_business_account_id` e `ctwa_clid`. `event_time` é o instante do fato. Nenhum nome, telefone, e-mail ou texto sai do CRM.
- Eventos: `QualifiedLead` (`entrada_coluna`) e `Purchase` (`venda`, com o total dos itens aceitos). A compatibilidade é pelo acontecimento, não pelo nome do evento.
- Prazo: 7 dias depois do fato. Permissões da credencial: `whatsapp_business_management` e `whatsapp_business_manage_events`, além do nível de acesso da Marketing API e da leitura dos anúncios da conta.
- A Meta **não deduplica** eventos de mensageria: a unicidade é do CRM.

## Vínculo (`marketing_meta_whatsapp_connections`)

Número oficial, conta de anúncios, conjunto de dados já existente, credencial própria (cifrada, nunca devolvida) e eventos ligados. A empresa pode ter vários, mas só um transmite por número. A credencial do atendimento nunca é usada nem alterada.

| Modo | Comportamento |
|---|---|
| `simulacao` | padrão do cadastro; avalia e monta o evento sem chamar a Meta |
| `transmissao` | envia os fatos posteriores à ativação |
| `pausado` | não recebe fatos novos nem envia os pendentes |

- **Só "Ativar transmissão" transmite.** Cadastrar, verificar, testar e reconectar nunca ativam. Simulações não viram envios: o modo faz parte da chave do processamento.
- **Verificar** confere número, conta do WhatsApp, conjunto de dados, conta de anúncios e permissões. O que a Meta não deixa confirmar fica "Não foi possível confirmar" e impede ativar. O conjunto de dados é lido por `GET /{wabaId}/dataset`; o CRM nunca cria um. Indisponibilidade, resposta malformada ou lista incompleta não muda nada: só a busca concluída, com a soma igual ao total anunciado em qualquer página, prova que um ativo não está lá.
- Trocar um ativo ou a credencial apaga a verificação e pausa. Credencial recusada, permissão negada ou associação divergente deixam o vínculo em "Requer atenção"; corrigido, exige ativar de novo.
- Cada evento ligado tem vigência: vale o mapeamento do instante do fato.
- Edição, ativação e pausa enviam a `revisao` lida; divergência responde 409 `META_CONNECTION_CONFLICT`.
- **Testar** envia um clique fictício com o código da aba Testar eventos. "Recebido" confirma só o recebimento. Leva a `revisao` exibida: se o vínculo mudar antes ou durante o teste, responde 409 e o resultado não é gravado no destino novo.
- **Ativar pela tela exige prova da confirmação**: `POST {id}/activate/confirmation` devolve `confirmacao`, aleatória, válida **uma vez**, por 5 minutos, para este login (`session.user.loginId`), o vínculo e a revisão. O vínculo guarda só o resumo (`confirmacaoAtivacao`), consumido na mesma gravação que ativa, que confere de novo a revisão e o prazo, este pelo relógio do banco (403 `ACTIVATION_NOT_CONFIRMED` se venceu ou já foi usado, mesmo com o vínculo ativo); pedir outra substitui a anterior. Login de antes da ZC-100 não tem identidade e recebe 403 `SESSION_RENEWAL_REQUIRED` (sair e entrar de novo). No MCP e no Assistente vale a confirmação obrigatória da ferramenta.

## Comprovação do canal (`marketing_conversion_evidence`)

Mudar de coluna ou aceitar a cotação não prova onde o cliente decidiu. No detalhe da conversão, a pessoa aponta a conversa, o anúncio que a abriu e a mensagem recebida em que o cliente confirmou. A mensagem precisa estar **entre o anúncio e o resultado**. O servidor confere empresa, lead (e absorvidos), contato, conversa e horários ao gravar, relendo interação e autorização na mesma transação (409 `EVIDENCE_CONFLICT` se mudaram), e de novo antes de enviar. Só referências são guardadas; o horário do fato não muda. Vale para uma revisão. "Em outro canal" encerra sem envio.

Sem comprovação, só o envio espera: funil, cotação e venda seguem normais. Depois de enviado ou incerto, a comprovação não muda. Quando há várias interações, nenhuma é escolhida sozinha.

## Elegibilidade

`assessMetaCase` (puro) soma as regras do canal às da ocorrência, iguais na simulação e no envio. Falta só a comprovação = **aguardando**; prazo encerrado = **expirado**; qualquer outro impedimento = **bloqueado**. Textos em `IMPEDIMENT_LABELS` e orientação em `IMPEDIMENT_GUIDANCE`.

- WhatsApp Web, mensagem sem anúncio, site, importação e eco: origem ou canal incompatível.
- Número em mais de uma empresa sem anunciante confirmado: `vinculo_inconclusivo`. O clique descartado na captura não é reconstruído.
- A conta e o número que receberam o clique precisam ser os do vínculo.
- O anúncio do clique precisa ser da conta de anúncios do vínculo, lido na Meta antes do envio: de outra conta, `anunciante_divergente`; sem confirmação, `anunciante_nao_comprovado`. A simulação não consulta a Meta e não antecipa esses dois.

## Envio único (`marketing_meta_dispatches`)

Reserva compartilhada por **todas** as rotas Meta (a Meta Ads, `marketing-meta-web.md`, esta e as próximas), em `conversions/services/meta-dispatch.ts`. Todo conector Meta chama `beginDispatch` na transação que registra a intenção e `settleDispatch` com o resultado. Índice único por empresa e ocorrência, qualquer que seja a conexão, o evento ou a revisão; a mescla une os envios.

| Envio anterior | Efeito |
|---|---|
| nenhum ou `livre` | envia |
| `transmitindo` | espera |
| `aceita` | bloqueia: `ja_transmitido`, ou `revisao_transmitida` se a venda foi corrigida |
| `incerta` | bloqueia até a conferência |

A chamada sai fora da transação, depois de `revalidar()`. Consentimento, vínculo e configuração do Marketing são escritos na transação da intenção: revogar, pausar, editar ou desligar o compartilhamento ao mesmo tempo desfaz o envio. `revalidar()` relê também plano, finalidades e prazos.

`transmitidaEm` ("Enviado em" e última transmissão do diagnóstico) é gravado logo antes do POST, na transação de saída que escreve outra vez em consentimento, vínculo e configuração: uma pausa, revogação ou desligamento concluído até ali impede a chamada e não deixa horário. A reserva e a consulta do anúncio não contam como envio.

A mesma transação registra a chamada em curso em `marketing_meta_departures` (`conversions/services/meta-departure.ts`, relógio do banco), com o vínculo e as autorizações usadas. O registro é só da chamada: a mescla ou a eliminação podem apagar o envio lógico, não ele. Sai quando a chamada termina; se o processo parar, vence e o índice TTL de `ate`, instalado pela migração, o apaga. **Pausar, editar, reconectar, desligar o compartilhamento e revogar gravam a mudança e só respondem quando as chamadas já autorizadas terminam** (`awaitDepartures`): nenhuma começa depois da resposta. Pausar, editar e reconectar esperam só as do vínculo; revogar (na tela ou pelo site do cliente), só as cobertas pelas autorizações encerradas; desligar o compartilhamento, todas as da empresa. Costuma levar o tempo de uma chamada; se o processo que enviava parou, até 25 s. Se o banco demorar mais de 3 s para confirmar a saída, a chamada não é feita e volta para a fila. Uma rota nova que impeça envios, ou um conector Meta novo, segue o mesmo par.

Credencial ou permissão recusada só põe o vínculo em atenção se ele ainda estiver na revisão usada na chamada.

### Falhas

- Limite e rede (a requisição não saiu): repete com espera.
- Tempo esgotado, erro 5xx, 2xx sem `events_received` ou processo interrompido (mais de 2 min): **incerto**. Nunca é repetido sozinho. A pessoa confere no Gerenciador de Eventos e responde "A Meta recebeu" ou "Não recebeu"; só a segunda libera outro envio, dentro do prazo. A resposta leva a `tentativa` mostrada: uma confirmação antiga não vale para a tentativa seguinte. Se a venda foi corrigida, o envio incerto da versão anterior continua no detalhe até a conferência; depois dela, só a versão atual é reavaliada.
- Recusa: falha definitiva, sem o texto da Meta. Reprocessar é manual (bloqueado ou falha).

"Recebido pela plataforma" não quer dizer atribuído ao anúncio.

## Rotina

`marketing-conversoes` avalia primeiro o destino local e depois os da Meta, com orçamento próprio de 30 s. A falha da Meta não afeta a avaliação local, o funil nem o atendimento.

## Privacidade

Revogar a atribuição bloqueia o que não saiu e apaga a comprovação do WhatsApp, achada também pela interação que ela guarda (a ocorrência pode ainda não ter sido avaliada). Eliminar apaga também comprovações e envios. Comprovações seguem o prazo de **Evidências**; envios vivem com a ocorrência. Token, `ctwa_clid`, conteúdo e resposta da Meta nunca vão para DTO, log, auditoria ou tempo real.

## Permissões

| Ação | Permissão |
|---|---|
| Ver vínculos | `marketing.view` ou `marketing.configure` |
| Diagnóstico e simulação | `marketing.view`; os números contam só os leads ao alcance (`funnel.view`) |
| Cadastrar, editar, reconectar, verificar | `marketing.configure`, com todas as filiais |
| Testar, ativar, pausar | `marketing.manage_sends`, com todas as filiais |
| Comprovar, reprocessar, conferir | `marketing.manage_sends` no alcance do lead; no WhatsApp, também `conversations.view` na conversa |

## Rotas e ferramentas

As mutações pela tela exigem a origem exata do CRM e `application/json` (`assertTrustedMutation`).

- `/api/{slug}/marketing/meta-whatsapp/connections` (`options`, `{id}`, `{id}/verify|reconnect|test|activate|activate/confirmation|pause|diagnostics`).
- `/api/{slug}/leads/{id}/marketing/conversions/{conversionId}/evidence`, `/meta/simulate`, `/meta/{deliveryId}/reprocess` e `/resolve`.
- MCP e Assistente: `marketing_meta_whatsapp_listar|ler|opcoes|configurar|diagnostico|verificar|simular|testar|ativar|pausar|reprocessar`. Cadastrar, trocar a credencial, comprovar e conferir um resultado incerto ficam só na tela.
- Tela: `/{empresa}/configuracoes/marketing/meta-whatsapp` e o detalhe da conversão em "Origem e jornada".

## Telemetria

Operação `ads_meta_whatsapp`. Ver `telemetry.md`.

## Homologação (pendente, exige autorização)

Com conta real: cadastrar, verificar, testar com o código da aba Testar eventos, conferir o recebimento e só então ativar. Confirmar na documentação vigente a versão da Graph, as permissões e se `test_event_code` é aceito em eventos de mensageria.

## Testes

`__tests__/features/marketing/meta-whatsapp-*.test.ts(x)`; `meta-whatsapp-mongo.integration.test.ts` só roda com `MONGODB_TEST_URI` (replica set descartável).

## Painel de Marketing (ZC-102)

Reprocessar na ficha exige confirmação com o modo e o vínculo e envia `tentativas` e `situacao` da leitura para detectar conflito. Veja [Painel](marketing-dashboard.md).
