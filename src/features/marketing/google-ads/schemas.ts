import { z } from "zod"
import { DELIVERY_STATUSES } from "../conversions/constants"
import { ORIGIN_KINDS } from "./constants"

const id = (message: string) => z.string().regex(/^[a-f0-9]{24}$/i, message)
const versao = z.number().int().min(1).describe("Versão lida (protege a edição concorrente)")

export const authorizeSchema = z.strictObject({ conexaoId: id("Conexão inválida").nullable().default(null) })

export const accountsSelectSchema = z.strictObject({ versao, contas: z.array(id("Conta inválida")).max(200, "Escolha no máximo 200 contas").describe("Ids internos das contas usadas, de marketing_google_situacao") })
export type AccountsSelectData = z.infer<typeof accountsSelectSchema>

const originSchema = z
    .strictObject({
        tipo: z.enum(ORIGIN_KINDS, { error: "Escolha a origem" }).describe("sites = qualquer site; site = um site; formulario = um formulário"),
        siteId: id("Escolha o site").nullable().default(null),
        formId: id("Escolha o formulário").nullable().default(null),
    })
    .superRefine((value, issue) => {
        if (value.tipo === "site" && !value.siteId) issue.addIssue({ code: "custom", path: ["siteId"], message: "Escolha o site" })
        if (value.tipo === "formulario" && !value.formId) issue.addIssue({ code: "custom", path: ["formId"], message: "Escolha o formulário" })
    })

const fields = {
    origem: originSchema,
    conexaoId: id("Escolha a conexão").describe("Id da conexão, de marketing_google_situacao"),
    acaoId: id("Escolha a ação de conversão").describe("Id interno da ação, de marketing_google_situacao"),
    ecl: z.boolean().describe("Conversões otimizadas para leads: envia o telefone do contato protegido por hash quando autorizado"),
}

export const mappingCreateSchema = z.strictObject({ eventoId: id("Escolha o evento").describe("Id do evento comercial, de marketing_eventos_listar"), ...fields, ecl: fields.ecl.default(false) })
export type MappingCreateInput = z.input<typeof mappingCreateSchema>
export type MappingCreateData = z.output<typeof mappingCreateSchema>

export const mappingUpdateSchema = z.strictObject({ versao, ...fields })
export type MappingUpdateData = z.output<typeof mappingUpdateSchema>

/** A ativação confirma exatamente o destino que a pessoa viu. */
export const mappingActivateSchema = z.strictObject({ versao, configuracao: z.number().int().min(1).describe("Configuração apresentada na confirmação, de marketing_google_situacao") })
export type MappingActivateData = z.infer<typeof mappingActivateSchema>

export const mappingPauseSchema = z.strictObject({ versao, pausado: z.boolean().describe("true pausa; false retoma") })
export type MappingPauseData = z.infer<typeof mappingPauseSchema>

export const deliveryQuerySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10),
    situacao: z.enum(DELIVERY_STATUSES).optional().describe("Filtra por situação"),
})
export type DeliveryQuery = z.output<typeof deliveryQuerySchema>

export const deliveryRetrySchema = z.strictObject({ confirmarIncerto: z.boolean().default(false).describe("Obrigatório true quando a situação é incerto: a pessoa conferiu no Google Ads que o acontecimento não chegou") })
export type DeliveryRetryData = z.output<typeof deliveryRetrySchema>
