# Marketing › Formulários da Meta

Formulários instantâneos do Facebook e do Instagram (Meta Lead Ads) entregues no funil (ZC-96, E09 do épico Marketing). Código em `src/features/marketing/meta-lead-ads`. Origem, autorização e prazos: `marketing.md`.

## Integração global

Usa a integração `meta`: App ID, App Secret e versão do SDK do app do Zaturno, mais `leadAdsConfigId` (configuração própria do Login do Facebook para Empresas) e `leadAdsVerifyToken` (segredo, handshake do webhook). Sem os quatro, a tela explica e não deixa conectar. O webhook de **Página** (campo `leadgen`) aponta para `/api/webhooks/meta-lead-ads`; o do WhatsApp não muda.

## Conexão

- A autorização (`marketing_meta_sessions`) é da pessoa e da empresa, vale 10 minutos e aceita o código uma vez.
- São exigidas `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata` e `leads_retrieval`. Os dados do anúncio dependem de acesso à conta de anúncios; sem ele o lead entra sem campanha.
- A página (`marketing_meta_pages`) só fica **operacional** depois de a Meta devolver a lista de formulários (vazia vale; resposta sem a lista ou paginação incompleta não) e confirmar a assinatura do `leadgen`. O token fica cifrado e nunca sai em DTO, log ou auditoria.
- Reconectar troca só o acesso e devolve à fila o que esperava por ele, inclusive o que uma consulta com o acesso antigo parou depois da reconexão. Desconectar apaga o token, pausa os formulários e cancela o que ainda não virou oportunidade; a assinatura na Meta sai com a última empresa conectada à página. Quem está processando perde a reserva: ou a oportunidade já foi gravada inteira, ou nada é. "Verificar acesso" também devolve à fila o que parou durante a própria verificação.

## Formulários (`marketing_meta_forms`)

- Nascem pausados. Ativar exige configuração válida e só vale para envios posteriores.
- O mapeamento liga cada pergunta a um campo fixo ou personalizado do cliente. Só os tipos padronizados da Meta são sugeridos.
- Pergunta removida ou de outro tipo, texto de caixa diferente ou caixa premarcada param o processamento até alguém revisar. A estrutura é relida quando a cópia passa de 10 minutos e sempre que há caixa de autorização marcada.
- Uma página ou um formulário pode servir a várias empresas: cada uma recebe a sua oportunidade.
- A simulação usa respostas fictícias, não grava e não chama a Meta.

## Recebimento e fila (`marketing_meta_receipts`)

- O webhook confere a assinatura do corpo bruto, guarda e só então responde 200; falha ao guardar é 503. Recurso de ninguém recebe a mesma resposta 200.
- Ids longos são lidos sem perda (`utils/lossless-json.ts`). A chave de repetição é um HMAC de empresa, página, formulário e `leadgen_id`, única por empresa e guardada por 90 dias. O id original fica cifrado; respostas nunca são guardadas.
- A fila roda logo após a resposta e na rotina `marketing-formularios-meta` (1 min), com reserva de 2 minutos e espera crescente até 6 horas.
- Identificar a pessoa não grava nada. Contato novo, lead, posição do rodízio e resolução do recebimento são gravados na mesma transação (`juntoCom` de `createLead`), que confere a reserva e o prazo: cancelado, vencido ou sem vendedor, não fica cadastro para trás.
- A ficha (`services/record.ts`) só é completada depois da oportunidade gravada. Toda resposta nasce em `fichaPendente` (pergunta e destino) e só sai quando a ficha tem o dado. Com `leadId` gravado, a retomada só completa a ficha e a origem.
- Reserva e prazo são conferidos de novo depois da consulta à Meta, antes de gravar a pessoa, a ficha e a origem. Cada gravação da ficha (cliente novo, contato, telefone, campo) confere os dois na própria transação (`juntoCom`, `src/lib/db/joined-write.ts`): prazo reduzido ou limpeza no meio desfaz a gravação.
- Os dados de recuperação duram no máximo 7 dias (ou o prazo global de evidências, se menor). O vencimento sai de `utils/retention.ts` e vale para gravar, listar, recuperar, reservar e limpar: reduzir o prazo global atinge na hora o que já estava guardado. Vencido, o recebimento aparece como expirado e a rotina `marketing-retencao` apaga os dados.

| Situação | O que fazer |
|---|---|
| Aguardando reconexão | reconectar a página ou liberar o acesso aos leads |
| Revisar mapeamento | conferir e salvar a configuração |
| Identificação insuficiente | corrigir o cadastro e tentar de novo |
| Destino indisponível | escolher coluna, filial ou vendedor válidos |
| Bloqueado por opt-out, Expirado, Cancelado | encerrados |

## Pessoa e oportunidade

