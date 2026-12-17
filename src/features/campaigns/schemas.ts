import { z } from "zod"
import { PURCHASE_STATUSES } from "@/features/clients/constants"
import { classificadorSegmentSchema } from "@/features/classificador/schemas"
import { ALLOCATION_MODES, AUDIENCE_LIST_MAX, CAMPAIGN_OFFER_MODES, CAMPAIGN_STATUS_FILTERS, DEFAULT_RATE, DEFAULT_WINDOW, FREQUENCY_BANDS, MAX_RATE, MIN_RATE, REGRAS_MAX, RESERVATION_HOURS_DEFAULT, RESERVATION_HOURS_MAX, RESERVATION_HOURS_MESSAGE, RESERVATION_HOURS_MIN, SELF_APPROVAL_MIN } from "./constants"
import { VARIABLE_SOURCE_TYPES } from "./utils/template-variables"
import { PURCHASE_RULE_CATEGORIES_MAX, PURCHASE_RULE_PERIODS, PURCHASE_RULE_PRODUCTS_MAX, PURCHASE_RULE_TYPES, PURCHASE_RULES_MAX } from "@/features/purchase-history/utils/purchase-rules"
import { unclosedQuoteFilterSchema } from "@/features/unclosed-quotes/schemas"
import { stageKeySchema } from "@/features/funnel/board-schemas"
import { MAX_FUNNEL_COLUMNS } from "@/features/funnel/board"
import { PURCHASE_PERIOD_MODES, PURCHASE_PERIOD_SHORTCUTS, purchasePeriodIssues, shortcutsFor, todayBrasilia } from "./utils/purchase-period"

/** Schemas de campanha (API e assistente). O template é opcional no rascunho e exigido ao submeter. */

/** Tempo de reserva válido (inteiro de 1 a 72 horas). */
export const isReservationHours = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= RESERVATION_HOURS_MIN && value <= RESERVATION_HOURS_MAX

/** Filtro "Dados do cliente" (ZC-87): campos de lista e opções por campo. */
export const SEGMENT_FIELDS_MAX = 10
export const SEGMENT_FIELD_OPTIONS_MAX = 100

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Identificador inválido")
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use o formato HH:MM")
/** Dia `yyyy-MM-dd` (horário de Brasília). */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida")

export const audienceListSchema = z.object({
    clientIds: z.array(objectId).min(1, "A lista precisa de ao menos um cliente").max(AUDIENCE_LIST_MAX, `Máximo de ${AUDIENCE_LIST_MAX.toLocaleString("pt-BR")} clientes`),
    arquivo: z.string().trim().min(1).max(200),
    importadaEm: z.string().datetime({ offset: true }).optional(),
})
export type AudienceListInput = z.input<typeof audienceListSchema>

/**
 * Regra do filtro "Compra de produtos" (issue #125): Comprou/Não comprou, produtos (qualquer um), o
 * atalho dinâmico "Produtos da campanha" ou categorias (#197), período e, só em Comprou, a quantidade
 * mínima (por produto; em categorias, a soma da categoria).
 */
export const purchaseRuleSchema = z
    .object({
        tipo: z.enum(PURCHASE_RULE_TYPES, { message: "Escolha Comprou ou Não comprou" }),
        produtos: z.union([
            z.object({ atalho: z.literal("campanha") }),
            z.object({
                productIds: z
                    .array(objectId)
                    .min(1, "Escolha ao menos um produto")
                    .max(PURCHASE_RULE_PRODUCTS_MAX, `Máximo de ${PURCHASE_RULE_PRODUCTS_MAX} produtos por regra`),
            }),
            z.object({
                categorias: z
                    .array(z.string().trim().min(1).max(120))
                    .min(1, "Escolha ao menos uma categoria")
                    .max(PURCHASE_RULE_CATEGORIES_MAX, `Máximo de ${PURCHASE_RULE_CATEGORIES_MAX} categorias por regra`),
            }),
        ]),
        periodoMeses: z.union(PURCHASE_RULE_PERIODS.map((period) => z.literal(period)) as [z.ZodLiteral<3>, z.ZodLiteral<6>, z.ZodLiteral<12>, z.ZodLiteral<24>], { message: "Escolha o período" }),
        quantidadeMinima: z.number().positive("Informe uma quantidade maior que zero").max(999_999_999).nullable().optional(),
    })
    .refine((rule) => rule.tipo === "comprou" || !rule.quantidadeMinima, { message: "Quantidade mínima só vale em Comprou", path: ["quantidadeMinima"] })
