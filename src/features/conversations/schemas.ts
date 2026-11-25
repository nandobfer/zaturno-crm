import { z } from "zod"
import { clientInputSchema } from "@/features/clients/schemas"

/** Schemas do atendimento (API e compositor). Botões SEMPRE `interactive_buttons` (AGENTS.md §7). */

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Identificador inválido")

export const CONVERSATION_FILTERS = ["todas", "nao_lidas", "cotacoes", "janela_expirada", "bolsao"] as const

/** Cidades do cadastro do cliente no filtro do Bolsão (issue #245); só vale com o chip Bolsão. */
const citiesSchema = z.array(z.string().trim().min(1).max(120)).max(200).optional()

export const conversationListQuerySchema = z.object({
    busca: z.string().trim().max(120).optional(),
    filtro: z.enum(CONVERSATION_FILTERS).default("todas"),
    filial: z.array(objectId).optional(),
    responsavel: z.array(z.union([objectId, z.literal("sem")])).optional(),
    /** Números de WhatsApp da conversa (ZC-37); `sem` = conversas antigas sem número. */
    numero: z.array(z.union([objectId, z.literal("sem")])).optional(),
    /** "Com o agente" (Agente Vendedor): atendendo, passadas ou todas. */
    agente: z.enum(["atendendo", "passadas", "todas"]).optional(),
    /** "Minhas": só as conversas em que a pessoa é a responsável (combina com os demais chips, menos o Bolsão). */
    minhas: z.enum(["1"]).optional(),
    /** Cidade do cliente (várias), só com `filtro=bolsao`; contato não identificado fica de fora. */
    cidade: citiesSchema,
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(40),
})
export type ConversationListQuery = z.infer<typeof conversationListQuerySchema>

/** Contador do Bolsão: os filtros de filial e de cidade (não depende do chip nem da busca). */
export const bolsaoCountQuerySchema = z.object({ filial: z.array(objectId).optional(), cidade: citiesSchema })
export type BolsaoCountQuery = z.infer<typeof bolsaoCountQuerySchema>

/** "Selecionar todas": os mesmos filtros da lista, sem cursor nem limite. */
export const conversationIdsQuerySchema = conversationListQuerySchema.omit({ cursor: true, limit: true })

/** Atribuir/transferir. O lote vai em blocos para caber no tempo da requisição. */
export const ASSIGN_BATCH_MAX = 25
const responsavelId = objectId.describe("Vendedor que vai atender")
export const assignConversationSchema = z.object({ responsavelId })
export type AssignConversationInput = z.infer<typeof assignConversationSchema>
export const bulkAssignConversationsSchema = z.object({
    conversationIds: z.array(objectId).min(1, "Selecione ao menos uma conversa").max(ASSIGN_BATCH_MAX, `Envie no máximo ${ASSIGN_BATCH_MAX} conversas por vez`),
    responsavelId,
})
export type BulkAssignConversationsInput = z.infer<typeof bulkAssignConversationsSchema>
/** Elegíveis: sem limite de quantidade (o servidor reduz às filiais distintas). */
export const assignableSellersSchema = z.object({ conversationIds: z.array(objectId).min(1, "Selecione ao menos uma conversa").max(20_000) })
export type AssignableSellersInput = z.infer<typeof assignableSellersSchema>

const buttonSchema = z.object({ id: z.string().trim().min(1).max(256), title: z.string().trim().min(1, "Título obrigatório").max(20, "Máximo de 20 caracteres") })

/** Mensagem citada (id da mensagem no CRM; o servidor resolve o `wamid` na mesma conversa). */
const responderA = { responderA: objectId.optional() }
const optionalText = (max: number, label: string) =>
    z
        .string()
        .trim()
        .max(max, `${label}: máximo de ${max} caracteres`)
        .transform((value) => (value ? value : undefined))
        .optional()

export const SEND_MEDIA_TYPES = ["image", "video", "audio", "document", "sticker"] as const

export const sharedContactSchema = z.object({
    nome: z.string().trim().min(1, "Informe o nome").max(120),
    telefones: z
        .array(z.object({ phone: z.string().trim().min(8, "Telefone inválido").max(24), type: z.enum(["CELL", "WORK", "HOME"]).optional() }))
        .min(1, "Inclua ao menos um telefone")
        .max(5),
    emails: z.array(z.object({ email: z.string().trim().email("E-mail inválido") })).max(5).optional(),
    empresa: optionalText(120, "Empresa"),
    cargo: optionalText(120, "Cargo"),
})
export type SharedContactInput = z.infer<typeof sharedContactSchema>

