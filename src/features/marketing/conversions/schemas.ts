import { z } from "zod"
import { CONVERSION_FACTS, CONVERSIONS_PAGE_SIZE, REFERENCE_OF, type ReferenceKind } from "./constants"

const REFERENCE_REQUIRED: Record<ReferenceKind, string> = { coluna: "Escolha a coluna do funil", tipo_compromisso: "Escolha o tipo de compromisso", formulario: "Escolha o site ou o formulário" }

export const EVENT_NAME_MAX = 60
export const EVENT_DESCRIPTION_MAX = 300

const fields = {
    nome: z.string().trim().min(2, "Escreva ao menos 2 caracteres").max(EVENT_NAME_MAX, `Use no máximo ${EVENT_NAME_MAX} caracteres`).describe("Nome do evento, livre"),
    descricao: z.string().trim().max(EVENT_DESCRIPTION_MAX, `Use no máximo ${EVENT_DESCRIPTION_MAX} caracteres`).describe("Descrição opcional"),
    acontecimento: z.enum(CONVERSION_FACTS, { error: "Escolha o acontecimento" }).describe("Fato do CRM que representa o evento"),
    referencia: z.string().trim().min(1).max(60).nullable().describe("Chave da coluna (entrada_coluna) id do tipo de compromisso (compromisso) ou site/formulário (submissao_site), de marketing_eventos_opcoes; nulo nos demais"),
    ativo: z.boolean().describe("Evento ativo"),
}

export const eventCreateSchema = z
    .strictObject({ ...fields, descricao: fields.descricao.default(""), referencia: fields.referencia.default(null), ativo: fields.ativo.default(true) })
    .superRefine((value, issue) => {
        const kind = REFERENCE_OF[value.acontecimento]
        if (kind && !value.referencia) issue.addIssue({ code: "custom", path: ["referencia"], message: REFERENCE_REQUIRED[kind] })
    })
export type EventCreateInput = z.input<typeof eventCreateSchema>
export type EventCreateData = z.output<typeof eventCreateSchema>

export const eventUpdateSchema = z
    .strictObject({
        versao: z.number().int().min(1).describe("Versão lida do evento (protege a edição concorrente)"),
        nome: fields.nome.optional(),
        descricao: fields.descricao.optional(),
        acontecimento: fields.acontecimento.optional(),
        referencia: fields.referencia.optional(),
        ativo: fields.ativo.optional(),
    })
    .refine(({ versao: _versao, ...changes }) => Object.values(changes).some((value) => value !== undefined), { message: "Informe o que mudar" })
export type EventUpdateData = z.infer<typeof eventUpdateSchema>

export const conversionQuerySchema = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(50).default(CONVERSIONS_PAGE_SIZE) })

export const conversionSimulateSchema = z.strictObject({ eventoId: z.string().regex(/^[a-f0-9]{24}$/i, "Escolha o evento").describe("Id do evento configurado (marketing_eventos_listar)") })