export type PurchaseRuleInput = z.infer<typeof purchaseRuleSchema>

const purchasePeriodBase = z.object({
    modo: z.enum(PURCHASE_PERIOD_MODES),
    de: day.nullable().optional(),
    ate: day.nullable().optional(),
    atalho: z.enum(PURCHASE_PERIOD_SHORTCUTS).nullable().optional(),
})

const addPeriodIssues = (period: z.infer<typeof purchasePeriodBase>, ctx: z.RefinementCtx) => {
    for (const issue of purchasePeriodIssues(period, todayBrasilia())) ctx.addIssue({ code: "custom", message: issue.message, path: [issue.field] })
}

/** "Período de compra" (#197) na campanha: as datas valem como foram escolhidas (o atalho é só rótulo). */
export const purchasePeriodSchema = purchasePeriodBase.superRefine(addPeriodIssues)

/** No público pronto: o atalho fica relativo (calculado ao aplicar); sem atalho, as datas. */
export const presetPurchasePeriodSchema = purchasePeriodBase.superRefine((period, ctx) => {
    if (!period.atalho) return addPeriodIssues(period, ctx)
    if (!shortcutsFor(period.modo).includes(period.atalho)) ctx.addIssue({ code: "custom", message: "Atalho inválido para este período", path: ["atalho"] })
})
export type PurchasePeriodInput = z.infer<typeof purchasePeriodBase>

/** "Faturamento dos últimos 12 meses" (#197): um dos dois campos basta; com os dois, De ≤ Até. */
export const revenueFilterSchema = z
    .object({
        de: z.number().min(0, "Informe um valor positivo").max(1_000_000_000_000).nullable(),
        ate: z.number().min(0, "Informe um valor positivo").max(1_000_000_000_000).nullable(),
    })
    .refine((value) => value.de !== null || value.ate !== null, { message: "Informe ao menos um dos valores", path: ["de"] })
    .refine((value) => value.de === null || value.ate === null || value.de <= value.ate, { message: "De não pode ser maior que Até", path: ["ate"] })

/** "Carteira e vendedor" (#197): vendedores (nenhum = todos) e se os clientes sem vendedor (Bolsão) entram. */
export const sellerFilterSchema = z.object({
    vendedores: z.array(objectId).max(500),
    incluirBolsao: z.boolean(),
})

