# Marketing › Sites e formulários

Recebimento de formulários de sites, origem das campanhas na web e gerador de links (ZC-94, E02 do épico Marketing). Código em `src/features/marketing/{sites,links}`; telas em `src/features/marketing/components/{sites,links}`; script em `public/marketing/v1.js`. Jornada, autorização e prazos: `marketing.md`.

Nenhum dado é enviado a plataformas de anúncios.

## Cadastro

- **Site** (`marketing_sites`): nome, origens autorizadas (protocolo, domínio e porta exatos; `http` só em localhost) e identificador público. Nasce sem receber.
- **Formulário** (`marketing_forms`): identificador imutável, mapeamento dos campos (`nome`, `celular`, `telefone`, `email`, `cargo`), forma de confirmação, filial e coluna inicial. Nasce pausado. A filial é obrigatória quando a empresa tem filiais.
- Ativar site, formulário ou credencial exige o Marketing no plano. Pausar é sempre possível e interrompe o recebimento comercial.
- A edição envia a `versao` lida; divergência responde 409 `MARKETING_SITE_CONFLICT`.
- **Credencial privada**: uma ativa por site, guardada só como hash. O valor aparece uma vez. Trocar ou revogar vale na hora. Nenhuma ferramenta de IA a emite, mostra, troca ou revoga.

## Situação do site

| Situação | Quando |
|---|---|
| Aguardando instalação | nenhuma comunicação válida |
| Script detectado | o script falou com o CRM e não há formulário ativo |
| Aguardando formulário | há formulário ativo e nenhum envio confirmado |
| Recebendo formulários | ao menos um envio válido |
| Requer atenção | problema relatado há menos de 7 dias, destino inválido ou recebimento com pendência |
| Pausado | recebimento interrompido |

O teste local usa dados fictícios, não grava nada e não muda a situação.

## Confirmação do envio

O evento `submit` nunca confirma sozinho; só prepara o identificador e os campos. Confirmam: `zaturnoMarketing.push(["confirmar", id])`, a página de sucesso (depois de um envio na mesma aba), um evento do `dataLayer` (GTM) ou a API do servidor. Formulário na modalidade API recusa a confirmação do navegador.

O script nunca cancela o envio original, não lê senha nem campo sem mapeamento e contém as próprias falhas. Carrega de forma assíncrona: um formulário enviado antes de a configuração chegar não é capturado pelo navegador. Quando nenhum envio pode se perder, use a API.

## API pública

Em `/api/entrada/v1/{slug}/marketing/sites/{siteId}/`, na especificação OpenAPI:

| Rota | Canal |
|---|---|
| `config`, `diagnostico`, `consentimento` | navegador (origem autorizada; sessão temporária de 2 h nas gravações) |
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
- O CRM valida a versão do texto e devolve um comprovante assinado, com o horário do servidor. Só contam visitas posteriores a ele.
- A autorização vale **só para os envios que trazem o comprovante** (`MarketingConsent.submissaoId`), nunca para a situação geral do contato: quem preenche pode digitar o telefone de outra pessoa. Recusa ou revogação feita diretamente à empresa prevalece.
- Revogar no site bloqueia o que foi guardado e o que ainda chegar com o mesmo comprovante (`marketing_web_manifestations`). Telefone nunca é aceito para revogar.
- Revogar ou eliminar o contato no CRM também invalida os comprovantes dele. Funciona sem a chave de criptografia.
- Armazenamento no navegador: até 90 dias, limitado pelos prazos globais. Guarda `utm_*`, `zt_conjunto*`, `zt_anuncio*`, `gclid`, `gbraid`, `wbraid`, `fbclid`, a primeira visita e as 19 mais recentes e, só com autorização de compartilhamento, `_fbc` e `_fbp`. Nunca a URL completa.
- Na jornada: canal **Site**, classe `campanha_site`. A plataforma vem do identificador de clique, nunca de `utm_source`. Identificadores de clique ficam cifrados em `marketing_evidence`. Macro não substituída é ignorada e id nunca vira nome.

## Gerador de links

Google Ads, Meta Ads e Manual. Preserva os parâmetros existentes, a codificação deles e a âncora; campo preenchido substitui o de mesmo nome. Só aceita macros documentadas pela plataforma; o Google não tem macro com o nome da campanha. Nada é gravado.

## Permissões, telas e ferramentas

- `marketing.view` consulta; `marketing.configure`, com acesso a todas as filiais, altera. Resolver pendência exige também `clients.view`, `clients.edit`, `funnel.view` e `funnel.create`; reprocessar, `funnel.create`.
- `/{empresa}/configuracoes/marketing/sites` e `/links`. Rotas internas em `/api/{slug}/marketing/{sites,submissions,links}`.
- MCP e Assistente: `src/features/mcp/tools/marketing-sites.ts`.

## Telemetria

`ads_formulario` mede do recebimento ao primeiro resultado comercial, uma vez por envio. `zaturno_ads_formulario_{recebidos,instalacoes,resultados,rejeicoes,pendencias}_total` usam só categorias fixas. `ads_formulario_retomada` conta as retomadas à parte.

## Testes

`__tests__/features/marketing/{sites-rules,site-script,sites-tab,link-builder}.test.*` e `sites-mongo.integration.test.ts` (só com `MONGODB_TEST_URI`, replica set descartável; o CI o pula).
