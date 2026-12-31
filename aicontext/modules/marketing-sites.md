# Marketing › Sites e formulários

Recebimento de formulários de sites, origem das campanhas na web, gerador de links (ZC-94, E02 do épico Marketing) e ligação do site à conversa do WhatsApp por referência (ZC-97, E03). Código em `src/features/marketing/{sites,links}`; telas em `src/features/marketing/components/{sites,links}`; script em `public/marketing/v1.js`. Jornada, autorização e prazos: `marketing.md`.

O recebimento não envia nada a plataformas de anúncios. Com a Meta Ads ativada, o envio vira uma conversão própria (`marketing-meta-web.md`).

## Cadastro

- **Site** (`marketing_sites`): nome, origens autorizadas (protocolo, domínio e porta exatos; `http` só em localhost) e identificador público. Nasce sem receber.
- **Formulário** (`marketing_forms`): identificador imutável, mapeamento dos campos (`nome`, `celular`, `telefone`, `email`, `cargo`), forma de confirmação, filial e coluna inicial. Nasce pausado. A filial é obrigatória quando a empresa tem filiais.
- Ativar site, formulário ou credencial exige o Marketing no plano. Pausar é sempre possível e interrompe o recebimento comercial.
- A edição envia a `versao` lida; divergência responde 409 `MARKETING_SITE_CONFLICT`. A tela guarda a versão de quando o diálogo abriu, mesmo que a lista atualize por baixo.
- **Credencial privada**: uma ativa por site, guardada só como hash. O valor aparece uma vez. Trocar ou revogar vale na hora. As rotas exigem o `Origin` do CRM, corpo JSON e a prova de `credential/confirmation`: assinada (HMAC), uso único, 5 minutos conferidos no momento da escrita, presa à pessoa, à sessão, ao site e à operação. Recusada, a credencial atual continua valendo. Nenhuma ferramenta de IA a emite, mostra, troca ou revoga.

## Situação do site

| Situação | Quando |
|---|---|
| Aguardando instalação | nenhuma comunicação válida |
| Script detectado | o script falou com o CRM e não há formulário ativo |
| Aguardando formulário | há formulário ativo e nenhum envio confirmado |
| Recebendo formulários | ao menos um envio válido |
| WhatsApp configurado | script detectado e só botões de WhatsApp ativos |
| Requer atenção | problema relatado há menos de 7 dias, destino inválido ou recebimento com pendência |
| Pausado | recebimento interrompido |

A leitura respeita a filial: envio, pendência e problema de um formulário (`marketing_forms.diagnostico`) só aparecem para quem o alcança. `ultimaComunicacaoEm` muda só quando o script lê a configuração ao abrir a página, nunca com um envio nem com a renovação da sessão que ele provoca (`?renovacao=1`). Problema anterior ao último envio visível é dado como resolvido.

O teste local usa dados fictícios, não grava nada e não muda a situação.

## Confirmação do envio

O evento `submit` nunca confirma sozinho; só prepara o identificador e os campos. Confirmam: `zaturnoMarketing.push(["confirmar", id])`, a página de sucesso (depois de um envio na mesma aba), um evento do `dataLayer` (GTM) ou a API do servidor. Formulário na modalidade API recusa a confirmação do navegador.

Cada tentativa tem o próprio identificador. No `submit`, o site lê `zaturnoMarketing.envio(id)` e o devolve na confirmação (`{ submissaoId }`; no GTM, `zaturno: { submissaoId }`). Sem ele, só confirma quando há uma tentativa em aberto; com mais de uma, nenhuma é enviada e o site recebe o problema `confirmacao_ambigua`. A página de sucesso segue a mesma regra: o site indica o envio aceito em `?zt_envio=<submissaoId>` (o valor do campo oculto `zaturno_submissao`).

O script nunca cancela o envio original, não lê senha nem campo sem mapeamento e contém as próprias falhas. Carrega de forma assíncrona: um formulário enviado antes de a configuração chegar não é capturado pelo navegador. Quando nenhum envio pode se perder, use a API.

## API pública

Em `/api/entrada/v1/{slug}/marketing/sites/{siteId}/`, na especificação OpenAPI:

| Rota | Canal |
|---|---|
| `config`, `diagnostico`, `consentimento` | navegador (origem autorizada; sessão temporária de 2 h nas gravações) |
| `transferencia`, `transferencia/resgatar` | navegador (sessão temporária) |
| `whatsapp/referencias` | navegador (sessão temporária) |
| `consentimento/revogar` | comprovante, ou envio com a credencial privada |
| `formularios/{formId}/captura` | navegador |
| `formularios/{formId}/submissoes` | servidor do site, com `Authorization: Bearer zms_…` |