const segmentFiltersShape = {
    cidades: z.array(z.string().trim().min(1)).max(200).optional(),
    ufs: z.array(z.string().length(2)).max(27).optional(),
    // Chaves das colunas do funil da empresa (ZC-29); Opt-out nunca entra no público. A existência é validada no serviço.
    etapas: z
        .array(stageKeySchema.refine((key) => key !== "opt_out", "Opt-out não pode ser usado no público da campanha"))
        .max(MAX_FUNNEL_COLUMNS)
        .optional(),
    interesseMin: z.number().int().min(0).max(5).nullable().optional(),
    campanhasAnteriores: z.array(objectId).optional(),
    situacaoCompra: z.array(z.enum(PURCHASE_STATUSES)).optional(),
    frequencia: z
        .object({ periodoMeses: z.union([z.literal(12), z.literal(24)]), faixas: z.array(z.enum(FREQUENCY_BANDS)).min(1, "Escolha ao menos uma faixa") })
        .nullable()
        .optional(),
    compraProdutos: z.array(purchaseRuleSchema).max(PURCHASE_RULES_MAX, `Máximo de ${PURCHASE_RULES_MAX} regras`).optional(),
    /** Agente Classificador: classe, recompra e indicados (só valem com ele ligado). */
    classificador: classificadorSegmentSchema.nullable().optional(),
    /** Comprou o produto nos últimos N meses (compras guardadas pela conversão). */
    produtosComprados: z
        .object({
            productIds: z.array(objectId).min(1, "Escolha ao menos um produto").max(50, "Máximo de 50 produtos"),
            meses: z.number({ message: "Informe os meses" }).int("Use um número inteiro").min(1, "Mínimo de 1 mês").max(24, "Máximo de 24 meses"),
        })
        .nullable()
        .optional(),
    /** Período de compra (#197). */
    periodoCompra: purchasePeriodSchema.nullable().optional(),
    /** Faturamento dos últimos 12 meses em R$ (#197, base `importancia.faturamento12m`). */
    faturamento12m: revenueFilterSchema.nullable().optional(),
    /** Vendedor responsável e Bolsão (#197). */
    carteira: sellerFilterSchema.nullable().optional(),
    /** Cotação não fechada: ligado = objeto (vazio traz todos); o período por atalho fica relativo. */
    cotacaoNaoFechada: unclosedQuoteFilterSchema.nullable().optional(),
    /** Campos de lista do cliente (ZC-87): cada campo soma (E); dentro dele, qualquer opção (OU). Validado no serviço. */
    camposCliente: z
        .array(
            z.object({
                chave: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, "Campo inválido"),
                valores: z
                    .array(z.string().trim().min(1).max(60))
                    .min(1, "Escolha ao menos uma opção")
                    .max(SEGMENT_FIELD_OPTIONS_MAX, `Máximo de ${SEGMENT_FIELD_OPTIONS_MAX} opções por campo`),
            }),
        )
        .max(SEGMENT_FIELDS_MAX, `Máximo de ${SEGMENT_FIELDS_MAX} campos do cliente`)
        .refine((campos) => new Set(campos.map((campo) => campo.chave)).size === campos.length, { message: "Cada campo do cliente pode aparecer uma vez" })
        .optional(),
}

export const segmentFiltersSchema = z.object(segmentFiltersShape)
export type SegmentFiltersInput = z.infer<typeof segmentFiltersSchema>

/** Filtros do público pronto (#197): os do segmento, com o período relativo (atalho). */
export const presetFiltersSchema = segmentFiltersSchema.extend({ periodoCompra: presetPurchasePeriodSchema.nullable().optional() })
export type PresetFiltersInput = z.infer<typeof presetFiltersSchema>

export const MANUAL_EXCLUSIONS_MAX = 5000

export const segmentSchema = z.object({
    filiais: z.union([z.literal("todas"), z.array(objectId)]),
    filtros: segmentFiltersSchema,
    lista: audienceListSchema.nullable().optional(),
    /** Clientes tirados à mão do público (#197): continuam fora até alguém devolvê-los. */
    excluidos: z.array(objectId).max(MANUAL_EXCLUSIONS_MAX, `Máximo de ${MANUAL_EXCLUSIONS_MAX.toLocaleString("pt-BR")} clientes tirados à mão`).optional(),
    /** Público pronto aplicado (só rótulo do selo; a campanha guarda os filtros, não o vínculo). */
    publicoPronto: z.object({ id: objectId, nome: z.string().trim().min(1).max(80) }).nullable().optional(),
})
export type SegmentInput = z.infer<typeof segmentSchema>

/** O que a campanha divulga, para o público calcular os indicados do Classificador. */
export const campaignProductsSchema = z.object({
    modo: z.enum(CAMPAIGN_OFFER_MODES),
    offerId: objectId.nullable(),
    productIds: z.array(objectId).max(200),
})
export type CampaignProductsInput = z.infer<typeof campaignProductsSchema>