- Só celular e CPF/CNPJ identificam; nome e e-mail nunca associam ninguém. Celular e documento de cadastros diferentes, ou celular em mais de um cliente, param em identificação.
- Cliente existente: só os campos vazios são completados. O que o cadastro recusar aparece como campo pendente. Tentar de novo aplica só as perguntas pendentes, no destino do mapeamento atual (corrigir o destino grava no campo novo; tirar a pergunta do mapeamento a dispensa), e só se as respostas ainda identificarem o cliente da oportunidade; identidade diferente ou opt-out não alteram a ficha.
- Pessoa nova entra como contato sem cliente (exige nome e celular). Com documento e todos os obrigatórios da ficha, o cliente é cadastrado em seguida e vinculado; caso contrário, os dados restantes ficam pendentes. Se o vínculo parar depois de o contato já ser do cliente, a próxima tentativa reconhece o mesmo contato e leva a oportunidade e as conversas ao cliente (`resumeContactLink`), sem criar outra. Conversas e oportunidade passam juntas, na transação que confere a reserva e o prazo: vencido no meio, nada muda. A pílula da conversa e o evento do lead são gravados nessa mesma transação. A carteira e os avisos vêm depois: `vinculoContatoId` marca no recebimento o vínculo que falta concluir, e só `settleLink` tira a marca, depois de a carteira ser gravada e de o Pusher aceitar todos os avisos (`settleContactLink`). Enquanto isso o recebimento fica na fila, mesmo com a página fora do ar, o prazo encerrado ou os dados publicitários eliminados; a ficha e a origem não esperam por ele. A carteira só é preenchida se o cliente estiver sem vendedor na hora da gravação; com mais de uma conversa, vale o responsável da que tem a mensagem mais recente. A fila alterna entre concluir um vínculo desses e processar um recebimento (e, nestes, entre novos e retomadas), também de uma execução para outra: nenhum lado lento ou cheio deixa o outro sem vez. Cada execução faz até 50 de cada e não começa nada depois de 40 segundos: se o tempo acabar durante a reserva, o item volta à fila como estava, sem contar tentativa, e a fila guarda qual foi para reservá-lo antes dos outros na execução seguinte, mesmo que cheguem novos (em memória: um reinício só perde essa preferência). A carteira e os avisos também não começam depois do prazo: se a consulta à Meta terminar tarde, a marca do vínculo fica, o recebimento continua agendado e esse vínculo abre a execução seguinte sozinho, sem depender de outra consulta. Se a ficha espera correção, o agendamento é só do vínculo (`soVinculo`): concluído ele, o recebimento sai da fila na mesma gravação que tira a marca (uma queda nesse ponto não o deixa preso), e a Meta só é consultada de novo quando alguém pede a recuperação.
- Opt-out do contato ou do cliente: nada é criado.
- Lead em andamento é reaproveitado sem mudar etapa nem responsável. Envio novo depois de encerrado cria outro.
- Distribuição: vendedor da carteira (com alternativa), definido, rodízio ou sem responsável. Cliente com vendedor na carteira vai para ele em qualquer regra. Quem recebe precisa ser da empresa, estar ativo e alcançar o funil da filial. O rodízio pula quem não pode e só avança com uma atribuição gravada.

## Autorização e origem

- Enviar o formulário não autoriza uso publicitário. Só a caixa marcada pela pessoa, associada a uma finalidade e com o texto vigente da empresa, registra a manifestação (`fonte: formulario`), com a data do envio. Recusa, revogação ou eliminação posterior prevalece, mesmo gravada ao mesmo tempo (`lockContactConsents` serializa por contato).
- A prova exige o formulário relido na Meta naquele processamento. Sem resposta, a oportunidade entra e a origem fica pendente até confirmar ou vencer o prazo; a conversão do lead espera junto.
- Com autorização, a jornada ganha uma interação `formulario_meta` com formulário, página, plataforma, campanha, conjunto e anúncio; o `leadgen_id` segue só na evidência cifrada, para a E10. Sem ela, a oportunidade entra com origem **restrita** e o id é apagado.
- `Contact.marketingEliminadoEm` impede que uma associação pendente recrie o que foi eliminado e acompanha o contato que fica numa mescla.

## Permissões, telas e ferramentas

- `marketing.view` consulta; `marketing.configure`, sem limite de filial nem de carteira (`services/access.ts`), conecta, configura, ativa, simula e recupera. Quem tem escopo restrito vê só os recebimentos que viraram leads ao seu alcance e não recebe a contagem de pendências. Coluna, filial, vendedores e distribuição só vão para quem administra.
- Tempo real: `private-company-{id}-marketing` (páginas e formulários; `marketing.view` ou `marketing.configure`) e `private-company-{id}-marketing-receipts` (recebimentos; também sem limite de filial nem de carteira). Quem tem limite assina `…-marketing-receipts-{filial|all}-{responsavel|all|none}`, com `marketing.view`, `funnel.view` e o alcance da oportunidade. `services/audience.ts` decide a assinatura e a publicação, e a tela recebe os canais em `canaisRecebimentos`. Recebimento nunca é avisado nos canais gerais do CRM, nem a origem que ele traz: o funil e a ficha a atualizam por esses mesmos canais (`useReceiptOriginRealtime`).
- Tela `/{empresa}/configuracoes/marketing/formularios-meta`. Rotas em `/api/{slug}/marketing/meta-lead-ads` e `/api/{slug}/marketing/forms` (filtro do funil).
- Ferramentas `marketing_meta_*` e `marketing_formularios_listar`. Conectar página cria acesso e por isso só existe na tela.

## Índices

Página por `pageId` (o webhook ainda não sabe a empresa) e recebimentos por `proximaEm`, `expiraEm` e `apagarEm` (fila e limpeza de todas as empresas) não começam por `companyId`. A migração `marketing-meta-lead-ads` cria os índices no boot.

## Testes

`__tests__/features/marketing/meta-lead-ads/*` (os `*-mongo.integration.test.ts` só rodam com `MONGODB_TEST_URI`, replica set descartável), `__tests__/app/api/webhooks-meta-lead-ads.test.ts` e `__tests__/app/api/marketing-meta-lead-ads.test.ts`.


### Meta — Formulários (ZC-101)

A evidência inclui a data de geração da Graph para conferir a data do webhook. O recebimento reaproveitado registra o marco inicial próprio pelo id interno e pela data de vínculo. A confirmação de uso em teste impede a transmissão comercial desse recebimento. Veja [Conversion Leads](marketing-meta-conversion-leads.md).
