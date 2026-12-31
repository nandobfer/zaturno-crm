import { z } from "zod"
import { celularSchema } from "@/features/clients/schemas"
import { marketingFilterShape } from "@/features/marketing/schemas"
import { MOVE_JUSTIFICATION_MAX } from "./constants"
import { stageKeySchema } from "./board-schemas"
import { MAX_FUNNEL_COLUMNS } from "./board"
import { UNCLOSED_PERIOD_SHORTCUTS, UNCLOSED_PRODUCTS_MAX, UNCLOSED_REASONS, UNCLOSED_SITUATIONS } from "@/features/unclosed-quotes/constants"
import { unclosedQuoteFilterSchema } from "@/features/unclosed-quotes/schemas"
import { UNCLOSED_PERIOD_BETWEEN, unclosedFilterFromParams, type UnclosedParamKey, type UnclosedParams } from "@/features/unclosed-quotes/utils/unclosed-params"
import {
    DEFAULT_TABLE_PAGE_SIZE,
    IDLE_BUCKETS,
    MAX_TABLE_LEADS,
    parseTableSort,
    QUOTE_FILTERS,
    snapTablePageSize,
    TABLE_PAGE_SIZES,
    TABLE_SORT_HELP,
    WINDOW_FILTERS,
} from "./utils/lead-table"

/** Schemas do funil e das cotações (API e formulários). */

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Identificador inválido")

/** Ordenação por coluna da Lista (`coluna:asc|desc`); o formato aceito aparece na descrição e na mensagem de erro. */
const tableSortSchema = z
    .string()
    .max(80)
    .optional()
    .refine((value) => !value || parseTableSort(value) !== null, `Ordenação inválida. ${TABLE_SORT_HELP}`)
    .describe(`Ordenação por coluna. ${TABLE_SORT_HELP}`)

export const leadListQuerySchema = z.object({
    busca: z.string().trim().max(120).optional(),
    filial: z.array(objectId).optional(),
    campanha: z.array(objectId).optional(),
    responsavel: z.array(z.union([objectId, z.literal("sem")])).optional(),
    de: z.coerce.date().optional(),
    ate: z.coerce.date().optional(),
    interesseMin: z.coerce.number().int().min(0).max(5).optional(),
    campanhaEncerrada: z.enum(["sim", "nao"]).optional(),
    // Origem publicitária (ZC-93), independente da campanha interna (`campanha`); exige `marketing.view`.
    ...marketingFilterShape,
    ordenar: z.enum(["ordem", "interesse"]).default("ordem"),
})
export type LeadListQuery = z.infer<typeof leadListQuerySchema>

/**
 * Visão Lista: os filtros do kanban + os da lista, ordenação por coluna
 * (`coluna:asc|desc`; vazio = ordem do funil), página e campos personalizados pedidos.
 */
const tableFilterFields = {
    etapa: z.array(stageKeySchema).max(MAX_FUNNEL_COLUMNS).optional(),
    parado: z.enum(IDLE_BUCKETS).optional(),
    cotacao: z.enum(QUOTE_FILTERS).optional(),
    janela: z.enum(WINDOW_FILTERS).optional(),
    // Recortes de "Cotação: Não fechada"; só valem com `cotacao=nao_fechada`.
    ncPeriodo: z.enum([...UNCLOSED_PERIOD_SHORTCUTS, UNCLOSED_PERIOD_BETWEEN]).optional(),
    ncDe: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida").optional(),
    ncAte: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida").optional(),
    ncSituacao: z.array(z.enum(UNCLOSED_SITUATIONS)).max(UNCLOSED_SITUATIONS.length).optional(),
    ncMotivo: z.array(z.enum(UNCLOSED_REASONS)).max(UNCLOSED_REASONS.length).optional(),
    ncProduto: z.array(objectId).max(UNCLOSED_PRODUCTS_MAX).optional(),
    ncValorDe: z.coerce.number().min(0).max(1_000_000_000_000).optional(),
    ncValorAte: z.coerce.number().min(0).max(1_000_000_000_000).optional(),
    ordem: tableSortSchema,
    campos: z.array(z.string().max(60)).max(50).optional(),
}

/** Parâmetro `nc*` que a mensagem de cada recorte do schema compartilhado aponta. */
const UNCLOSED_ISSUE_PARAM: Record<string, UnclosedParamKey> = { "periodo.de": "ncDe", "periodo.ate": "ncAte", motivos: "ncMotivo", "valor.ate": "ncValorAte", "valor.de": "ncValorDe" }

/**
 * Com "Não fechada", os recortes valem pelas mesmas regras do Segmento e dos públicos prontos
 * (`unclosedQuoteFilterSchema`: datas completas, De ≤ Até ≤ hoje, valor De ≤ Até, motivo só com Perdida).
 * Os parâmetros `nc*` de outra opção de Cotação são ignorados, como no restante da Lista.
 */