/** Prévia do público: o segmento e, opcionalmente, a oferta/produtos da campanha. */
export const audiencePreviewSchema = segmentSchema.extend({ campanha: campaignProductsSchema.nullable().optional() })
export type AudiencePreviewInput = z.infer<typeof audiencePreviewSchema>

/** Query de `GET /api/{slug}/campaigns/city-suggestions` (`ufs` separadas por vírgula). */
export const citySuggestionsQuerySchema = z.object({
    q: z.string().trim().min(2, "Digite ao menos 2 letras").max(60),
    ufs: z
        .string()
        .optional()
        .transform((value) => (value ? value.split(",").map((uf) => uf.trim().toUpperCase()).filter((uf) => uf.length === 2) : [])),
})
export type CitySuggestionsQuery = z.output<typeof citySuggestionsQuerySchema>

/** Origem de uma variável do template (ver `utils/template-variables.ts`). */
export const variableSourceSchema = z.object({
    tipo: z.enum(VARIABLE_SOURCE_TYPES),
    campo: z.string().trim().max(40).optional(),
    valor: z.string().max(1024, "Máximo de 1024 caracteres").optional(),
    seVazio: z.string().max(1024, "Máximo de 1024 caracteres").optional(),
})

/**
 * Template da campanha: um template APROVADO do número de envio da empresa (Configurações ›
 * WhatsApp), as origens das variáveis (chaves `header.n`, `body.n`, `button.i`) e o arquivo do
 * cabeçalho de mídia. O rascunho aceita mapeamento incompleto; submeter exige tudo coberto.
 */
export const campaignTemplateSchema = z.object({
    templateId: z.string().trim().min(1),
    nome: z.string().trim().min(1),
    idioma: z.string().trim().min(2).max(20),
    categoria: z.enum(["MARKETING", "UTILITY"]),
    variaveis: z.record(z.string().regex(/^(header|body|button)\.\d+$/), variableSourceSchema).default({}),
    midiaCabecalho: z
        .object({ storageKey: z.string().min(1).max(500), fileName: z.string().trim().min(1).max(200), mimeType: z.string().min(1).max(120) })
        .nullable()
        .default(null),
})
export type CampaignTemplateInput = z.input<typeof campaignTemplateSchema>

export const campaignOfferSchema = z.object({
    modo: z.enum(CAMPAIGN_OFFER_MODES),
    productIds: z.array(objectId).max(200, "Máximo de 200 produtos").default([]),
})


export const campaignGoalSchema = z.object({
    goalTypeId: objectId,
    valor: z.number({ message: "Informe o valor da meta" }).positive("Informe um valor maior que zero").max(1_000_000_000_000),
})
export type CampaignGoalInput = z.infer<typeof campaignGoalSchema>

export const campaignPeriodSchema = z
    .object({ inicio: day.nullable(), fim: day.nullable() })
    .refine((periodo) => !periodo.inicio || !periodo.fim || periodo.fim >= periodo.inicio, { message: "A data fim deve ser igual ou posterior à data início", path: ["fim"] })

const regrasSchema = z.string().trim().max(REGRAS_MAX, `Máximo de ${REGRAS_MAX} caracteres`)
const metasSchema = z
    .array(campaignGoalSchema)
    .max(20)
    .refine((metas) => new Set(metas.map((meta) => meta.goalTypeId)).size === metas.length, { message: "Cada meta pode aparecer uma vez" })

