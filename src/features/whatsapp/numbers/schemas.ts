import { z } from "zod"
import { clip, DIAGNOSTIC_LIMITS, DIAGNOSTIC_RAW_MAX, sanitizeDiagnosticText } from "../embedded-signup/diagnostic"
import { EMBEDDED_SIGNUP_FINISH_EVENTS } from "../embedded-signup/types"
import { READ_RECEIPT_MODES } from "./constants"

/**
 * Cadastro de um número de WhatsApp da empresa — o MESMO schema na tela (react-hook-form) e na API.
 * Segredos (token, App Secret, PIN) são só de escrita: vazio = mantém o atual (obrigatórios no
 * cadastro, conferido no servidor). Na alteração, WABA e Phone ID ficam travados: outro número é
 * cadastrado à parte (ZC-37). Mensagens pt-BR.
 */

const digits = (label: string) =>
    z
        .string()
        .trim()
        .min(1, `${label}: obrigatório`)
        .regex(/^\d+$/, `${label}: use só dígitos`)
        .max(40, `${label}: até 40 dígitos`)

const twoStepPin = z
    .string()
    .trim()
    .default("")
    .refine((value) => value === "" || /^\d{6}$/.test(value), "PIN de duas etapas: 6 dígitos")

export const whatsAppNumberSchema = z.object({
    wabaId: digits("Identificador da WABA"),
    phoneNumberId: digits("Identificador do número"),
    appId: digits("App ID"),
    accessToken: z.string().trim().max(1024, "Token de acesso: até 1024 caracteres").default(""),
    appSecret: z.string().trim().max(256, "App Secret: até 256 caracteres").default(""),
    twoStepPin,
    rotulo: z.string().trim().max(120, "Rótulo: até 120 caracteres").default(""),
})
export type WhatsAppNumberFormInput = z.input<typeof whatsAppNumberSchema>
export type WhatsAppNumberFormData = z.output<typeof whatsAppNumberSchema>

export const readReceiptSchema = z.object({
    confirmacaoLeitura: z.enum(READ_RECEIPT_MODES, { message: "Escolha quando confirmar a leitura" }),
    digitando: z.boolean(),
})

export type ReadReceiptFormData = z.infer<typeof readReceiptSchema>

/** Interruptor "Ativo" (`settings.whatsapp.select`). */
export const numberActiveSchema = z.object({ ativo: z.boolean({ message: "Informe se o número fica ativo" }) })

export type NumberActiveFormData = z.infer<typeof numberActiveSchema>

/**
 * Cadastro incorporado (ZC-81): o `code` do `FB.login` e os ids que a Meta mandou pelo `postMessage`. O code vale ~30 s e
 * é trocado pelo servidor; nunca é gravado nem devolvido.
 */
export const embeddedSignupSchema = z.object({
    code: z.string().trim().min(1, "Código da Meta: obrigatório").max(2048, "Código da Meta: inválido"),
    wabaId: digits("Identificador da WABA"),
    phoneNumberId: digits("Identificador do número"),
    evento: z.enum(EMBEDDED_SIGNUP_FINISH_EVENTS, { message: "Conclusão do Cadastro incorporado inválida" }),
    rotulo: z.string().trim().max(120, "Rótulo: até 120 caracteres").default(""),
})

export type EmbeddedSignupFormData = z.output<typeof embeddedSignupSchema>

/** PIN de duas etapas pedido quando o número já tem verificação definida fora do Zaturno (mesma regra do cadastro). */
export const embeddedSignupPinSchema = z.object({
    twoStepPin: twoStepPin.refine((value) => value !== "", "PIN de duas etapas: obrigatório"),
})

export type EmbeddedSignupPinFormInput = z.input<typeof embeddedSignupPinSchema>
export type EmbeddedSignupPinFormData = z.output<typeof embeddedSignupPinSchema>

/**
 * Tentativa do Cadastro incorporado encerrada sem `code` (cancelamento, erro, sem mensagem da Meta ou conclusão sem
 * autorização), só para o log (sem banco nem auditoria). Estrito: chave desconhecida (code, token, PIN…) é recusada.
 * Texto comprido é cortado (não recusado, para não perder o registro) e o texto livre da Meta passa pela máscara de
 * segredos antes do log.
 */
const diagnosticId = (max: number) =>
    z
        .string()
        .trim()
        .max(DIAGNOSTIC_RAW_MAX)
        .nullish()
        .transform((value) => (value ? clip(value, max) : null))

export const embeddedSignupEventSchema = z
    .object({
        evento: z.enum(["CANCEL", "ERROR", "SEM_EVENTO", "CONCLUIDO_SEM_CODE"]),
        currentStep: diagnosticId(DIAGNOSTIC_LIMITS.currentStep),
        errorId: diagnosticId(DIAGNOSTIC_LIMITS.errorId),
        errorMessage: z.string().max(DIAGNOSTIC_RAW_MAX).nullish().transform(sanitizeDiagnosticText),
        sessionId: diagnosticId(DIAGNOSTIC_LIMITS.sessionId),
        coexistenciaPedida: z.boolean(),
        tardio: z.boolean().default(false),
        ocorridoEm: z.iso.datetime({ offset: true }).nullish(),
    })
    .strict()

export type EmbeddedSignupEventData = z.output<typeof embeddedSignupEventSchema>
