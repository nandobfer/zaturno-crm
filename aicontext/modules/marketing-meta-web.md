# Marketing › Meta Ads

Devolve à Meta, pela Conversions API, os formulários enviados nos sites e os resultados comerciais do CRM (ZC-99, E06 do épico Marketing). Código em `src/features/marketing/conversions/destinations/meta-web`; o que é comum aos conectores da Meta, em `destinations/meta`; telas em `src/features/marketing/components/meta-web`. Sites e consentimento: `marketing-sites.md`. Ocorrências, rotina e contrato: `marketing-conversions.md`. Anúncios que abrem conversa: `marketing-meta-whatsapp.md`. Formulário instantâneo da Meta não passa por aqui.

## Contrato da Meta

- `POST /{datasetId}/events`, Graph `v27.0` (`META_ADS_API_VERSION`), token só no cabeçalho. **Um evento por chamada**: o aceite é de cada um.
- `event_time` é o instante do fato. Prazo: 7 dias.
- `event_id`: o `submissaoId` no formulário; `crm-{id da ocorrência}` nos demais. Não muda entre tentativas.
- `action_source` vem do canal comprovado, nunca de suposição:

| Canal | `action_source` |
|---|---|
| site (só com o envio recebido) | `website` |
| telefone, loja, e-mail | `phone_call`, `physical_store`, `email` |
| automático, outro | `system_generated`, `other` |
| WhatsApp | não sai por aqui |

- E-mail e celular saem só em SHA-256, já normalizados. Página, User-Agent, `_fbc` e `_fbp` só acompanham o evento do site e são do visitante; o IP nunca é guardado nem enviado. Compra leva valor e moeda da cotação aceita.

## Fatos

- **Formulário enviado** (`submissao_site`): um por envio, mesmo que reaproveite um lead aberto. Escolhe-se o site ou o formulário no evento. O fato nasce em `MarketingSubmission.marketing`, na conclusão do envio, com o horário em que o site o aceitou. Se esse horário só chega com a origem, no complemento, os eventos e os destinos passam a ser os daquele instante, na mesma transação e na mesma revisão: a fila que deixou de valer fica `substituido` e a que falta é criada. Se nenhum evento valia, a ocorrência é cancelada (`horario_corrigido`).
- `criacao_lead` de um lead que nasceu de formulário é bloqueado (`formulario_ja_registrado`): o envio já o representa.
- Fato do CRM (coluna, compromisso, cotação, venda) espera a pessoa informar o canal no detalhe da conversão.

## Vínculo (`marketing_meta_web_connections`)

Conta de anúncios, empresa dona, conjunto de dados, credencial própria (cifrada, nunca devolvida), sites atendidos, situação do Pixel e eventos ligados, cada um com o nome do evento da Meta. A empresa pode ter vários.

| Modo | Comportamento |
|---|---|
| `simulacao` | padrão do cadastro; avalia e monta o evento sem chamar a Meta |
| `transmissao` | envia os fatos posteriores à ativação |
| `pausado` | não recebe fatos novos nem envia os pendentes |
| `revogado` | credencial apagada, sem volta; o histórico fica |

- **Destino do fato** (`routeFact`): formulário vai só ao vínculo que atende o site. Fato do CRM vai ao vínculo do site que trouxe o lead ou, se nenhum o atende, ao vínculo sem sites. Lead **sem site de origem**: só ao vínculo sem sites ou ao que marcou "Enviar também resultados de leads sem site de origem" (`semSite`). O alcance tem vigência (`alcance`, `[desde, ate)` por origem atendida), e o fato segue o do instante dele: site novo ou `semSite` ligado valem só a partir da edição, então uma venda pendente em outro vínculo não vira disputa. Passar de "sem sites" para um site escolhido, ou o contrário, mantém as vendas pendentes dos sites que o vínculo continua atendendo; o que ele deixa de atender para na hora, e voltar a atender vale só dali em diante. Alcance, mapeamentos e ativação começam a valer no instante da gravação, não no do pedido. A ativação e a edição recusam a sobreposição usando o próprio `routeFact` (`sharedFacts`): por site e sem site, comparando a regra do evento, não o id dele. Se um evento for alterado depois e dois vínculos passarem a disputar, o fato fica `destino_ambiguo`. Ativar e editar rodam um por vez na empresa (disputam `marketing_settings.usos`): de duas ativações sobrepostas ao mesmo tempo, uma recebe 409.
- **O destino é conferido de novo** antes da reserva e antes da chamada: se o vínculo não transmite mais aquele fato (reativado depois dele, sem o site ou sem o evento), o processamento fica `fora_da_transmissao`.
- **Verificar** confere acesso à conta e ao conjunto de dados, empresa dona, associação entre os dois, permissões e o Pixel. O que a Meta não confirma fica "Não foi possível confirmar" e impede ativar. Falha temporária não muda nada.
- **Testar** envia uma pessoa fictícia com o código da aba Testar eventos. O código nunca é gravado nem usado num envio real.
- Ativação com prova de uso único, revisão (409 `META_CONNECTION_CONFLICT`), espera das chamadas em curso e atenção: iguais às da Meta Ads — WhatsApp.
- **Auditoria da ativação**: gravada em `marketing_activation_audits` na mesma transação (única por vínculo, revisão e ação); se falhar, nada é ativado. `audit_logs` é capped e não aceita transação, então o evento é copiado para lá em seguida, e a rotina `marketing-conversoes` repete a cópia que faltar.
- Revogar apaga a credencial no CRM; o token continua válido na Meta até ser invalidado lá.

## Pixel e contagem dupla