/** Campos da campanha sem padrões: base do PATCH (campo ausente não é alterado). */
const campaignFields = z.object({
    nome: z.string().trim().min(3, "Informe ao menos 3 caracteres").max(120, "Máximo de 120 caracteres"),
    objetivo: z.string().trim().max(500, "Máximo de 500 caracteres"),
    regras: regrasSchema,
    metas: metasSchema,
    segmento: segmentSchema,
    oferta: campaignOfferSchema,
    offerId: objectId.nullable(),
    /** Número de WhatsApp de envio (etapa WhatsApp, ZC-37); fixo a partir da aprovação. */
    whatsappNumberId: objectId.nullable(),
    template: campaignTemplateSchema.nullable(),
    periodo: campaignPeriodSchema,
    agenda: z
        .object({
            inicio: z.coerce.date().nullable(),
            janela: z.object({ de: hhmm, ate: hhmm }),
            porMinuto: z.number().int().min(MIN_RATE, `Mínimo de ${MIN_RATE} por minuto`).max(MAX_RATE, `Máximo de ${MAX_RATE} por minuto`),
        })
        .refine((agenda) => agenda.janela.de < agenda.janela.ate, { message: "O fim da janela deve ser depois do início", path: ["janela", "ate"] }),
    alocacao: z
        .object({
            /** `agente` (ZC-90): só com o Agente Atendente ligado e a IA disponível (conferido no servidor). */
            modo: z.enum(ALLOCATION_MODES),
            vendedores: z.array(objectId).default([]),
            /**
             * Tempo de reserva da conversa (horas, issue #245): fora do modo `agente`, inteiro de 1 a 72 (ausente = 24). No
             * modo `agente` não se aplica (ZC-90): qualquer valor (ausente, nulo, fracionário) é aceito e sai `null` quando
             * inválido — o servidor mantém o tempo gravado. Por isso o tipo não é validado aqui, só no `superRefine`.
             */
            reservaHoras: z.custom<number | null>(() => true).optional(),
        })
        .superRefine((alocacao, ctx) => {
            if (alocacao.modo === "manual" && alocacao.vendedores.length === 0) ctx.addIssue({ code: "custom", message: "Escolha ao menos um vendedor para o rateio manual", path: ["vendedores"] })
            if (alocacao.modo !== "agente" && alocacao.reservaHoras !== undefined && !isReservationHours(alocacao.reservaHoras)) ctx.addIssue({ code: "custom", message: RESERVATION_HOURS_MESSAGE, path: ["reservaHoras"] })
        })
        .transform((alocacao) => ({ ...alocacao, reservaHoras: isReservationHours(alocacao.reservaHoras) ? alocacao.reservaHoras : alocacao.modo === "agente" ? null : RESERVATION_HOURS_DEFAULT })),
})

/** Criação e formulário: regras, metas, oferta e período têm padrão (campanhas antigas não têm esses campos). */
export const campaignInputSchema = campaignFields.extend({
    regras: regrasSchema.default(""),
    metas: metasSchema.default([]),
    oferta: campaignOfferSchema.default({ modo: "oferta", productIds: [] }),
    periodo: campaignPeriodSchema.default({ inicio: null, fim: null }),
    whatsappNumberId: objectId.nullable().default(null),
})
export type CampaignInput = z.input<typeof campaignInputSchema>
export type CampaignData = z.output<typeof campaignInputSchema>

export const campaignUpdateSchema = campaignFields.partial()

/**
 * Alteração de campanha em andamento (#293): só os campos liberados, todos presentes (o servidor compara com
 * a versão aprovada). Campo travado (segmento, template, início do período ou dos envios) é recusado.
 * A data fim a partir de hoje e a janela/velocidade travadas na campanha Ativa são conferidas no servidor.
 */
export const campaignChangeSchema = z.strictObject({
    nome: campaignFields.shape.nome,
    objetivo: campaignFields.shape.objetivo,
    regras: regrasSchema,
    metas: metasSchema,
    oferta: campaignOfferSchema,
    offerId: objectId.nullable(),
    periodo: z.strictObject({ fim: day }),
    agenda: z
        .strictObject({ janela: z.strictObject({ de: hhmm, ate: hhmm }), porMinuto: campaignFields.shape.agenda.shape.porMinuto })
        .refine((agenda) => agenda.janela.de < agenda.janela.ate, { message: "O fim da janela deve ser depois do início", path: ["janela", "ate"] }),
    alocacao: campaignFields.shape.alocacao,
})
export type CampaignChangeInput = z.input<typeof campaignChangeSchema>
export type CampaignChangeData = z.output<typeof campaignChangeSchema>