- `Origin` não prova quem envia: o canal do navegador é complementado por sessão assinada, limites por minuto e deduplicação. Para comprovar a origem do envio, use a API.
- Corpo até 64 KB e só os campos do contrato: empresa, filial, responsável e lead nunca são aceitos.
- O recebimento responde sempre 202 com o mesmo corpo, sem dizer se havia contato, cliente, lead ou descadastro.
- Empresa, site ou formulário desconhecido responde 404; pausado, 409; excesso, 429 com `Retry-After`.

## Do envio à oportunidade

1. **Reserva**: `marketing_submissions` é única por `companyId + siteId + identificador`. O mesmo envio repetido, ou pelos dois canais, é um só; com outra pessoa, 409 `SUBMISSION_CONFLICT`. O segundo canal só pode completar a origem que faltou.
2. **Contato**: celular pelas regras do CRM. Só correspondência única é aceita. Contato ou cliente descadastrado encerra como bloqueado, sem guardar os dados.
3. **Oportunidade**: reaproveita a aberta ou cria por `createLead`. Filial e responsável do cliente prevalecem sobre os do formulário. `Lead.submissaoOrigemId` é único: a retomada volta ao mesmo lead, mesmo encerrado ou mesclado.
4. **Origem**: associada depois, à parte. Falha nela não desfaz o comercial.

**Pendências**: sem celular, só telefone fixo, número em mais de um cadastro, contato arquivado, filial ou coluna indisponível e falha repetida. Ficam em "Requer atenção" até a pessoa escolher o contato (entre os do mesmo número), corrigir o celular, reprocessar ou descartar. A lista não mostra dados pessoais; abrir um recebimento exige `marketing.configure`, `clients.view` e `funnel.view`.

**Prazos** (`SUBMISSION_RETENTION`): dados da pendência por 30 dias, cifrados; registro mínimo contra repetição por 90 dias. Concluído o envio, os campos são apagados.

A rotina `marketing-retencao` retoma envios parados e descarta os vencidos.

## Consentimento e origem na web

- Sem autorização de atribuição, ou com o Marketing desligado, o script não lê nem guarda parâmetro publicitário. **O envio comercial continua.**
- **A autorização guardada não basta**: em cada página, o script só lê, guarda ou preenche o campo oculto depois que o site informa a escolha atual e com a coleta ligada na empresa. Coleta desligada apaga o que estava guardado. Envio confirmado antes da escolha (página de sucesso) segue na hora sem origem; ela é acrescentada ao mesmo envio se a autorização vier na mesma aba em até 30 minutos, só com as visitas anteriores a ele. Depois do recebimento, a aba guarda só um recibo assinado (`complemento`), sem os dados da pessoa. Tentativa não confirmada e recibo saem do `sessionStorage` em 30 minutos, por temporizador e ao abrir a página.
- O comprovante devolve as `finalidades` concedidas. `_fbc` e `_fbp` só são lidos com o compartilhamento concedido, e o servidor os descarta sem ele, também pela API. Quando a empresa ou o visitante retira só o compartilhamento, eles saem do navegador e dos campos ocultos na hora.
- Comprovante revogado ou vencido: o envio é recebido e a origem não é gravada, nem na fila. Gravação e revogação disputam o mesmo registro (`marketing_web_manifestations`) em transação.
- O CRM valida a versão do texto e devolve um comprovante assinado, com o horário do servidor. Só contam visitas posteriores a ele.
- A autorização vale **só para os envios que trazem o comprovante** (`MarketingConsent.submissaoId`), nunca para a situação geral do contato: quem preenche pode digitar o telefone de outra pessoa. Recusa ou revogação feita diretamente à empresa prevalece.
- Revogar no site bloqueia o que foi guardado e o que ainda chegar com o mesmo comprovante (`marketing_web_manifestations`). Telefone nunca é aceito para revogar.
- Retirar só o compartilhamento na ficha marca `compartilhamentoRevogadoEm` nos comprovantes do contato: a origem continua, mas `/config` devolve `compartilhamentoRevogado`, o navegador apaga `_fbc`/`_fbp`, o Pixel não dispara e nenhum envio com eles é compartilhado.
- Revogar ou eliminar o contato no CRM também invalida os comprovantes dele. Funciona sem a chave de criptografia.
- Armazenamento no navegador: até 90 dias, limitado pelos prazos globais. Guarda `utm_*`, `zt_conjunto*`, `zt_anuncio*`, `gclid`, `gbraid`, `wbraid`, `fbclid`, a primeira visita e as 19 mais recentes e, só com autorização de compartilhamento, `_fbc` e `_fbp`. Nunca a URL completa.
- **Entre endereços autorizados do mesmo site**, os links levam `zt_origem`, um código aleatório; a origem fica cifrada em `marketing_transfers` por 5 minutos, só no destino, e fica presa à primeira autorização que a resgata. Essa autorização pode repetir o resgate (a página pode fechar antes da resposta) até enviar `aplicada: true`, que apaga o registro. A reserva confere as duas autorizações (saída e destino) na mesma transação e disputa com a revogação o registro da manifestação: revogar antes impede a reserva, revogar depois a apaga. As duas são relidas logo antes da resposta, que sai sem origem se alguma foi revogada nesse intervalo. O destino retira o código da URL e só resgata com o comprovante emitido nele (o endereço vai assinado no comprovante); o CRM confere as finalidades e os textos antes de entregar as visitas. Se a gravação da saída ainda não terminou, repete até o prazo do código, também nas páginas seguintes da aba. Revogar no destino descarta o código e a resposta em trânsito. O prazo é o do endereço de saída. Redirecionamento por código usa `zaturnoMarketing.transferir(url)`. Terceiros nunca recebem código.
- Na jornada: canal **Site**, classe `campanha_site`. A plataforma vem do identificador de clique, nunca de `utm_source`. Identificadores de clique ficam cifrados em `marketing_evidence`. Macro não substituída é ignorada e id nunca vira nome.

