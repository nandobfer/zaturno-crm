import { z } from "zod"
import { readReceiptSchema } from "../numbers/schemas"
import { PHONE_REPLY_MINUTES_MAX, PHONE_REPLY_MODES } from "./constants"

/** Schemas do WhatsApp Web (ZC-47): os mesmos na tela (react-hook-form) e nas rotas. */

export const instanceLabelSchema = z.string().trim().min(1, "Informe o rótulo da instância").max(60, "Use até 60 caracteres")

export const createInstanceSchema = z.object({ rotulo: instanceLabelSchema })
export type CreateInstanceInput = z.infer<typeof createInstanceSchema>

export const renameInstanceSchema = z.object({ rotulo: instanceLabelSchema })

/** Telefone do pareamento: só dígitos, com DDI e DDD (copiado do Opex). */
export const phoneNumberSchema = z
    .string()
    .transform((value) => value.replace(/\D/g, ""))
    .pipe(z.string().min(10, "Informe o número com DDI e DDD (ex.: 5531999999999)").max(15, "Número longo demais"))

export const connectInstanceSchema = z.discriminatedUnion("mode", [z.object({ mode: z.literal("qr") }), z.object({ mode: z.literal("pairing"), numero: phoneNumberSchema })])
export type ConnectInstanceInput = z.infer<typeof connectInstanceSchema>

export const instanceActiveSchema = z.object({ ativo: z.boolean() })

/** Confirmação de leitura e "Digitando": os mesmos textos e regras dos números da Meta. */
export const instanceReadReceiptSchema = readReceiptSchema

export const phoneReplySchema = z.object({
    modo: z.enum(PHONE_REPLY_MODES),
    minutos: z.coerce.number().int("Use minutos inteiros").min(1, "Use pelo menos 1 minuto").max(PHONE_REPLY_MINUTES_MAX, "Use até 24 horas (1440 minutos)"),
})
export type PhoneReplyInput = z.infer<typeof phoneReplySchema>

export const instanceLeadsSchema = z.object({ criaLeads: z.boolean() })