const listRowSchema = z.object({
    id: z.string().trim().min(1).max(200),
    titulo: z.string().trim().min(1, "Título obrigatório").max(24, "Máximo de 24 caracteres"),
    descricao: optionalText(72, "Descrição"),
})

export const listSectionsSchema = z
    .array(z.object({ titulo: optionalText(24, "Título da seção"), opcoes: z.array(listRowSchema).min(1, "Inclua ao menos uma opção") }))
    .min(1)
    .max(10, "Máximo de 10 seções")
    .superRefine((sections, issue) => {
        const total = sections.reduce((sum, section) => sum + section.opcoes.length, 0)
        if (total > 10) issue.addIssue({ code: "custom", message: "Máximo de 10 opções no total" })
        if (sections.length > 1)
            sections.forEach((section, index) => {
                if (!section.titulo) issue.addIssue({ code: "custom", path: [index, "titulo"], message: "Com mais de uma seção, todas precisam de título" })
            })
    })

/* Variantes do envio: cada formulário do compositor usa a SUA com `zodResolver` (mesmo schema da API). */

export const textMessageSchema = z.object({ tipo: z.literal("text"), texto: z.string().trim().min(1, "Digite a mensagem").max(4096, "Mensagem muito longa"), ...responderA })

/** Template (sem `tipo`): o servidor confere no número de envio que está aprovado e preenchido. */
export const templateFieldsSchema = z.object({
    templateId: z.string().trim().min(1, "Escolha o template").max(200),
    templateName: z.string().trim().min(1, "Escolha o template").max(512),
    language: z.string().trim().min(2).max(20).default("pt_BR"),
    parametros: z.record(z.string(), z.string().max(1024, "Máximo de 1024 caracteres")).default({}),
    parametrosCabecalho: z.record(z.string(), z.string().max(60, "Máximo de 60 caracteres")).optional(),
    midiaCabecalho: z
        .object({ storageKey: z.string().min(1).max(400), mimeType: z.string().trim().min(1).max(120), fileName: z.string().trim().min(1).max(200), fileSize: z.number().int().positive() })
        .optional(),
    parametrosBotoes: z
        .array(z.object({ index: z.number().int().min(0).max(9), subType: z.enum(["url", "copy_code"]), value: z.string().trim().min(1, "Preencha o valor do botão").max(2000) }))
        .max(10)
        .optional(),
})
export type TemplateFieldsInput = z.infer<typeof templateFieldsSchema>

export const templateMessageSchema = templateFieldsSchema.extend({ tipo: z.literal("template"), ...responderA })

export const buttonsMessageSchema = z.object({
    tipo: z.literal("interactive_buttons"),
    texto: z.string().trim().min(1, "Digite a mensagem").max(1024, "Máximo de 1024 caracteres"),
    // O canal de envio decide a apresentação (1–3 botões, 4–10 lista) — AGENTS.md §7.
    botoes: z.array(buttonSchema).min(1, "Inclua ao menos um botão").max(10, "Máximo de 10 botões"),
    cabecalho: optionalText(60, "Cabeçalho"),
    rodape: optionalText(60, "Rodapé"),
    ...responderA,
})

export const mediaMessageSchema = z.object({
    tipo: z.literal("media"),
    storageKey: z.string().min(1).max(400),
    mediaType: z.enum(SEND_MEDIA_TYPES),
    mimeType: z.string().trim().min(1).max(120),
    fileName: z.string().trim().min(1).max(200),
    fileSize: z.number().int().positive(),
    legenda: optionalText(1024, "Legenda"),
    voz: z.boolean().optional(),
    duracaoSegundos: z.number().min(0).max(3600).optional(),
    ...responderA,
})

export const locationMessageSchema = z.object({
    tipo: z.literal("location"),
    latitude: z.number({ message: "Informe as coordenadas" }).min(-90, "Latitude inválida").max(90, "Latitude inválida"),
    longitude: z.number({ message: "Informe as coordenadas" }).min(-180, "Longitude inválida").max(180, "Longitude inválida"),
    nome: optionalText(120, "Nome"),
    endereco: optionalText(300, "Endereço"),
    ...responderA,
})

