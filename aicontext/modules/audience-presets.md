# Públicos prontos

Públicos de campanha que a empresa define uma vez e aplica com um clique na etapa Segmento ("Reativar
inativos", "Segurar quem está esfriando"…). Um público pronto é **nome, descrição, ícone e os filtros do
segmento** (os mesmos de `campaigns.md`, "Público e régua de exclusão", sem filiais e sem clientes
específicos).

Código: `src/features/audience-presets/` (constantes, schemas, tipos, `services/audience-preset-service.ts`,
`hooks/useAudiencePresets.ts`, `components/`), modelo `src/lib/db/models/AudiencePreset.ts`
(`audience_presets`, `companyId` indexado), rotas `src/app/api/[slug]/settings/audience-presets/**` e
`src/app/api/[slug]/campaigns/ready-audiences`.

## Regras

- **Seis padrão** em toda empresa, criados na primeira leitura (idempotente por `padrao`, como os tipos de
  meta), editáveis e desativáveis. Empresa que já tinha os cinco recebe o novo **no fim da ordem dela**
  (`ordem` = maior + 1), sem reordenar o que ela definiu:

  | Público | Filtros |
  |---|---|
  | Reativar inativos | Situação: Inativo |
  | Segurar quem está esfriando | Situação: Em risco |
  | Compraram neste mês no ano passado | Período: Comprou entre, atalho "Mesmo mês do ano passado" |
  | Maiores clientes | Faturamento de 12 meses acima de R$ 100 mil |
  | Prospects sem compra | Situação: Sem compra registrada |
  | Recuperar cotações não fechadas (`recuperar_cotacoes_nao_fechadas`, ícone de documento; "Clientes que receberam cotação e não fecharam") | Cotação não fechada: situação Perdida e Vencida, período "Últimos 90 dias" (ver `unclosed-quotes.md`) |

- Nome obrigatório (3–60) e **único na empresa** sem acento/caixa (`chave`; 409 `AUDIENCE_PRESET_DUPLICATE`);
  descrição até 140; ícone da lista `AUDIENCE_PRESET_ICONS` (lucide); **ao menos um filtro** preenchido
  (`hasActiveFilters`, 400). Até 30 públicos (409 `AUDIENCE_PRESET_LIMIT`).
- **Cotação não fechada**: os recortes (período por atalho ou entre datas, situação, motivo, produto e valor) são
  editáveis em Configurações, no mesmo grupo da etapa Segmento. O atalho do período **segue relativo** ao
  aplicar o público na campanha (resolvido a cada cálculo do público); depois de aplicar, o usuário ainda troca
  os recortes no próprio filtro.
- **Dados do cliente** (ZC-87): o filtro por campos de lista do cliente (`camposCliente`, ex.: Categoria) vale no
  público pronto como na campanha: criar e editar validam o campo e as opções e gravam na grafia do campo (422
  `SEGMENT_FIELD_INVALID`), e a contagem do cartão aplica o filtro.
- **Período relativo**: o público guarda o atalho (`periodoCompra: { modo, atalho }`, `presetFiltersSchema`)
  e as datas são calculadas no dia em que é aplicado (`resolvePresetFilters` → `withResolvedDates`). Sem
  atalho, valem as datas escolhidas.
- **A campanha guarda os filtros, não o vínculo**: aplicar copia os filtros; editar ou desativar o público
  não muda campanhas que já o usaram. `segmento.publicoPronto { id, nome }` é só o rótulo do selo do painel.
- Ordem = ordem da campanha; reordenar (`PUT .../reorder`) exige a lista inteira da empresa (409
  `AUDIENCE_PRESETS_CHANGED`).
- Criar, editar, ativar, desativar e reordenar gravam auditoria (`entidade: "PublicoPronto"`) e publicam
  `audience-presets-updated` (canais da empresa e das filiais; a etapa Segmento refaz os cartões).

## Na campanha (etapa Segmento)

`POST /api/{slug}/campaigns/ready-audiences` (`campaigns.edit`; corpo `{ filiais, lista, campanha }`):
públicos **ativos e disponíveis**, na ordem, com os filtros do dia e a **quantidade de clientes** que cada
um traria nas filiais e na lista da campanha. A base do público é carregada uma vez (`prepareAudience`) e
cada público é avaliado sobre ela (`evaluatePrepared`).

Público **indisponível** não aparece (`presetAvailable`): "Em risco" sem a faixa nas regras da situação;
"Comprou entre" ou regras de compra sem histórico de compras disponível; faturamento sem faturamento
calculado; filtros do Classificador com ele desligado; vendedor para quem tem a carteira restrita; **cotação não
fechada quando a empresa inteira não tem nenhuma cotação enviada** (`companyHasSentQuote`; o filtro do
Segmento continua disponível). Sem nenhum
público, a seção não aparece. Tela: `campaigns/components/wizard/segment/ReadyAudiences.tsx` (ver
`campaigns.md`).

## Configurações › Públicos prontos

Aba "Públicos prontos" de `/[slug]/configuracoes` (`AudiencePresetsTab`): lista com ícone, nome, selo
Padrão/Inativo, descrição e resumo dos filtros; arrastar pela alça reordena (dnd-kit, resposta otimista com
reversão); interruptor ativa/desativa; "Novo público pronto"/editar abre o `AudiencePresetDialog` (nome,
descrição, ícone e os filtros com o mesmo `SegmentFilters` da campanha em modo `preset`: período relativo,
sem contagens e sem filiais). Tempo real por `useAudiencePresetsRealtime`.

## APIs

| Rota | Permissão |
|---|---|
| `GET /api/{slug}/settings/audience-presets` | `settings.audiences.edit` |
| `POST /api/{slug}/settings/audience-presets` | `settings.audiences.edit` |
| `PATCH /api/{slug}/settings/audience-presets/{id}` | `settings.audiences.edit` (id de outra empresa → 404) |
| `PUT /api/{slug}/settings/audience-presets/reorder` | `settings.audiences.edit` |
| `POST /api/{slug}/campaigns/ready-audiences` | `campaigns.edit` |

## Permissão

`settings.audiences.edit` ("Configurar públicos prontos", `sensitive`, grupo Configurações › Públicos
prontos, sem escopo). Bootstrap: Diretoria e Gerente. Migração `audience-presets-permission` (uma vez,
auditada) dá a chave aos perfis salvos com `settings.goals.edit` ou `campaigns.approve`. Usar os públicos
na campanha não tem chave própria (`campaigns.edit`).

## Testes

`__tests__/features/audience-presets/audience-presets.test.ts` (padrões, o sexto padrão e a ordem das empresas
antigas, criar/duplicado, campos do cliente, editar, reordenar, permissões, 404, disponibilidade e período relativo), `__tests__/lib/db/audience-presets-permission-migration.test.ts`
e `__tests__/features/campaigns/segment-197-ui.test.tsx` (cartões).
