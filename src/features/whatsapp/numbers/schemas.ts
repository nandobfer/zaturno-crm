import { z } from "zod"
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

export const whatsAppNumberSchema = z.object({
    wabaId: digits("Identificador da WABA"),
    phoneNumberId: digits("Identificador do número"),
    appId: digits("App ID"),
    accessToken: z.string().trim().max(1024, "Token de acesso: até 1024 caracteres").default(""),
    appSecret: z.string().trim().max(256, "App Secret: até 256 caracteres").default(""),
    twoStepPin: z
        .string()
        .trim()
        .default("")
        .refine((value) => value === "" || /^\d{6}$/.test(value), "PIN de duas etapas: 6 dígitos"),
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
