import { z } from "zod"
import { DECLARABLE_CHANNELS } from "../meta-web/constants"
import { META_EVENTS } from "./constants"

const objectId = (message: string) => z.string().regex(/^[a-f0-9]{24}$/i, message)
const numericId = (message: string) => z.string().trim().regex(/^\d{5,25}$/, message)

const mapping = z.strictObject({
    eventoMeta: z.enum(META_EVENTS).describe("QualifiedLead (entrada em coluna) ou Purchase (venda)"),
    eventoId: objectId("Escolha o evento").describe("Id do evento comercial (marketing_meta_whatsapp_opcoes)"),
})

const fields = {
    nome: z.string().trim().min(2, "Escreva ao menos 2 caracteres").max(60, "Use no máximo 60 caracteres").describe("Nome do vínculo"),
    whatsappNumberId: objectId("Escolha o número").describe("Id do número oficial da empresa"),
    contaAnuncios: z
        .string()
        .trim()
        .transform((value) => value.replace(/^act_/i, ""))
        .pipe(numericId("Informe só os números da conta de anúncios"))
        .describe("Id da conta de anúncios, com ou sem act_"),
    datasetId: numericId("Informe só os números do conjunto de dados").describe("Id do conjunto de dados (dataset) já existente na Meta"),
    mapeamentos: z
        .array(mapping)
        .max(10, "Use no máximo 10 eventos")
        .refine((items) => new Set(items.map((item) => item.eventoId)).size === items.length, "Cada evento comercial só pode ser ligado uma vez")
        .describe("Eventos comerciais ligados aos eventos da Meta"),
}
export const credentialField = z.string().trim().min(20, "Cole o token completo").max(1000, "Token grande demais")

export const connectionCreateSchema = z.strictObject({ ...fields, mapeamentos: fields.mapeamentos.default([]), credencial: credentialField })
export type ConnectionCreateInput = z.input<typeof connectionCreateSchema>
export type ConnectionCreateData = z.output<typeof connectionCreateSchema>

const revisao = z.number().int().min(1).describe("Revisão lida do vínculo (protege a edição concorrente)")
export const connectionUpdateSchema = z.strictObject({ revisao, ...fields })
export type ConnectionUpdateInput = z.input<typeof connectionUpdateSchema>
export type ConnectionUpdateData = z.output<typeof connectionUpdateSchema>

export const connectionRevisionSchema = z.strictObject({ revisao })
/** `confirmacao` = prova emitida para a sessão; obrigatória na tela e dispensada nas ferramentas, que têm a própria confirmação. */
export const connectionActivateSchema = z.strictObject({ revisao, confirmacao: z.string().max(200).optional() })
export const connectionReconnectSchema = z.strictObject({ revisao, credencial: credentialField })
export const connectionTestSchema = z.strictObject({
    revisao,
    codigoTeste: z
        .string()
        .trim()
        .regex(/^TEST[A-Za-z0-9]{1,30}$/, "Use o código da aba Testar eventos (começa com TEST)")
        .describe("Código da aba Testar eventos do Gerenciador de Eventos da Meta"),
    eventoMeta: z.enum(META_EVENTS).describe("Evento de teste"),
})
export type ConnectionTestInput = z.infer<typeof connectionTestSchema>

export const evidenceQuerySchema = z.object({ conversationId: objectId("Conversa inválida").optional() })
export const evidenceSaveSchema = z.discriminatedUnion("canal", [
    z.strictObject({ canal: z.literal("whatsapp"), conversationId: objectId("Escolha a conversa"), messageId: objectId("Escolha a mensagem"), interactionId: objectId("Escolha o anúncio") }),
    z.strictObject({ canal: z.enum(DECLARABLE_CHANNELS) }),
])
export type EvidenceSaveInput = z.infer<typeof evidenceSaveSchema>

export const uncertainResolveSchema = z.strictObject({ recebido: z.boolean(), tentativa: z.string().min(1).max(100) })
export const metaSimulateSchema = z.strictObject({ conexaoId: objectId("Escolha o vínculo").describe("Id do vínculo (marketing_meta_whatsapp_listar)") })

export const retryMetaSchema=z.strictObject({tentativas:z.number().int().nonnegative(),situacao:z.enum(['falha','bloqueado'])})
