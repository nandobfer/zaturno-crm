# Telemetria de produção

`src/lib/analytics/production.ts` exige `NODE_ENV=production` e `ZATURNO_COMPOSE_PROJECT=zaturno` no servidor.
O Compose injeta o nome do projeto (`COMPOSE_PROJECT_NAME`) no `app`. Prévia com outro nome fica sem coleta,
mesmo usando a imagem de produção. Uma mudança no nome do projeto exige rever a condição e o alvo.
Infraestrutura para o operador: sem capacidade nova por perfil, ferramenta de agente ou API pública. As regras
de acesso, auditoria e escopo das operações do CRM permanecem nas rotas e serviços.

## Umami

O layout raiz carrega uma vez o `script.js` de `analytics.nandoburgos.dev` em `zaturno.com.br`, por `next/script`
(`afterInteractive`). O identificador público está em `umami.ts`. Coleta automática desligada, Do Not Track
respeitado, sem replay ou identificação. Ao ficar pronto e nas mudanças de `usePathname`, o componente envia
um objeto explícito ao `track`: site, domínio e caminho reconstruído com nomes fixos. Ex.: uma ficha fica
`/crm/clientes/detalhe`. Páginas fora do catálogo são ignoradas. Não enviar título, referrer, filtros, fragmentos,
identificadores, propriedades de formulário, conteúdo de mensagens nem dados de resposta.

Após o carregamento do script, o interceptor do axios do CRM usa somente POSTs 2xx com `success: true` em páginas
reconhecidas. Acrescenta apenas o nome definido em `operations.ts`: `account_register`, `company_setup`,
`client_create`, `lead_create`, `proposal_issue`, `campaign_create`, `campaign_start`, `task_complete` ou
`checkout_start`. O último mede abertura de checkout, sem inferir pagamento. Falha ou bloqueio do script não
interrompe o uso do CRM. O servidor do Umami recebe os metadados normais de uma conexão HTTP.

## Prometheus

`src/instrumentation.ts` inicia o coletor no Node persistente. Alvo `http://zaturno-app-1:9464/metrics` na rede
externa `prometheus-network`, sem publicar 9464 no host. Apenas `GET /metrics` do socket `192.168.176.10`
(inclusive IPv4 mapeado em IPv6); cabeçalhos de proxy não participam. Se o IP mudar, revisar a lista de acesso.

- `zaturno_operations_total{operation,outcome}`: chamadas por resultado (`success`, `redirect`, `rejected` para
  4xx, `error` para 5xx ou falha do canal, `aborted` para conexão encerrada antes da resposta completa).
- `zaturno_operation_duration_seconds{operation}`: histograma cumulativo com `_bucket`, `_sum` e `_count`.
  A API inclui o tempo de transmissão de streams. `node:diagnostics_channel` observa `/api/` na porta `PORT`
  do app, incluindo recusas anteriores aos handlers. Usa o catálogo de POSTs acima e os grupos `auth`, `webhook`,
  `mcp`, `api_read` (GET/HEAD) e `api_write` (demais métodos).
- `whatsapp_meta` e `whatsapp_web` medem chamadas reais aos adaptadores dentro de `sendOutbound`, depois das
  guardas e da idempotência. Medem aceite ou falha do envio, sem confirmar entrega ao destinatário. São operações
  distintas das requisições HTTP que podem originá-las.
- `zaturno_process_cpu_seconds_total`, `zaturno_process_uptime_seconds`, `zaturno_process_resident_memory_bytes`,
  `zaturno_heap_used_bytes` e `zaturno_heap_total_bytes`: recursos do processo lidos a cada coleta.

Agregados em memória por processo, reiniciados com ele. Exemplo de taxa de falhas por operação:
`sum by (operation) (rate(zaturno_operations_total{outcome="error"}[5m]))`.

`ads_origem` (ZC-93) conta a origem publicitária por oportunidade criada, com os motivos da ausência em `zaturno_ads_origem_ausente_total{motivo}`; `ads_origem_retomada` mede as retomadas. Ver `marketing.md`.

`ads_conversao` (ZC-95) conta cada conversão avaliada pela rotina **uma vez** (`avaliacaoContadaEm`), na primeira conclusão, depois de gravada (simulado = `success`, bloqueado = `rejected`, falha = `error`). `zaturno_ads_conversao_fatos_total{resultado}` separa simulado, bloqueado, duplicado e falha; `zaturno_ads_conversao_tentativas_total{modo,resultado}` conta também as repetições e reavaliações; `zaturno_ads_conversao_atraso_seconds` mede do fato à avaliação. Ver `marketing-conversions.md`.

