import { z } from "zod"
import { objectIdSchema } from "@/features/clients/schemas"
import { DAY_PATTERN } from "@/features/agenda/utils/brasilia-time"
import {
    OTHER_REASON_ID,
    VISIBLE_VISIT_STATUSES,
    VISIT_CYCLE_LIMITS,
    VISIT_FIELD_TYPES,
    VISIT_FIELD_WITH_OPTIONS,
    VISIT_FORM_MAX_FIELDS,
    VISIT_MAX_PHOTOS,
    VISIT_PHOTO_MAX_BYTES,
    VISIT_PHOTO_TYPES,
    VISIT_RADIUS_LIMITS,
    VISIT_RESULTS,
    VISIT_VIEWS,
} from "./constants"

/** Visitas e check-in (issue #51): o mesmo schema no formulário e na API. Sem `.default()` nos de gravação. */

export const coordinatesSchema = z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    /** Precisão informada pelo aparelho (metros). */
    precisao: z.number().min(0).max(100_000).nullable().optional(),
})
export type CoordinatesData = z.output<typeof coordinatesSchema>

/** Chave da foto no storage (enviada antes pela URL assinada). Conferida no serviço. */
const photoKeysSchema = z.array(z.string().trim().min(1).max(300)).max(VISIT_MAX_PHOTOS, `Até ${VISIT_MAX_PHOTOS} fotos`)

const instantSchema = z.string().datetime({ offset: true, message: "Horário inválido" })

// ---------------------------------------------------------------------------
// Check-in e check-out
// ---------------------------------------------------------------------------

export const JUSTIFICATION_REQUIRED_MESSAGE = "Informe o motivo"
export const EVIDENCE_REQUIRED_MESSAGE = "Permita a localização ou anexe uma foto do local"

export const checkinSchema = z
    .object({
        /** Gerado no aparelho: o reenvio da fila (sem internet) não duplica a visita. */
        id: objectIdSchema,
        clientId: objectIdSchema,
        /** Visita planejada (compromisso Visita) que este check-in realiza. */
        appointmentId: objectIdSchema.nullable().optional(),
        /** Horário real do check-in (do aparelho). */
        em: instantSchema,
        localizacao: coordinatesSchema.nullable(),
        fotos: photoKeysSchema,
        justificativa: z.string().trim().max(500, "Máximo de 500 caracteres").optional(),
        /** O aparelho estava sem internet (o check-in foi enviado depois). */
        offline: z.boolean().optional(),
    })
    .refine((value) => value.localizacao !== null || value.fotos.length > 0, { message: EVIDENCE_REQUIRED_MESSAGE, path: ["fotos"] })
export type CheckinInput = z.input<typeof checkinSchema>
export type CheckinData = z.output<typeof checkinSchema>

export const NO_SALE_REASON_MESSAGE = "Escolha o motivo"
export const OTHER_REASON_MESSAGE = "Descreva o motivo"

export const checkoutSchema = z
    .object({
        em: instantSchema,
        resultado: z.enum(VISIT_RESULTS, { message: "Escolha o resultado" }),
        motivo: z.object({ id: z.string().trim().min(1, NO_SALE_REASON_MESSAGE).max(60), texto: z.string().trim().max(300, "Máximo de 300 caracteres").optional() }).nullable().optional(),
        /** Proposta criada durante a visita (resultado Proposta). Sem ela, o servidor liga a mais recente da visita. */
        proposalId: objectIdSchema.nullable().optional(),
        /** Respostas do formulário da visita (`{ campoId: valor }`), conferidas contra a configuração. */
        respostas: z.record(z.string(), z.unknown()).optional(),
        fotos: photoKeysSchema.optional(),
        offline: z.boolean().optional(),
    })
    .superRefine((value, ctx) => {
        if (value.resultado !== "sem_venda") return
        if (!value.motivo?.id) ctx.addIssue({ code: "custom", message: NO_SALE_REASON_MESSAGE, path: ["motivo", "id"] })
        else if (value.motivo.id === OTHER_REASON_ID && !value.motivo.texto?.trim()) ctx.addIssue({ code: "custom", message: OTHER_REASON_MESSAGE, path: ["motivo", "texto"] })
    })
export type CheckoutInput = z.input<typeof checkoutSchema>
export type CheckoutData = z.output<typeof checkoutSchema>

export const visitUploadUrlSchema = z.object({
    visitId: objectIdSchema,
    mimeType: z.enum(VISIT_PHOTO_TYPES, { message: "Envie uma foto JPG, PNG ou WEBP" }),
    size: z.number().int().min(1).max(VISIT_PHOTO_MAX_BYTES, "A foto deve ter até 5 MB"),
})
export type VisitUploadUrlData = z.output<typeof visitUploadUrlSchema>