export const DEFAULT_CAMPAIGN: CampaignInput = {
    nome: "",
    objetivo: "",
    regras: "",
    metas: [],
    segmento: { filiais: "todas", filtros: {} },
    oferta: { modo: "oferta", productIds: [] },
    offerId: null,
    whatsappNumberId: null,
    template: null,
    periodo: { inicio: null, fim: null },
    agenda: { inicio: null, janela: { ...DEFAULT_WINDOW }, porMinuto: DEFAULT_RATE },
    alocacao: { modo: "filial", vendedores: [], reservaHoras: RESERVATION_HOURS_DEFAULT },
}

export const campaignListQuerySchema = z.object({
    /** Situações exibidas e `alteracao_pendente` (campanhas com alteração aguardando aprovação, #293). */
    status: z.array(z.enum(CAMPAIGN_STATUS_FILTERS)).optional(),
    de: z.coerce.date().optional(),
    ate: z.coerce.date().optional(),
    busca: z.string().trim().max(120).optional(),
})

/** URL de PUT para o arquivo do cabeçalho de mídia do template da campanha. */
export const headerMediaUploadSchema = z.object({
    format: z.enum(["IMAGE", "VIDEO", "DOCUMENT"]),
    fileName: z.string().trim().min(1).max(200),
    mimeType: z.string().trim().max(120).default(""),
    fileSize: z.number().int().positive(),
})
export type HeaderMediaUploadInput = z.infer<typeof headerMediaUploadSchema>

export const returnSchema = z.object({ observacao: z.string().trim().min(5, "Informe uma observação com ao menos 5 caracteres").max(500) })

/** Autoaprovação: justificativa obrigatória (mesmo schema no modal e na API). */
export const selfApprovalSchema = z.object({
    justificativa: z.string().trim().min(SELF_APPROVAL_MIN, `Informe a justificativa com ao menos ${SELF_APPROVAL_MIN} caracteres`).max(500, "Máximo de 500 caracteres"),
})
/** `versao`: a versão revisada (`versao` do detalhe); diferente da atual = alterada depois da revisão (#293). */
export const approveSchema = z.object({ justificativa: z.string().trim().max(500).optional(), versao: z.string().max(40).optional() })

/** Realizado de uma meta personalizada (informado à mão). */
export const goalProgressSchema = z.object({ realizado: z.number({ message: "Informe o realizado" }).min(0, "O realizado não pode ser negativo").max(1_000_000_000_000).nullable() })

export const schedulePreviewSchema = z.object({
    inicio: z.coerce.date(),
    janela: z.object({ de: hhmm, ate: hhmm }),
    porMinuto: z.coerce.number().int().min(MIN_RATE).max(MAX_RATE),
    total: z.coerce.number().int().min(0).max(1_000_000),
})

/** Página de destinatários da campanha (motor de disparo do CRM). */
export const RECIPIENT_STATE_FILTERS = ["pending", "sending", "sent", "failed", "cancelled", "excluded"] as const
export const recipientsQuerySchema = z.object({
    cursor: z.string().regex(/^\d+$/, "Página inválida").optional(),
    /** Estados separados por vírgula (`?estados=sent,failed`). */
    estados: z
        .string()
        .optional()
        .transform((value) => (value ? value.split(",").filter(Boolean) : []))
        .pipe(z.array(z.enum(RECIPIENT_STATE_FILTERS, { message: "Estado inválido" }))),
})
export type RecipientsQuery = z.infer<typeof recipientsQuerySchema>
