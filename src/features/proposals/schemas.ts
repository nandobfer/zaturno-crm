import { z } from "zod"
import { templateFieldsSchema } from "@/features/conversations/schemas"
import { CATEGORY_ARTICLES, ITEMS_TOKEN } from "./constants"

/** Schemas das propostas e dos modelos (API e formulários). */

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Identificador inválido")

const texto = z
    .string()
    .trim()
    .min(1, "Escreva o texto da proposta")
    .max(5000, "Máximo de 5.000 caracteres")
    .refine((value) => value.includes(ITEMS_TOKEN), { message: "Inclua a variável Itens numa linha para mostrar os itens da cotação." })
const validadeDias = z
    .number({ message: "Informe a validade em dias" })
    .int("Use um número inteiro de dias")
    .min(1, "Mínimo de 1 dia")
    .max(365, "Máximo de 365 dias")
/** Condições de pagamento: obrigatórias na geração da proposta. */
const pagamento = z.string().trim().min(1, "Informe as condições de pagamento").max(300, "Máximo de 300 caracteres")

/** Modelo de proposta (Configurações › Vendas). `filialId: null` = todas as filiais. */
export const proposalTemplateSchema = z.object({
    nome: z.string().trim().min(1, "Informe o nome do modelo").max(80, "Máximo de 80 caracteres"),
    categoryId: z.string({ message: "Escolha a categoria." }).regex(/^[a-f0-9]{24}$/i, "Escolha a categoria."),
    filialId: objectId.nullable(),
    texto,
})
export type ProposalTemplateInput = z.infer<typeof proposalTemplateSchema>

/** Categoria dos modelos (RN-036): nome no plural, título no singular e o artigo. */
export const proposalCategorySchema = z.object({
    nome: z.string().trim().min(1, "Informe o nome da categoria").max(40, "Máximo de 40 caracteres"),
    titulo: z.string().trim().min(1, "Informe o título do documento").max(40, "Máximo de 40 caracteres"),
    artigo: z.enum(CATEGORY_ARTICLES, { message: "Escolha o artigo" }),
})
export type ProposalCategoryInput = z.infer<typeof proposalCategorySchema>

/**
 * Emitir a proposta de uma cotação aberta: texto, validade e condições de pagamento valem só para
 * ela e são obrigatórios. A validade nunca passa do fim das ofertas dos itens (conferido no
 * servidor). `confirmarPrecos`: o vendedor viu o antes e depois dos preços revalidados da nova
 * versão de uma proposta vencida (RN-019).
 */
export const proposalEmitSchema = z.object({
    quoteId: objectId,
    templateId: objectId,
    texto,
    validadeDias,
    pagamento,
    /** Contato a quem a proposta se dirige (`{{contato.nome}}`); sem ele, o principal do cliente. */
    contactId: objectId.optional(),
    confirmarPrecos: z.boolean().optional(),
})
export type ProposalEmitInput = z.infer<typeof proposalEmitSchema>

/**
 * Enviar pelo WhatsApp. Com a janela de 24 h aberta, vai como documento com a `legenda`; fechada,
 * exige `template` (aprovado, com cabeçalho de documento): o PDF entra no cabeçalho.
 */
export const proposalSendSchema = z.object({
    contactId: objectId,
    legenda: z.string().trim().max(1024, "Máximo de 1.024 caracteres").optional(),
    template: templateFieldsSchema.omit({ midiaCabecalho: true }).optional(),
    /** Envio de proposta desatualizada (cotação alterada depois dela) confirmado pelo vendedor (RN-020). */
    confirmarDesatualizada: z.boolean().optional(),
})
export type ProposalSendInput = z.infer<typeof proposalSendSchema>

/** Resultado registrado pelo vendedor (RN-022): reprovar exige um motivo da lista de perda (MSG-041). */
export const proposalResultSchema = z
    .object({
        resultado: z.enum(["aprovada", "reprovada"]),
        motivo: z.string().trim().max(300, "Máximo de 300 caracteres").nullable().optional(),
    })
    .refine((value) => value.resultado !== "reprovada" || Boolean(value.motivo), { message: "Escolha o motivo da reprovação.", path: ["motivo"] })
export type ProposalResultInput = z.infer<typeof proposalResultSchema>

/**
 * Envio direto da cotação (RN-045 a RN-051): mesmas formas do envio da proposta, com prazo
 * opcional de 1 a 30 dias (nunca além do fim das ofertas, conferido no servidor) e observação.
 */
export const quoteSendSchema = proposalSendSchema.omit({ confirmarDesatualizada: true }).extend({
    prazoDias: z.number().int("Use um número inteiro de dias").min(1, "Mínimo de 1 dia").max(30, "Máximo de 30 dias").nullable().optional(),
    observacao: z.string().trim().max(500, "Máximo de 500 caracteres").optional(),
})
export type QuoteSendInput = z.infer<typeof quoteSendSchema>