`ads_lead_ads` (ZC-96) conta cada envio de formulário da Meta que chegou ao funil, com a duração desde o recebimento. `zaturno_ads_lead_ads_total{resultado}` conta uma vez por transição gravada: recebido, consultado, criado, reaproveitado, recuperado e as pendências; `zaturno_ads_lead_ads_funil_seconds` mede do recebimento ao funil. Ver `marketing-lead-ads.md`.

`ads_meta_whatsapp` (ZC-100) conta cada marco em transmissão **uma vez**, na primeira conclusão (`metaContadaEm`), seja qual for o vínculo ou a repetição (as tentativas contam todas) (aceito = `success`; bloqueado e expirado = `rejected`; falha e incerto = `error`). Envio interrompido e recuperado conta como `incerto`, e a conferência humana garante o marco no total antes do aceite; nos dois casos sem duração, que não é conhecida. Os marcadores ficam sempre na ocorrência que vale depois de uma mescla (`consolidadaEm`). `zaturno_ads_meta_whatsapp_fatos_total{resultado}`, `_aceitos_total` (primeiro aceite de cada marco, `metaAceitaEm`, mesmo depois de um bloqueio; use este sobre a soma de `_fatos_total` para a taxa de aceite), `_bloqueios_total{categoria}`, `_tentativas_total{modo,resultado}` (separa simulação, teste e transmissão), `_http_total{resultado}` e `_atraso_seconds`. Categorias fixas, sem identificadores. Ver `marketing-meta-whatsapp.md`.
`ads_google` (ZC-98) mede cada tentativa, da reserva à resposta do Google ou à conclusão sem chamada, inclusive as que voltam à fila (`aguardando` = `rejected`); `zaturno_ads_google_tentativas_total{resultado}` conta as mesmas. Num lote recuperado depois de uma parada, a duração vai no máximo até o tempo limite da chamada. O resultado que o Google informa depois do aceite fica em `zaturno_ads_google_processamentos_total{resultado}`. `zaturno_ads_google_fatos_total{resultado}` conta cada marco **uma vez** por destino, no primeiro resultado final, seja qual for a revisão ou a repetição (`googleContadas` na ocorrência); o processamento que vem depois de outro resultado soma em `_recuperacoes_total`, sem contar outra venda. `_atraso_seconds` vai do marco ao processamento confirmado; `zaturno_ads_google_chamadas_total{tipo,resultado}` conta as chamadas HTTP (envio, validação, consulta e descoberta). Sem conta, ação, empresa ou id. Ver `marketing-google-ads.md`.

`ads_meta_web` (ZC-99) segue as mesmas regras, com marcadores próprios (`metaWebContadaEm`, `metaWebAceitaEm`): `zaturno_ads_meta_web_{fatos,aceitos,tentativas,http,falhas,sinais_ausentes,chave_comum}_total` e `_atraso_seconds`. `chave_comum` mede se o identificador do Pixel estava disponível, não se a Meta deduplicou. Ver `marketing-meta-web.md`.

`ads_formulario` (ZC-94) mede do recebimento do formulário ao primeiro resultado comercial gravado (nova ou reaproveitada = `success`, pendente ou bloqueada = `rejected`); `ads_formulario_retomada` conta as retomadas. `zaturno_ads_formulario_{recebidos,instalacoes,resultados,rejeicoes,pendencias}_total` usam categorias fixas. Ver `marketing-sites.md`.

`ads_referencia` (ZC-97) mede cada associação da referência do site no WhatsApp (vinculada ou repetida = `success`, sem_vinculo = `rejected`, falha = `error`). `zaturno_ads_referencia_{emitidas,resgatadas}_total`, `_rejeicoes_total{motivo}`, `_tentativas_total{resultado}` e `_atraso_seconds` usam categorias fixas. Emitidas menos resgatadas não é perda: nem todo visitante envia a mensagem. Ver `marketing-sites.md`.

### Meta — Formulários (ZC-101)

`ads_conversion_leads` mede a duração em segundos. `zaturno_ads_conversion_leads_*` separa fatos elegíveis, aceites, recuperações, bloqueios de identidade ou prazo, tentativas por modo, HTTP por modo e resultado e atraso da transmissão em segundos. Aceites / elegíveis usa apenas produção; os marcadores acompanham a ocorrência após mescla. Veja [Conversion Leads](marketing-meta-conversion-leads.md).

## Painel de Marketing (ZC-102)

`ads_painel` mede consultas e solicitações de recuperação; `ads_reconciliacao` mede as execuções semanais. Rótulos fechados, sem filtros, empresa, URL ou identificadores. Reconsultas automáticas têm categoria própria. `zaturno_ads_reconciliacao_total` separa os resultados da rotina. A razão recuperada/elegivel de `zaturno_ads_painel_total` usa o primeiro aceite após falha de transmissão por entrega (marco, revisão, destino e modo); exclui falha posterior ao aceite, simulação e validação. O pedido de reprocessamento é contado à parte.
