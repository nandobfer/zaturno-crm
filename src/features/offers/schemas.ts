import { z } from "zod"
import { DISCOUNT_TYPES, FINAL_PRICE_MESSAGE, OFFER_SITUATIONS } from "./constants"

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Identificador inválido")
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data")

/**
 * Desconto de um produto na oferta. A checagem contra o preço do produto fica no servidor; 100% e
 * preço promocional 0 zeram o preço final de qualquer produto e já são recusados aqui (#54).
 */
export const discountSchema = z
    .object({
        tipo: z.enum(DISCOUNT_TYPES),
        valor: z.number({ message: "Informe o desconto" }).min(0, "O valor não pode ser negativo").max(1_000_000_000, "Valor muito alto"),
    })
    .superRefine((value, ctx) => {
        // Desconto zero é permitido (0% ou R$ 0): o produto entra na oferta pelo preço cheio.
        if (value.tipo === "percentual" && value.valor > 100)
            ctx.addIssue({
                code: "custom",
                path: ["valor"],
                message: "O desconto em % deve estar entre 0 e 100",
            })
        else if ((value.tipo === "percentual" && value.valor === 100) || (value.tipo === "preco_fixo" && value.valor === 0)) ctx.addIssue({ code: "custom", path: ["valor"], message: FINAL_PRICE_MESSAGE })
    })
export type DiscountInput = z.infer<typeof discountSchema>

const UF_PATTERN = /^(\*|[A-Z]{2})$/

/**
 * Linha de preço do produto na oferta (#267): UF (`"*"` = Todas as UFs), desconto do à vista (`null`
 * = o da tabela) e o valor final das demais condições pela chave. Precisa de ao menos um valor. As
 * conferências contra a tabela e as UFs da oferta ficam no servidor (`offerLineErrors`).
 */
export const offerLineSchema = z
    .object({
        uf: z.string().trim().toUpperCase().regex(UF_PATTERN, "UF inválida"),
        desconto: discountSchema.nullable(),
        condicoes: z.record(z.string().trim().min(1).max(60), z.number({ message: "Informe o valor" }).max(1_000_000_000, "Valor muito alto")),
    })
    .superRefine((value, ctx) => {
        if (!value.desconto && Object.keys(value.condicoes).length === 0) ctx.addIssue({ code: "custom", path: ["desconto"], message: "Informe o desconto do à vista ou o valor de alguma condição" })
        for (const [chave, valor] of Object.entries(value.condicoes)) if (!(valor > 0)) ctx.addIssue({ code: "custom", path: ["condicoes", chave], message: "Informe um valor maior que R$ 0,00" })
    })
export type OfferLineInput = z.infer<typeof offerLineSchema>

const uniqueUfs = (linhas: OfferLineInput[]) => new Set(linhas.map((line) => line.uf)).size === linhas.length

export const offerLinesSchema = z.array(offerLineSchema).min(1, "Informe o desconto do produto na oferta").max(28, "Máximo de 28 linhas por produto").refine(uniqueUfs, "A mesma UF aparece duas vezes no produto")

export const offerItemInputSchema = z.object({
    productId: objectId,
    linhas: offerLinesSchema,
})
export type OfferItemInput = z.infer<typeof offerItemInputSchema>

/** Cabeçalho da oferta (sem os itens): usado também no diálogo "Nova oferta" da tela do produto. */
export const offerHeaderSchema = z.object({
    nome: z.string().trim().min(2, "Informe ao menos 2 caracteres").max(160, "Máximo de 160 caracteres"),
    descricao: z.string().trim().max(1000, "Máximo de 1.000 caracteres"),
    ativa: z.boolean(),
    /** `indeterminada`: vale a partir do início, sem término (o `fim` é ignorado). */
    vigencia: z
        .object({ inicio: day, fim: z.union([day, z.literal("")]), indeterminada: z.boolean() })
        .superRefine((value, ctx) => {
            if (value.indeterminada) return
            if (!value.fim) ctx.addIssue({ code: "custom", path: ["fim"], message: "Escolha o fim do período ou marque vigência indeterminada" })
            else if (value.inicio > value.fim) ctx.addIssue({ code: "custom", path: ["fim"], message: "O fim deve ser igual ou depois do início" })
        }),
    filiais: z.union([z.literal("todas"), z.array(objectId).min(1, "Escolha ao menos uma filial")]),
})
export type OfferHeaderData = z.infer<typeof offerHeaderSchema>

const uniqueProducts = (itens: OfferItemInput[]) => new Set(itens.map((item) => item.productId)).size === itens.length

/** Oferta completa (tela de ofertas): cabeçalho + itens. */
export const offerInputSchema = offerHeaderSchema.extend({
    itens: z.array(offerItemInputSchema).max(200, "Máximo de 200 produtos por oferta").refine(uniqueProducts, "O mesmo produto aparece duas vezes"),
})
export type OfferData = z.infer<typeof offerInputSchema>

/** Nova oferta pela tela do produto: cabeçalho + as linhas de preço deste produto. */
export const productOfferCreateSchema = offerHeaderSchema.extend({
    linhas: offerLinesSchema,
})
export type ProductOfferCreateData = z.infer<typeof productOfferCreateSchema>

/** Adicionar o produto a uma oferta existente / alterar as linhas de preço dele nela. */
export const productOfferItemSchema = z.object({
    offerId: objectId,
    linhas: offerLinesSchema,
})
export const productOfferDiscountSchema = z.object({
    linhas: offerLinesSchema,
})

/** Ativar/desativar (interruptor). */
export const offerActiveSchema = z.object({ ativa: z.boolean() })

/** Consulta de ofertas: busca, situação, produto e período de vigência (interseção). */
export const offerListQuerySchema = z.object({
    busca: z.string().trim().max(120).optional(),
    situacao: z.array(z.enum(OFFER_SITUATIONS)).optional(),
    produto: objectId.optional(),
    de: z.coerce.date().optional(),
    ate: z.coerce.date().optional(),
})
export type OfferListQuery = z.infer<typeof offerListQuerySchema>

export const quotableQuerySchema = z.object({
    clientId: z.string().regex(/^[a-f0-9]{24}$/i, "Cliente inválido"),
    /** Filial da venda (padrão: a do cliente). */
    filialId: z.string().regex(/^[a-f0-9]{24}$/i, "Filial inválida").optional(),
    /** Cotação em edição: a filial que ela já tem pode ser mantida mesmo fora do escopo. */
    quoteId: z.string().regex(/^[a-f0-9]{24}$/i, "Cotação inválida").optional(),
})

export const DEFAULT_OFFER_HEADER: OfferHeaderData = {
    nome: "",
    descricao: "",
    ativa: true,
    vigencia: { inicio: "", fim: "", indeterminada: false },
    filiais: "todas",
}
