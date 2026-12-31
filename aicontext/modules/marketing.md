# Marketing

Origem publicitária dos leads (ZC-93, E01 do épico Marketing). Código em `src/features/marketing`.

## O que faz

- **Captura**: mensagens recebidas pela Meta API, formulários de sites (`marketing-sites.md`) e formulários instantâneos (`marketing-lead-ads.md`). Eco do celular, histórico importado e WhatsApp Web não geram aquisição.
- **Resumo no lead** (`Lead.origemMarketing`): aquisição, primeira e última origens conhecidas. `campanhaOrigemId` (campanha interna) não muda.
- **Jornada** (`marketing_interactions`): uma interação por mensagem ou envio de formulário da Meta e empresa, ou por visita e lead no site (`chave` única).
- **Evidência** (`marketing_evidence`): identificadores do clique e do anúncio e contas do WhatsApp, cifrados. Nunca saem em DTO, tela, ferramenta, log ou auditoria.

## Classificação

`utils/origin.ts` usa só os campos estruturados da Meta. Sem metadados é **desconhecida**, nunca orgânica. Sem autorização é **restrita**. Em número usado por mais de uma empresa, o anúncio vira **anunciante não confirmado** e o identificador do clique não é guardado. A conta receptora vem do evento; se faltar ou divergir da cadastrada, a origem não é confirmada. Título e `source_id` não viram nome de campanha.

## Jornada

- A aquisição acompanha a mensagem que criou o lead e não é trocada por interações posteriores.
- `refreshLeadOrigin` recalcula o resumo com controle de versão (`origemMarketingRevisao`) e refaz a conta em conflito.
- Vincular ou mesclar leads move as interações para o que fica, preserva a aquisição dele e os vencimentos.

## Autorização

- `marketing_consents`, por contato e finalidade: atribuição interna ou compartilhamento com plataformas. O compartilhamento só registra a manifestação e libera a simulação das conversões (`marketing-conversions.md`) e o envio aos destinos que a empresa ativar (`marketing-meta-web.md`, `marketing-meta-whatsapp.md`, `marketing-google-ads.md`).
- A pessoa registra uma manifestação explícita já obtida, com fonte, data, versão do texto e onde está a prova. Clique, mensagem ou aceite de atendimento não autorizam.
- A autorização dada no site vale só para aquele formulário ou aquela referência do WhatsApp e não muda a situação do contato (`marketing-sites.md`).
- Vale dali em diante. Revogar bloqueia na hora. Recusa, revogação e eliminação continuam disponíveis com o módulo desligado.
- **Eliminar** apaga interações, evidências, conversões e o contexto do anúncio em todas as mensagens do contato; conversas, leads, cotações e propostas ficam.

## Prazos globais

Em Integrações › Marketing (`marketing_policies`, com revisões).

| Prazo | Padrão (dias) | Conta a partir de |
|---|---:|---|
| Validade da autorização | 365 | manifestação |
| Evidências técnicas | 90 | interação |
| Jornada | 365 | interação |
| Comprovantes | 1.825 | encerramento, recusa ou revogação |

- **Reduzir** exige a confirmação devolvida por `policy/impact`, ligada à versão e aos valores vistos, e antecipa os vencimentos existentes.
- **Ampliar** vale só para registros novos e não desfaz uma redução anterior, mesmo com a limpeza pendente.
- Todas as leituras aplicam o vencimento efetivo (`utils/expiration.ts`) antes da exclusão física.

## Configuração, plano e permissões

- `marketing_settings` por empresa nasce desligada. Ligar exige plano com Marketing, uma finalidade e o texto dela. Editar usa `versao` contra alteração simultânea.
- Benefício `marketing` do plano: `0` indisponível, `1` disponível, ausente = sem bloqueio.
- `marketing.view`, `configure`, `consent`, `privacy` e `manage_sends` (envios, `marketing-meta-web.md` e `marketing-meta-whatsapp.md`), mais `integrations.marketing.view`/`edit`. Nenhuma foi concedida aos perfis existentes. O alcance do lead ou contato (filial e carteira) é conferido junto.

## Falhas e rotina

- `settleOpportunity` grava na mensagem o lead resolvido antes de o encaminhamento avançar. `Lead.mensagemOrigemId` é único por empresa: a retomada volta ao mesmo lead, mesmo encerrado ou mesclado. O lead reutilizado é gravado em `marketing.leadId` da mensagem antes de receber a resposta, com a mesma garantia. A mescla grava em `Lead.leadsAbsorvidos` do sobrevivente o id do lead removido; quem lê `marketing.leadId` usa `leadOrSurvivor`, então um id gravado depois da mescla ainda chega ao lead certo.
- `settleOrigin` associa a origem numa transação que também escreve na autorização (`usos`), o registro que a revogação e a eliminação encerram: as duas disputam o mesmo documento, e o dado eliminado não volta. Falha aqui não atrapalha o atendimento.
- A rotina `marketing-retencao` (Crons) aplica reduções, expira, elimina, retoma associações pendentes (até 20 tentativas) e limpa mensagens antigas em lotes.
- Os índices de vencimento (autorizações, comprovantes, evidências e interações) não começam por `companyId`: a rotina procura o vencido em todas as empresas.
- A migração `marketing-origin` cria os índices no boot e aceita equivalentes com outro nome.

## Telemetria

`ads_origem` conta uma vez por oportunidade criada; `zaturno_ads_origem_ausente_total{motivo}` separa os motivos da falta de origem; `ads_origem_retomada` mede as retomadas. Os agregados ficam em memória e reiniciam com o processo.

## Telas, rotas e ferramentas

- Selo e filtros no funil, "Origem e jornada" na ficha e no lead sem cliente, Configurações › Marketing › Geral. Eventos e conversões: `marketing-conversions.md`. Sites, formulários e links: `marketing-sites.md`. Formulários da Meta: `marketing-lead-ads.md`.
- `/api/{slug}/marketing/{settings,campaigns}`, `/api/{slug}/leads/{id}/marketing`, `/api/{slug}/contacts/{contactId}/marketing/{consents,revoke,privacy}`.
- Domínio `marketing` do MCP e do Assistente (`src/features/mcp/tools/marketing.ts`).

## Testes

`__tests__/features/marketing/*` (o `marketing-mongo.integration.test.ts` só roda com `MONGODB_TEST_URI`, replica set descartável), `__tests__/features/mcp/marketing.test.ts`, `__tests__/features/integrations/marketing-policy.test.tsx` e o caso ZC-93 em `__tests__/features/whatsapp/inbound/inbound-service.test.ts`.

### Meta — Formulários (ZC-101)

Em Formulários da Meta, a devolução de estágios tem carga independente da entrada. Gestão de envios sozinha abre somente os controles operacionais. Veja [Conversion Leads](marketing-meta-conversion-leads.md).

## Painel de Marketing (ZC-102)

Ver [Painel de Marketing](marketing-dashboard.md) para indicadores configuráveis, diagnóstico e reconciliação.
