import { z } from "zod"
import { credentialField } from "../meta-whatsapp/schemas"
import { EVENT_NAME_PATTERN, PIXEL_MODES } from "./constants"

const objectId = (message: string) => z.string().regex(/^[a-f0-9]{24}$/i, message)
const numericId = (message: string) => z.string().trim().regex(/^\d{5,25}$/, message)

const mapping = z.strictObject({
    eventoMeta: z.string().trim().regex(EVENT_NAME_PATTERN, "Use letras, números e _ (de 2 a 50), começando por letra").describe("Evento padrão (Lead, Schedule, Purchase…) ou nome personalizado. Purchase só para vendas"),
    eventoId: objectId("Escolha o evento").describe("Id do evento comercial (marketing_meta_web_opcoes)"),
})

const pixel = z
    .strictObject({ modo: z.enum(PIXEL_MODES), pixelId: z.string().trim().nullable().default(null) })
    .superRefine((value, ctx) => {
        if (value.modo === "existente" && !/^\d{5,25}$/.test(value.pixelId ?? "")) ctx.addIssue({ code: "custom", path: ["pixelId"], message: "Informe só os números do Pixel" })
    })
    .transform((value) => (value.modo === "ausente" ? { modo: value.modo, pixelId: null } : value))
    .describe("Pixel já instalado no site: ausente, ou existente com o id dele")

const fields = {
    nome: z.string().trim().min(2, "Escreva ao menos 2 caracteres").max(60, "Use no máximo 60 caracteres").describe("Nome do vínculo"),
    contaAnuncios: z
        .string()
        .trim()
        .transform((value) => value.replace(/^act_/i, ""))
        .pipe(numericId("Informe só os números da conta de anúncios"))
        .describe("Id da conta de anúncios, com ou sem act_"),
    empresaMetaId: numericId("Informe só os números da empresa na Meta").describe("Id da empresa dona do conjunto de dados (Configurações do negócio da Meta)"),
    datasetId: numericId("Informe só os números do conjunto de dados").describe("Id do conjunto de dados (dataset) já existente na Meta"),
    siteIds: z
        .array(objectId("Site inválido"))
        .max(50, "Use no máximo 50 sites")
        .refine((items) => new Set(items).size === items.length, "Cada site só pode ser escolhido uma vez")
        .describe("Sites atendidos; vazio = só eventos do CRM sem site"),
    semSite: z.boolean().describe("Enviar também os resultados do CRM de leads sem site de origem. Só um vínculo por evento pode recebê-los; sem sites, sempre recebe"),
    pixel,
    mapeamentos: z
        .array(mapping)
        .max(20, "Use no máximo 20 eventos")
        .refine((items) => new Set(items.map((item) => item.eventoId)).size === items.length, "Cada evento comercial só pode ser ligado uma vez")
        .describe("Eventos comerciais ligados aos eventos da Meta"),
}

export const webConnectionCreateSchema = z.strictObject({ ...fields, credencial: credentialField })
export type WebConnectionCreateInput = z.input<typeof webConnectionCreateSchema>
export type WebConnectionCreateData = z.output<typeof webConnectionCreateSchema>

const revisao = z.number().int().min(1).describe("Revisão lida do vínculo (protege a edição concorrente)")
export const webConnectionUpdateSchema = z.strictObject({ revisao, ...fields })
export type WebConnectionUpdateInput = z.input<typeof webConnectionUpdateSchema>
export type WebConnectionUpdateData = z.output<typeof webConnectionUpdateSchema>

export const webConnectionTestSchema = z.strictObject({
    revisao,
    codigoTeste: z
        .string()
        .trim()
        .regex(/^TEST[A-Za-z0-9]{1,30}$/, "Use o código da aba Testar eventos (começa com TEST)")
        .describe("Código da aba Testar eventos do Gerenciador de Eventos da Meta"),
    eventoMeta: z.string().trim().regex(EVENT_NAME_PATTERN, "Escolha o evento").describe("Evento de teste"),
    ciente: z.literal(true, "Confirme que o teste chega à Meta").describe("A pessoa sabe que o evento fictício chega ao conjunto de dados real"),
})
export type WebConnectionTestInput = z.infer<typeof webConnectionTestSchema>