A Meta reconhece o evento do Pixel e o do servidor como um só com o mesmo conjunto de dados, nome e identificador, em até 48 h. Com o Pixel marcado como existente, o envio é bloqueado se:

- o Pixel, do cadastro ou declarado pelo site, é de outro conjunto de dados (`pixel_divergente`);
- o site mediu com outro nome de evento (`pixel_evento_divergente`);
- o site não declarou o Pixel daquele envio (`pixel_sem_chave`);
- passaram 48 h do fato (`pixel_janela_vencida`).

Um Pixel declarado pelo site vale mesmo que o vínculo diga que não há nenhum.

O código pronto está em Instalar › Pixel, com o Pixel e o evento do vínculo que atende o formulário (`pixelTargets`); vínculo que mude de Pixel ou evento exige copiar de novo. Ele faz duas coisas:

1. No envio, `zaturnoMarketing.envio(id, { pixel: { id, evento } })` devolve o identificador e declara o par (`sinais.pixel`).
2. Depois do sucesso, `zaturnoMarketing.pixelLiberado(envio, callback)` consulta o CRM (`/config`) e entrega o par só com o compartilhamento autorizado **naquele momento**, inclusive se a retirada foi em outro endereço do site ou na ficha do contato, mesmo que só do compartilhamento (`compartilhamentoRevogado`). `null` (retirado ou sem resposta) = o Pixel não dispara. Se a página mudar antes da resposta, só o servidor envia. A confirmação ao CRM segue igual. O disparo é `trackSingle` (evento padrão) ou `trackSingleCustom`, com o envio em `eventID`.

`MarketingConversionDelivery.chavePixel` guarda a situação da chave na avaliação (`presente`, `ausente`, `divergente`, `nao_se_aplica`). A ficha lê esse registro, nunca a configuração atual. O CRM não consegue provar que a Meta deduplicou.

## Envio único

Usa a reserva `marketing_meta_dispatches` e as saídas `marketing_meta_departures` da Meta Ads — WhatsApp: um resultado sai por **uma** rota Meta. Aceito ou incerto numa impede a outra. O motor é um só (`meta/delivery-engine.ts`), com as mesmas falhas: resultado incerto nunca é repetido sozinho.

`MarketingConversionDelivery.canal` separa os conectores; sem `canal`, o processamento é da Meta Ads — WhatsApp. Na rotina `marketing-conversoes`, cada um tem orçamento próprio.

## Privacidade

- Exige as duas autorizações, atribuição e compartilhamento, no instante do fato e agora. A dada num formulário vale só para aquele envio.
- O e-mail vem do formulário e é guardado, cifrado, só com as duas autorizações no recebimento. Origem que chega depois, no complemento, não o recupera.
- Sinais do visitante ficam cifrados em `marketing_web_conversion_evidence`, só com as duas autorizações. Página com e-mail, telefone ou documento no caminho, ou fora dos endereços do site, é descartada.
- Encerrar qualquer uma das duas apaga os sinais e bloqueia o que não saiu. Eliminar apaga também a fila. Prazo: **Evidências**.
- Credencial, dado do contato e resposta da Meta nunca vão para DTO, log, auditoria ou tempo real.

## Permissões

| Ação | Permissão |
|---|---|
| Ver vínculos | `marketing.view` ou `marketing.configure` |
| Diagnóstico e simulação | `marketing.view`; os números contam só os leads ao alcance |
| Cadastrar, editar, verificar, reconectar, revogar | `marketing.configure`, com todas as filiais |
| Testar, ativar, pausar | `marketing.manage_sends`, com todas as filiais |
| Informar o canal, reprocessar, conferir | `marketing.manage_sends` no alcance do lead |

## Rotas e ferramentas

- `/api/{slug}/marketing/meta-ads/connections` (`options`, `{id}`, `{id}/verify|test|activate|activate/confirmation|pause|reconnect|revoke|diagnostics`). Editar é `PATCH`.
- As ações sobre uma conversão são as mesmas rotas da Meta Ads — WhatsApp; o conector vem do processamento.
- MCP e Assistente: `marketing_meta_web_listar|ler|opcoes|configurar|verificar|diagnostico|simular|testar|ativar|pausar|reprocessar`. Cadastrar, trocar ou revogar a credencial, informar o canal e conferir um resultado incerto ficam só na tela.
- Tela: `/{empresa}/configuracoes/marketing/meta-ads` e o detalhe da conversão em "Origem e jornada".

A migração `marketing-meta-web` cria os índices no boot. Os índices de `copiadaEm` nas auditorias, `marketing.proximaEm` nos envios de formulário e `venceEm` nos sinais web atendem às rotinas de conversões e de prazos, que procuram pendências e vencimentos em todas as empresas. Telemetria: operação `ads_meta_web`, em `telemetry.md`.

## Homologação (pendente, exige autorização)

Com conta real: cadastrar, verificar, testar com o código da aba Testar eventos, conferir no Gerenciador de Eventos e só então ativar. Num site com Pixel, conferir ali que os dois avisos aparecem como um evento só.

## Testes

`__tests__/features/marketing/meta-web-*.test.ts(x)` e `__tests__/features/mcp/marketing-meta-web.test.ts`; `meta-web-mongo.integration.test.ts` e `meta-web-activation-mongo.integration.test.ts` só rodam com `MONGODB_TEST_URI` (replica set descartável).

## Painel de Marketing (ZC-102)

Reprocessar na ficha exige confirmação com o modo e o vínculo e envia `tentativas` e `situacao` da leitura para detectar conflito. Veja [Painel](marketing-dashboard.md).