- **Sinais da conversão** (`sinais`, ZC-99): horário do aceite, página sem parâmetros, User-Agent, `_fbc`, `_fbp` e `pixel` (`{ id, evento }`), só com o compartilhamento concedido antes do envio. Ficam cifrados em `marketing_web_conversion_evidence`, com o e-mail do formulário. O horário é o da chamada de `confirmar`, mantido nas retentativas; na modalidade API o script não o conhece e vale o recebimento, salvo se o servidor do site informar `em`. Se chegar só no complemento, corrige o envio e a conversão. Código do Pixel: `marketing-meta-web.md`.

## Botões de WhatsApp e referência (ZC-97)

Liga a visita autorizada à conversa por um código na mensagem inicial: `Ref: ZT-XXXXXXXXXX`, sozinho na linha. A marca `ZT-` é só do CRM: outra "Ref:" que a pessoa escreva é dela e fica no texto. O CRM não envia mensagem nem cria lead por isso.

**Cadastro** (`marketing_whatsapp_buttons`): identificador imutável, seletor CSS ou `data-zaturno-whatsapp`, número de destino (Meta ou WhatsApp Web, pelo diretório de números) e mensagem inicial. Nasce pausado; ativar exige plano e destino disponível. Instância que não cria leads não emite nem associa. O teste usa uma referência de exemplo, sem gravar nem abrir o WhatsApp.

**No site**: o script pede a referência antes do clique, só com autorização e ao menos uma visita de campanha, e a acrescenta ao texto que o link já tem (a mensagem do cadastro vale quando não há texto). Se os botões ou os números não puderem ser lidos, a configuração sai sem eles e os formulários seguem normais. A navegação nunca espera nem é cancelada: sem referência, o link segue como o site escreveu. Link com número diferente do cadastro não é alterado e gera o problema `whatsapp_outro_numero`. Botão aberto por código usa `zaturnoMarketing.whatsapp(id, url)`.

**Emissão** (`marketing_whatsapp_references`):
- 10 caracteres em Base32 sem I, L, O e U, sempre com letra e número. O banco guarda só a impressão (HMAC por empresa); as visitas ficam cifradas.
- Exige a autorização dada no endereço que chama. Comprovante de outro endereço do site só cobre visitas se a origem dele chegou por uma travessia concluída (`marketing_web_manifestations.travessias`) e com as mesmas finalidades. Sem o par gravado, contam só as visitas posteriores à autorização daqui.
- **Limite do legado**: a travessia concluída antes da ZC-97 não gravou o par, e nada no servidor permite deduzi-lo (`usos` conta também formulários e não diz com quem). Quem volta direto ao destino, só com a visita anterior à autorização de lá, abre o WhatsApp sem a campanha; uma nova travessia a recupera.
- Cada travessia muda a revisão da origem guardada no navegador (`r`), comum a todas as abas: o script pede outra referência e ignora a resposta de um pedido anterior.
- Vale até 24 horas, limitada também pela autorização e pelos prazos da política, para uma mensagem e para o número da emissão.
- Repetir a `solicitacao` devolve o mesmo código; com outro botão ou outra visita, 409. A contagem do botão é gravada na mesma transação.
- Limites em `REFERENCE_LIMITS`: por tráfego, site, empresa e geral.

