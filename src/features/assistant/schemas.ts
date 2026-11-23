import { z } from "zod"
import { ASSISTANT_MESSAGE_MAX, ASSISTANT_TITLE_MAX } from "./constants"

/** Schemas da API do chat do Agente Assistente (os mesmos na tela). */

const slugField = z.string().trim().max(80).nullable().optional()

export const assistantSessionCreateSchema = z.object({ slug: slugField })

/** Tela aberta no navegador (ZC-24): caminho, elementos destacáveis visíveis e o guia/passo à vista. */
export const screenContextSchema = z.object({
    caminho: z.string().trim().min(1).max(300),
    alvos: z.array(z.string().trim().min(1).max(120)).max(150).default([]),
    guia: z
        .object({
            id: z.string().regex(/^[a-f0-9]{24}$/i),
            versao: z.number().int().min(1),
            titulo: z.string().max(120),
            passo: z.number().int().min(1),
            totalPassos: z.number().int().min(1),
            tituloPasso: z.string().max(120),
            textoPasso: z.string().max(400),
        })
        .optional(),
})

export const assistantMessageSchema = z.object({
    text: z.string().trim().min(1, "Escreva uma mensagem").max(ASSISTANT_MESSAGE_MAX, "Mensagem longa demais"),
    /** Empresa aberta no navegador (resolvida no servidor). */
    slug: slugField,
    tela: screenContextSchema.nullable().optional(),
    /** Id do balão otimista, devolvido na mensagem gravada para a tela não duplicar. */
    clientMessageId: z
        .string()
        .regex(/^[A-Za-z0-9_-]{8,64}$/, "Identificador inválido")
        .optional(),
})

export const assistantSessionPatchSchema = z
    .object({
        title: z.string().trim().min(1, "Informe o título").max(ASSISTANT_TITLE_MAX, "Até 60 caracteres").optional(),
        archived: z.boolean().optional(),
    })
    .refine((value) => value.title !== undefined || value.archived !== undefined, "Nada para alterar")

export const assistantDecisionSchema = z.object({ decision: z.enum(["confirm", "cancel"]), slug: slugField })

export const assistantMemoryScopeSchema = z.discriminatedUnion("escopo", [
    z.object({ escopo: z.literal("global") }),
    z.object({ escopo: z.literal("empresa"), companyId: z.string().regex(/^[a-f0-9]{24}$/i, "Empresa inválida") }),
    z.object({ escopo: z.literal("usuario"), userId: z.string().regex(/^[a-f0-9]{24}$/i, "Pessoa inválida") }),
])
