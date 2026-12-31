# Marketing › Google Ads

Envio das conversões do CRM ao Google Ads pela Data Manager API (ZC-98, E05 do épico Marketing). Código em `src/features/marketing/google-ads`; telas em `src/features/marketing/components/google-ads`. Eventos, ocorrências e contrato dos destinos: `marketing-conversions.md`. Origem, autorização e prazos: `marketing.md`.

**Nada sai do CRM até uma pessoa validar um acontecimento ou ativar um vínculo.**

| Modo | O que faz | Quem inicia |
|---|---|---|
| `simulacao` | avalia só no CRM; padrão de todo vínculo novo ou alterado | rotina |
| `validacao_externa` | manda os dados com `validateOnly`: o Google confere e não registra | pessoa, por acontecimento |
| `transmissao` | registra a conversão no Google Ads | rotina, só em vínculo ativado |

## Aplicativo e conexão

- Um aplicativo OAuth para o CRM inteiro, em Integrações › Marketing (`googleAdsClientId`, `googleAdsClientSecret`), separado do login. O projeto do Google Cloud precisa da Google Ads API, da Data Manager API, dos escopos `adwords` e `datamanager` e do nível de acesso de produção. Com a tela de consentimento em teste, a autorização vence em 7 dias.
- O endereço de retorno é fixo (`/api/integrations/marketing/google-ads/callback`) e sai de `NEXT_PUBLIC_APP_URL`, nunca do `Host`. O `state` vale uma vez, por 10 min, para a mesma pessoa e o mesmo navegador (cookie próprio), com PKCE. A empresa vem da autorização guardada, e acesso e permissão são conferidos de novo na volta.
- `marketing_google_connections` guarda os tokens cifrados. Nenhum token, clique ou identificador do Google sai em resposta, log, auditoria ou ferramenta: contas e ações são citadas pelo id interno.
- Uma renovação de token por vez. Autorização encerrada deixa a conexão em "Reconectar". Reconectar exige a mesma conta Google e mantém os vínculos.
- Desconectar vale na hora. A concessão no Google é uma por conta Google: só é revogada lá quando nenhuma outra conexão, de qualquer empresa, a usa.

## Contas e ações

A leitura (Google Ads API v26) só consulta. Usa ações ativas do tipo importação de cliques (`UPLOAD_CLICKS`). A dona da ação pode ser a gerenciadora; o caminho de acesso (`loginId`) fica separado da dona (`contaId`). Conta sem permissão não impede as demais. Ação que some deixa o vínculo em "Requer atenção". Se o nome, a janela, a contagem ou a ação primária mudarem, a `versao` do vínculo sobe: a ativação aberta antes é recusada. A ativação também confere, na mesma transação, se a conexão ainda é a que foi lida: uma leitura das contas no meio dela responde 409.

A ação também pode ser localizada pelo ID do Google Ads, dentro de uma conta usada. O servidor confere no Google se ela existe na conta dona, está ativa e é `UPLOAD_CLICKS`, e só então a inclui na lista; o ID não volta em nenhuma resposta. Localizar não relê os termos nem o acesso da conta: só tira o aviso `destino_recusado` dos vínculos dessa ação, e os demais avisos ficam.

## Vínculos

`marketing_google_mappings` liga um evento comercial, de uma origem (todos os sites, um site ou um formulário), a uma ação.

- `vigencias` guarda a configuração de cada período. Vale a do instante do fato: conectar, ativar ou retomar nunca alcança o que aconteceu antes.
- A tela usa `situacao: "pausado"` para ocultar **Pausar**. Em simulação, **Retomar** volta à avaliação local. Em transmissão, é preciso confirmar **Ativar envio** novamente.
- `configuracao` sobe quando a origem, a ação ou o ECL mudam. O vínculo volta à simulação e pede nova validação e ativação.
- Ativar exige `marketing.manage_sends` com todas as filiais e carteiras, uma validação aceita da configuração atual e a confirmação da versão lida. Quem ativou responde pelo envio: a permissão dessa pessoa é conferida em cada execução.
- Validar um acontecimento confirma o vínculo e a `configuracao` mostrados (`validacao` do envio). Se mudarem antes do clique, a resposta é 409; se mudarem depois, a rotina bloqueia (`vinculo_alterado`). O envio guarda quem pediu (`solicitadoPor`), e a rotina confere se essa pessoa ainda gere envios e alcança o lead e o compromisso.
- Em cada visita vence a origem mais específica. Se o resultado levar a contas diferentes, o envio é bloqueado (`origem_ambigua`); o CRM nunca envia a todas.

## O que é enviado