**Na mensagem recebida**:
1. `separateReference` tira a linha da referência nos dois canais, antes de gravar: conversa, prévia, descadastro, campanhas e agentes só veem o texto da pessoa. Vale também para histórico e ecos, que nunca associam. Mensagem só com a referência vira "Contato pelo site".
2. A mensagem guarda só a impressão (`marketing.referencia`). O reconhecimento é exato; com duas referências diferentes, nenhuma é escolhida.
3. `settleOrigin` chama `redeemReference` depois da origem nativa, com a oportunidade já resolvida. Numa transação: confere prazo pela chegada da mensagem, número, telefone que recebeu (no WhatsApp Web, o `sender` do evento: a instância pode trocar de telefone antes de o cadastro saber; sem ele, a conversa segue sem a origem), site, botão e descadastro do contato ou do cliente, consome a referência, grava a autorização e as visitas.
4. Recusa definitiva (`inelegivel`, `invalida`, `ambigua`, `vencida`, `utilizada`, `bloqueada`, `destino_divergente`) não consome a referência nem atrapalha o atendimento. Falha temporária é retomada pela rotina `marketing-retencao`.

**Jornada**: canal "WhatsApp via site", classe `campanha_site`. Anúncio de WhatsApp confirmado pela Meta continua sendo a aquisição, e a visita entra como interação posterior. Visita já registrada por formulário não se repete: só ganha o vínculo (`vinculo`). Sem referência, a tela diz que não há evidência, nunca que a pessoa não veio do site.

**Autorização**: vale só para aquela referência (`MarketingConsent.referenciaId`). Revogar invalida as pendentes, bloqueia as já associadas e avisa a jornada aberta, mesmo quando só o vínculo deixa de valer; eliminar o contato apaga as referências dele.

Os totais do botão (emitidas e confirmadas) só aparecem para quem vê a origem sem recorte de filial ou carteira. Referência emitida sem conversa é normal, não é falha.

A migração `marketing-whatsapp-references` cria os índices no boot.

## Gerador de links

Google Ads, Meta Ads e Manual. Preserva os parâmetros existentes, a codificação deles e a âncora; campo preenchido substitui o de mesmo nome. Só aceita macros documentadas pela plataforma; o Google não tem macro com o nome da campanha. Nada é gravado.

## Permissões, telas e ferramentas

- `marketing.view` consulta; `marketing.configure`, com acesso a todas as filiais, altera. Resolver pendência exige também `clients.view`, `clients.edit`, `funnel.view` e `funnel.create`; reprocessar, `funnel.create`.
- `/{empresa}/configuracoes/marketing/sites` e `/links`. Rotas internas em `/api/{slug}/marketing/{sites,submissions,links}`.
- MCP e Assistente: `src/features/mcp/tools/marketing-sites.ts`. Nenhuma ferramenta emite, consulta ou usa uma referência do WhatsApp.

## Telemetria

`ads_formulario` mede do recebimento ao primeiro resultado comercial, uma vez por envio. `zaturno_ads_formulario_{recebidos,instalacoes,resultados,rejeicoes,pendencias}_total` usam só categorias fixas. `ads_formulario_retomada` conta as retomadas à parte.

`ads_referencia` mede cada associação da referência do WhatsApp; `zaturno_ads_referencia_{emitidas,resgatadas,rejeicoes,tentativas}_total` e `_atraso_seconds` (da emissão à chegada da mensagem) usam só categorias fixas.

## Testes

`__tests__/features/marketing/{sites-rules,site-script,site-script-whatsapp,whatsapp-reference,whatsapp-reference-delivery,site-credential-route,sites-tab,link-builder}.test.*` e `{sites-mongo,whatsapp-reference-mongo}.integration.test.ts` (só com `MONGODB_TEST_URI`, replica set descartável; o CI os pula).