function refineUnclosedParams(query: { cotacao?: string } & UnclosedParams, ctx: z.RefinementCtx) {
    if (query.cotacao !== "nao_fechada") return
    const parsed = unclosedQuoteFilterSchema.safeParse(unclosedFilterFromParams(query))
    if (parsed.success) return
    for (const issue of parsed.error.issues) ctx.addIssue({ code: "custom", message: issue.message, path: [UNCLOSED_ISSUE_PARAM[issue.path.join(".")] ?? "ncPeriodo"] })
}

const leadTableFiltersShape = leadListQuerySchema.omit({ ordenar: true }).extend(tableFilterFields)
export const leadTableFiltersSchema = leadTableFiltersShape.superRefine(refineUnclosedParams)
export type LeadTableFilters = z.infer<typeof leadTableFiltersSchema>
export type LeadTableFiltersBody = z.input<typeof leadTableFiltersSchema>

export const leadTableQuerySchema = leadTableFiltersShape
    .extend({
        /** A coluna "Cotação não fechada" está visível: só então a página carrega as cotações. */
        ncColuna: z.literal("1").optional(),
        pagina: z.coerce.number().int().min(1).max(10_000).default(1),
        /** 25, 50 ou 100; outro número é ajustado ao tamanho válido mais próximo (o assistente/MCP vê a lista no `enum`). */
        porPagina: z.coerce
            .number()
            .int()
            .transform(snapTablePageSize)
            // Depois do `transform`, o Zod não leva o `default` ao JSON Schema de entrada: o padrão vai na descrição.
            .meta({
                enum: [...TABLE_PAGE_SIZES],
                description: `Itens por página: ${TABLE_PAGE_SIZES.join(", ")} (padrão ${DEFAULT_TABLE_PAGE_SIZE}; outro valor é ajustado ao mais próximo)`,
            })
            .default(DEFAULT_TABLE_PAGE_SIZE),
    })
    .superRefine(refineUnclosedParams)
export type LeadTableQuery = z.infer<typeof leadTableQuerySchema>

/** Leads da ação em lote: os ids marcados ou todos os do filtro (refeito no servidor, no escopo). */
export const leadSelectionSchema = z.discriminatedUnion("tipo", [
    z.object({ tipo: z.literal("ids"), ids: z.array(objectId).min(1, "Selecione ao menos um lead").max(MAX_TABLE_LEADS) }),
    z.object({ tipo: z.literal("filtro"), filtros: leadTableFiltersSchema }),
])
export type LeadSelection = z.infer<typeof leadSelectionSchema>
/** Corpo enviado pela tela (datas como texto). */
export type LeadSelectionBody = z.input<typeof leadSelectionSchema>

export const bulkLeadActionSchema = z.discriminatedUnion("acao", [
    z.object({ acao: z.literal("atribuir"), selecao: leadSelectionSchema, responsavelId: objectId }),
    z.object({
        acao: z.literal("mover"),
        selecao: leadSelectionSchema,
        /** Coluna do kanban de destino (andamento ou venda). */
        etapa: stageKeySchema,
        justificativa: z.string().trim().max(MOVE_JUSTIFICATION_MAX, `A justificativa deve ter no máximo ${MOVE_JUSTIFICATION_MAX} caracteres`).nullable().optional(),
        /** Voltar para Prospecção ou Lead: confirma o cancelamento das cotações abertas. */
        cancelarCotacoes: z.boolean().optional(),
    }),
    z.object({ acao: z.literal("perder"), selecao: leadSelectionSchema, motivoPerda: z.string().trim().min(1, "Informe o motivo da perda").max(300) }),
])
export type BulkLeadActionInput = z.infer<typeof bulkLeadActionSchema>
export type BulkLeadActionBody = z.input<typeof bulkLeadActionSchema>

export const bulkPreviewSchema = z.object({ selecao: leadSelectionSchema })

export const leadExportSchema = z.object({
    selecao: leadSelectionSchema,
    ordem: tableSortSchema,
    colunas: z.array(z.string().max(80)).min(1, "Escolha ao menos uma coluna").max(80),
})
export type LeadExportInput = z.infer<typeof leadExportSchema>
export type LeadExportBody = z.input<typeof leadExportSchema>

export const moveLeadSchema = z.object({
    etapa: stageKeySchema,
    /** Card que fica logo ABAIXO do card movido (o movido entra antes dele). */
    antesDe: objectId.nullable().optional(),
    /** Card que fica logo ACIMA do card movido. */
    depoisDe: objectId.nullable().optional(),
    motivoPerda: z.string().trim().max(300).nullable().optional(),
    /** Obrigatória quando o movimento manual foge da categorização automática (`justificationRequired`). */
    justificativa: z.string().trim().max(MOVE_JUSTIFICATION_MAX, `A justificativa deve ter no máximo ${MOVE_JUSTIFICATION_MAX} caracteres`).nullable().optional(),
    caminho: z.enum(["arrastar", "card"]).default("card"),
    /** Conversão: cotação aceita pelo cliente (obrigatória com mais de uma cotação aberta). */
    cotacaoAceitaId: objectId.nullable().optional(),
    /** Conversão: itens da cotação aceita que o cliente levou (obrigatório quando ela tem mais de um item). */
    itensAceitos: z.array(objectId).min(1, "Marque ao menos um item que o cliente aceitou").max(100).nullable().optional(),
    /** Volta para Prospecção ou Lead: confirma o cancelamento das cotações abertas. */
    cancelarCotacoes: z.boolean().optional(),
})
export type MoveLeadInput = z.infer<typeof moveLeadSchema>
/** Movimento interno: a rota de um lead usa `arrastar`/`card`; as ações em lote, `lote`. */
export type LeadMoveInput = Omit<MoveLeadInput, "caminho"> & { caminho: MoveLeadInput["caminho"] | "lote" }