- `eventSource`: envio confirmado de formulário do site ou canal comprovado `site` usa `WEB`; canal comprovado `whatsapp` usa `MESSAGE`. Os demais casos, inclusive sem comprovação, usam `OTHER`. O caminho de registro no CRM não comprova o canal.
- Uma visita de formulário precisa de `web.submissaoId`. Uma referência de WhatsApp sem submissão não identifica um formulário. Se faltarem sinais autorizados, o impedimento `sinais_insuficientes` pode ser registrado tanto na conversão quanto no envio.
- `gclid`, `gbraid` ou `wbraid` (um só, sem alteração), do clique mais recente anterior ao fato. São dois prazos: do clique ao fato, a janela da ação; do clique ao envio, 90 dias. Os dois são recalculados em cada avaliação. `utm_source` nunca prova origem no Google. `gbraid` e `wbraid` não vão com dados do contato nem em ação que conta uma por clique.
- Telefone do contato em SHA-256 do E.164, só com conversões otimizadas para leads (ECL) ligadas no vínculo, termos aceitos e ECL ativo na conta dona **no momento do envio** e visita de até 63 dias até o envio. Se a conta deixar de aceitar, o telefone sai do envio com clique; sem clique, o envio é bloqueado (`termos_pendentes`). E-mail de formulário não é guardado nem enviado.
- Data do fato, valor, moeda e `transactionId`: opaco e o mesmo em toda tentativa, revisão ou reconexão daquela ocorrência e ação.
- Só visitas com atribuição **e** compartilhamento autorizados em geral ou no próprio envio que trouxe o clique. A autorização de outro formulário do mesmo lead não libera o clique. A última conferência ocorre depois da renovação do token, na transação que reserva o lote: relê plano, configuração, prazos e autoridade e disputa com revogação, eliminação e desligamento do compartilhamento.

## Rotina `marketing-google-ads`

A cada minuto (Integrações › Crons), até 40 s: primeiro consulta os lotes aceitos, depois avalia e envia, um lote de até 100 por empresa a cada volta e até três por rodada.

- O lote (`marketing_google_requests`) é gravado antes da chamada. Se o processo parar ou o Google não confirmar, os itens ficam **incertos** e nunca são repetidos sozinhos: uma pessoa confere no Google Ads e confirma.
- No aceite, o protocolo cifrado e o horário (`aceitoEm`) são gravados primeiro; depois, cada item vira "aceito" numa transação própria. Se faltar algum, a rotina o retoma antes de consultar o resultado pelo mesmo protocolo, sem reenviar.
- Na recusa e na incerteza, o lote e os resultados dos itens fecham na mesma transação. Uma parada no meio deixa tudo como estava, e a rotina recupera o lote inteiro.
- Lote recusado não registrou nada: o item citado é separado, ou o lote é dividido, e os demais voltam à fila.
- Clique com menos de 6 h espera. Instabilidade repete com espera crescente, até 10 falhas. As cotas do aplicativo (300 por minuto e 100.000 por dia, no horário do Pacífico) são somadas entre as empresas em `marketing_google_quotas`.
- Situação do lote: primeira consulta em 30 min, depois até a cada 60 min, por 24 h. Resultado parcial vale por item; erro sem posição deixa o item incerto.
- **Processado não quer dizer atribuído**: quem decide é o Google Ads.

A API atualiza o valor pelo mesmo `transactionId`, mas não retira a conversão. Marco cancelado ou unificado depois do envio mostra o aviso de correção externa; nunca é enviado valor zero.

## Privacidade e prazos

O conteúdo enviado nunca é guardado. O protocolo do lote fica cifrado. Eliminar os dados do contato apaga as entregas e as tentativas e desfaz a ligação no lote, sem mexer nos demais itens. Lotes seguem o prazo das **Evidências**. O que já foi ao Google não é apagado lá.

## Permissões, telas e ferramentas

- `marketing.configure`, com todas as filiais: conexões, contas e vínculos. `marketing.manage_sends`: validar, repetir, ativar e pausar (pausar também com `marketing.configure`). Envios aparecem só para os leads e compromissos no alcance da pessoa.
- Configurações › Marketing › Google Ads (`/{empresa}/configuracoes/marketing/google-ads`) e bloco Google Ads no diagnóstico da conversão, em "Origem e jornada".
- `/api/{slug}/marketing/google-ads`: `connections/authorize`, `connections/{id}`, `connections/{id}/accounts`, `connections/{id}/actions`, `mappings`, `mappings/{id}`, `mappings/{id}/activate|pause`, `deliveries`, `deliveries/{id}` e `deliveries/{id}/validate|retry`.
- MCP e Assistente: `src/features/mcp/tools/marketing-google-ads.ts` (`marketing_google_*`). Conectar uma conta cria acesso e só acontece na tela.
- Métricas: `telemetry.md`.

## Testes

`__tests__/features/marketing/google-ads-{rules,callback,discovery}.test.ts`, `google-ads-tab.test.tsx` e, só com `MONGODB_TEST_URI` (replica set descartável), `google-ads-mongo.integration.test.ts` e `google-ads-connection-mongo.integration.test.ts`. O Google é simulado; nenhum teste usa uma conta real.

## Painel de Marketing (ZC-102)

Ao repetir, passe `tentativa` devolvida pela leitura. Aceite comprovado impede reenvio mesmo com falha de processamento. Veja [Painel](marketing-dashboard.md).