export const visitQuerySchema = z
    .object({
        visao: z.enum(VISIT_VIEWS).default("minha"),
        de: z.string().regex(DAY_PATTERN).optional(),
        ate: z.string().regex(DAY_PATTERN).optional(),
        resultado: z.array(z.enum(VISIT_RESULTS)).max(VISIT_RESULTS.length).optional(),
        status: z.array(z.enum(VISIBLE_VISIT_STATUSES)).max(VISIBLE_VISIT_STATUSES.length).optional(),
        vendedor: z.array(objectIdSchema).max(100).optional(),
        clientId: objectIdSchema.optional(),
        offset: z.coerce.number().int().min(0).default(0),
        limit: z.coerce.number().int().min(1).max(100).default(30),
    })
    .refine((value) => !value.de || !value.ate || value.de <= value.ate, { message: "Período inválido", path: ["ate"] })
export type VisitQuery = z.output<typeof visitQuerySchema>

/** Correção da localização do cliente na ficha (`clients.edit`). */
export const clientLocationSchema = z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) })
export type ClientLocationData = z.output<typeof clientLocationSchema>

// ---------------------------------------------------------------------------
// Configurações › Carteira › Visitas
// ---------------------------------------------------------------------------

const intIn = (limits: { min: number; max: number }, label: string) =>
    z.number({ message: `Informe ${label}` }).int(`Informe um número inteiro`).min(limits.min, `Mínimo de ${limits.min}`).max(limits.max, `Máximo de ${limits.max}`)

export const visitFormFieldSchema = z
    .object({
        id: z.string().trim().min(1).max(40),
        nome: z.string().trim().min(2, "Informe ao menos 2 caracteres").max(80, "Máximo de 80 caracteres"),
        tipo: z.enum(VISIT_FIELD_TYPES, { message: "Escolha o tipo" }),
        obrigatorio: z.boolean(),
        opcoes: z.array(z.string().trim().min(1, "Informe a opção").max(60, "Máximo de 60 caracteres")).max(30, "Até 30 opções"),
    })
    .superRefine((value, ctx) => {
        if (!VISIT_FIELD_WITH_OPTIONS.includes(value.tipo)) return
        if (value.opcoes.length < 2) ctx.addIssue({ code: "custom", message: "Informe ao menos 2 opções", path: ["opcoes"] })
        const keys = value.opcoes.map((item) => item.toLowerCase())
        if (new Set(keys).size !== keys.length) ctx.addIssue({ code: "custom", message: "Há opções repetidas", path: ["opcoes"] })
    })
export type VisitFormFieldInput = z.input<typeof visitFormFieldSchema>
export type VisitFormFieldData = z.output<typeof visitFormFieldSchema>

export const visitReasonSchema = z.object({ id: z.string().trim().min(1).max(60), nome: z.string().trim().min(2, "Informe ao menos 2 caracteres").max(60, "Máximo de 60 caracteres") })

const templateSchema = z.object({ templateId: z.string().min(1), variaveis: z.record(z.string(), z.object({ tipo: z.string(), campo: z.string().optional(), valor: z.string().optional() })) })

export const visitSettingsSchema = z
    .object({
        ativo: z.boolean(),
        raioMetros: intIn(VISIT_RADIUS_LIMITS, "o raio"),
        checkinAtrasado: z.boolean(),
        ciclo: z.object({ alta: intIn(VISIT_CYCLE_LIMITS, "os dias"), media: intIn(VISIT_CYCLE_LIMITS, "os dias"), baixa: intIn(VISIT_CYCLE_LIMITS, "os dias"), sem_compra: intIn(VISIT_CYCLE_LIMITS, "os dias") }),
        motivosSemVenda: z.array(visitReasonSchema).min(1, "Informe ao menos um motivo").max(20, "Até 20 motivos"),
        formulario: z.array(visitFormFieldSchema).max(VISIT_FORM_MAX_FIELDS, `Até ${VISIT_FORM_MAX_FIELDS} campos`),
        /** Template do lembrete da visita esquecida, para quem está fora da janela de 24 h. */
        lembreteTemplate: templateSchema.nullable(),
        /** Número de WhatsApp que envia o lembrete (ZC-37); obrigatório com Visitas ligado. */
        whatsappNumberId: z.string().regex(/^[a-f0-9]{24}$/i, "Escolha o número de envio").nullable().default(null),
    })
    .superRefine((value, ctx) => {
        if (value.ativo && !value.whatsappNumberId) ctx.addIssue({ code: "custom", message: "Escolha o número de envio", path: ["whatsappNumberId"] })
        const names = value.motivosSemVenda.map((item) => item.nome.toLowerCase())
        if (new Set(names).size !== names.length) ctx.addIssue({ code: "custom", message: "Há motivos repetidos", path: ["motivosSemVenda"] })
        const fields = value.formulario.map((item) => item.nome.toLowerCase())
        if (new Set(fields).size !== fields.length) ctx.addIssue({ code: "custom", message: "Há campos com o mesmo nome", path: ["formulario"] })
    })
export type VisitSettingsInput = z.input<typeof visitSettingsSchema>
export type VisitSettingsData = z.output<typeof visitSettingsSchema>