/** Coluna em que o lead nasce: precisa permitir criação no quadro da empresa (validado no serviço). */
const creatableStage = stageKeySchema

/** Lead de um cliente da base (botão "+" da coluna). */
export const clientLeadSchema = z.object({
    tipo: z.literal("cliente"),
    etapa: creatableStage,
    clientId: objectId,
    /** Sem valor: quem cria é o responsável. Outro usuário exige `funnel.assign`. */
    responsavelId: objectId.nullable().optional(),
})

/** Lead temporário (sem cliente): nome + WhatsApp viram um contato não identificado. */
export const temporaryLeadSchema = z.object({
    tipo: z.literal("temporario"),
    etapa: creatableStage,
    nome: z.string().trim().min(2, "Informe ao menos 2 caracteres").max(120, "Máximo de 120 caracteres"),
    celular: celularSchema,
    /** Obrigatória quando a empresa tem filiais. */
    filialId: objectId.nullable().optional(),
    responsavelId: objectId.nullable().optional(),
})
export type TemporaryLeadInput = z.input<typeof temporaryLeadSchema>

export const createLeadSchema = z.discriminatedUnion("tipo", [clientLeadSchema, temporaryLeadSchema])
export type CreateLeadBody = z.output<typeof createLeadSchema>

export const assignLeadSchema = z.object({ responsavelId: objectId.nullable() })

export const assignBulkSchema = z.object({
    leadIds: z.array(objectId).min(1, "Selecione ao menos um lead").max(500, "Selecione no máximo 500 leads"),
    responsavelId: objectId,
})

export const roundRobinSchema = z.object({
    vendedores: z.array(objectId).min(1, "Escolha ao menos um vendedor").max(100),
})

export const interestSchema = z.object({ interesse: z.number().int().min(0, "Mínimo 0").max(5, "Máximo 5") })

/**
 * Item da cotação: `id` = item já cotado (mantém o piso e os dados congelados; mudam a quantidade
 * e o preço negociado); `productId` = item novo de qualquer produto ativo — o servidor escolhe a
 * oferta (menor preço entre as cotáveis) ou o preço de tabela, que vira o piso. `precoUnitario`
 * (opcional) é o preço negociado: nunca abaixo do piso (R$ 0,00 só quando o piso é 0: produto grátis ou brinde, ZC-35).
 */
export const quoteItemInputSchema = z
    .object({
        id: objectId.optional(),
        productId: objectId.optional(),
        quantidade: z.number({ message: "Informe a quantidade" }).positive("A quantidade deve ser maior que zero").max(1_000_000),
        precoUnitario: z.number({ message: "Informe o preço" }).min(0, "O preço não pode ser negativo").max(1_000_000_000).optional(),
    })
    .refine((item) => Boolean(item.id || item.productId), { message: "Escolha o produto", path: ["productId"] })

/** Limite de itens por cotação (MSG-057). */
export const QUOTE_MAX_ITEMS = 100
export const QUOTE_MAX_ITEMS_MESSAGE = "A cotação aceita até 100 itens. Crie outra cotação para os demais produtos."

export const quoteCatalogQuerySchema = z.object({
    busca: z.string().trim().max(120).optional(),
    oferta: z.enum(["todos", "com", "sem"]).default("todos"),
    /** Filial da venda (padrão: a do cliente); a UF dela define os preços do catálogo. */
    filialVendaId: objectId.optional(),
})
export type QuoteCatalogQuery = z.infer<typeof quoteCatalogQuerySchema>

export const quoteCreateSchema = z.object({
    /** Filial da venda (padrão: a do cliente); a UF dela define preços e ofertas. */
    filialVendaId: objectId.optional(),
    itens: z.array(quoteItemInputSchema).min(1, "Adicione ao menos um item").max(QUOTE_MAX_ITEMS, QUOTE_MAX_ITEMS_MESSAGE),
})
export type QuoteCreateInput = z.infer<typeof quoteCreateSchema>

export const quoteUpdateSchema = z.object({
    /** Trocar a filial da venda recalcula o preço de TODOS os itens pela UF dela. */
    filialVendaId: objectId.optional(),
    itens: z.array(quoteItemInputSchema).min(1, "Adicione ao menos um item").max(QUOTE_MAX_ITEMS, QUOTE_MAX_ITEMS_MESSAGE).optional(),
})
export type QuoteUpdateInput = z.infer<typeof quoteUpdateSchema>