export const contactsMessageSchema = z.object({ tipo: z.literal("contacts"), contatos: z.array(sharedContactSchema).min(1, "Escolha ao menos um contato").max(10, "Máximo de 10 contatos"), ...responderA })

export const listMessageSchema = z.object({
    tipo: z.literal("interactive_list"),
    texto: z.string().trim().min(1, "Digite a mensagem").max(4096, "Mensagem muito longa"),
    botaoLista: z.string().trim().min(1, "Informe o texto do botão").max(20, "Máximo de 20 caracteres"),
    secoes: listSectionsSchema,
    cabecalho: optionalText(60, "Cabeçalho"),
    rodape: optionalText(60, "Rodapé"),
    ...responderA,
})

export const ctaUrlMessageSchema = z.object({
    tipo: z.literal("interactive_cta_url"),
    texto: z.string().trim().min(1, "Digite a mensagem").max(1024, "Máximo de 1024 caracteres"),
    botaoTexto: z.string().trim().min(1, "Informe o texto do botão").max(20, "Máximo de 20 caracteres"),
    url: z.string().trim().url("Link inválido").refine((value) => /^https?:\/\//i.test(value), "Use um link http(s)"),
    cabecalho: optionalText(60, "Cabeçalho"),
    rodape: optionalText(60, "Rodapé"),
    ...responderA,
})

export const locationRequestMessageSchema = z.object({ tipo: z.literal("location_request"), texto: z.string().trim().min(1, "Digite a mensagem").max(1024, "Máximo de 1024 caracteres"), ...responderA })

export const sendMessageSchema = z.discriminatedUnion("tipo", [
    textMessageSchema,
    templateMessageSchema,
    buttonsMessageSchema,
    mediaMessageSchema,
    locationMessageSchema,
    contactsMessageSchema,
    listMessageSchema,
    ctaUrlMessageSchema,
    locationRequestMessageSchema,
])
export type SendMessageInput = z.infer<typeof sendMessageSchema>

export const mediaUploadUrlSchema = z.object({
    fileName: z.string().trim().min(1).max(200),
    mimeType: z.string().trim().max(120).default(""),
    fileSize: z.number().int().positive("Arquivo vazio"),
    mediaType: z.enum(SEND_MEDIA_TYPES).optional(),
})
export type MediaUploadUrlInput = z.infer<typeof mediaUploadUrlSchema>

/** Reação (emoji vazio remove a reação do atendente). */
export const reactionSchema = z.object({ emoji: z.string().max(16) })

export const timelineQuerySchema = z.object({
    antes: z.coerce.date().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
})

/** Nova conversa (ZC-37): o template e o número de WhatsApp da conversa (vazio = o único ativo da empresa). */
export const startConversationSchema = templateFieldsSchema.extend({ whatsappNumberId: objectId.nullish() })

/**
 * Reset do atendimento do contato (ZC-42): `numero` = id do número, `"sem"` (conversas antigas sem número) ou
 * `"todos"`; ignorado na empresa com um número só. `apagarMemorias` só é exigido quando outro número do contato
 * continua com histórico (as memórias são do contato e valem em todos os números).
 */
export const conversationResetSchema = z.object({
    numero: z
        .union([objectId, z.literal("sem"), z.literal("todos")])
        .optional()
        .describe("Número de WhatsApp da conversa a resetar: o valor `numero` de uma opção de atendimento_conversa_reset_opcoes, \"sem\" (conversas antigas sem número) ou \"todos\". Vazio quando a leitura das opções diz precisaNumero: false"),
    apagarMemorias: z
        .boolean()
        .optional()
        .describe("Apagar também as memórias do Agente Atendente sobre o contato (valem em todos os números). Obrigatório só quando outro número do contato continua com histórico; pergunte à pessoa"),
})
export type ConversationResetInput = z.infer<typeof conversationResetSchema>

/** "Vincular e converter em lead": o lead do contato em Prospecção vai para Lead. */
const converterEmLead = z.boolean().optional()

export const linkContactSchema = z.union([
    z.object({ clientId: objectId, converterEmLead }),
    // O contato vinculado já existe: contatos do novo cliente são ignorados.
    z.object({ novoCliente: clientInputSchema, converterEmLead }),
])
export type LinkContactInput = z.infer<typeof linkContactSchema>
