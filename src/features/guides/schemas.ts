import { z } from "zod"
import { GUIDE_LIMITS } from "./constants"
import { DYNAMIC_SEGMENT, isGuideRoutePattern } from "./catalog/routes"
import { guideTargetById } from "./catalog/targets"

/** Schemas dos guias (ZC-24): os MESMOS na API, no formulário do editor e nas ferramentas do MCP e do assistente. */

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Id inválido")

export const guideRouteField = z
    .string()
    .trim()
    .refine((value) => isGuideRoutePattern(value), "Escolha uma tela da lista")
    .describe("Padrão da tela no catálogo de rotas (ex.: /{empresa}/dashboard)")

export const guideActionSchema = z.object({
    rotulo: z.string().trim().min(1, "Informe o rótulo do botão").max(GUIDE_LIMITS.rotuloAcao, `Até ${GUIDE_LIMITS.rotuloAcao} caracteres`),
    destino: z
        .string()
        .trim()
        .refine((value) => isGuideRoutePattern(value) && !value.includes(DYNAMIC_SEGMENT), "Escolha uma tela da lista (sem item específico)")
        .describe("Padrão da tela de destino (sem {id})"),
    complemento: z
        .string()
        .trim()
        .max(GUIDE_LIMITS.complemento, `Até ${GUIDE_LIMITS.complemento} caracteres`)
        .refine((value) => value === "" || /^\?[\w\-.~%=&]+$/.test(value), "Use o formato ?secao=whatsapp")
        .default("")
        .describe("Parâmetros da tela de destino, ex.: ?secao=whatsapp"),
})

export const guideStepSchema = z.object({
    id: z.string().trim().min(1).max(40),
    titulo: z.string().trim().min(1, "Informe o título do passo").max(GUIDE_LIMITS.tituloPasso, `Até ${GUIDE_LIMITS.tituloPasso} caracteres`),
    texto: z.string().trim().min(1, "Escreva o texto do passo").max(GUIDE_LIMITS.textoPasso, `Até ${GUIDE_LIMITS.textoPasso} caracteres`),
    alvos: z
        .array(z.string().trim().refine((id) => Boolean(guideTargetById(id)), "Elemento desconhecido"))
        .max(GUIDE_LIMITS.alvos, `No máximo ${GUIDE_LIMITS.alvos} elementos por passo`)
        .refine((ids) => new Set(ids).size === ids.length, "Elemento repetido no passo")
        .default([])
        .describe("Ids dos elementos destacados, na ordem do realce (catálogo de elementos da tela)"),
    pularSemAlvo: z.boolean().default(false).describe("Pula o passo quando nenhum elemento dele está na tela da pessoa"),
    acoes: z.array(guideActionSchema).max(GUIDE_LIMITS.acoes, `No máximo ${GUIDE_LIMITS.acoes} botões por passo`).default([]),
})

export const guideContentSchema = z.object({
    titulo: z.string().trim().min(1, "Informe o título do guia").max(GUIDE_LIMITS.tituloGuia, `Até ${GUIDE_LIMITS.tituloGuia} caracteres`),
    passos: z.array(guideStepSchema).min(1, "O guia precisa de ao menos um passo").max(GUIDE_LIMITS.passos, `No máximo ${GUIDE_LIMITS.passos} passos`),
})

const revField = z.number().int().min(0).describe("Revisão lida do guia (`rev`): a corrida recebe 409")

export const guideCreateSchema = z.strictObject({
    rota: guideRouteField,
    titulo: z.string().trim().min(1, "Informe o título do guia").max(GUIDE_LIMITS.tituloGuia, `Até ${GUIDE_LIMITS.tituloGuia} caracteres`),
})

export const guideDraftSchema = z.strictObject({ rev: revField, conteudo: guideContentSchema })

export const guidePublishSchema = z.strictObject({
    rev: revField,
    notas: z.string().trim().max(GUIDE_LIMITS.notas, `Até ${GUIDE_LIMITS.notas} caracteres`).default(""),
    reexibir: z.boolean().default(false).describe("Mostrar de novo, uma vez, para quem já viu o guia"),
    conteudo: guideContentSchema.optional().describe("Conteúdo a publicar; sem ele, publica o rascunho salvo"),
})

export const guideActivateVersionSchema = z.strictObject({ rev: revField })

export const guideStatusSchema = z
    .strictObject({ rev: revField, ativo: z.boolean().optional(), arquivado: z.boolean().optional() })
    .refine((value) => value.ativo !== undefined || value.arquivado !== undefined, "Nada para alterar")

export const guideListQuerySchema = z.object({ situacao: z.enum(["ativos", "inativos", "arquivados", "todos"]).default("todos") })

// ---- Pessoa (exibição) ----

export const guideCurrentQuerySchema = z.object({ caminho: z.string().trim().min(1).max(300), slug: z.string().trim().max(80).optional() })

export const guideOpenedSchema = z.strictObject({ versao: z.number().int().min(1), slug: z.string().trim().max(80).nullable().optional() })

export const guideMissingTargetsSchema = z.strictObject({ versao: z.number().int().min(1), alvos: z.array(z.string().trim().min(1).max(120)).min(1).max(GUIDE_LIMITS.alvos * GUIDE_LIMITS.passos) })

export { objectId as guideObjectId }

export type GuideContent = z.output<typeof guideContentSchema>
export type GuideStep = z.output<typeof guideStepSchema>
export type GuideAction = z.output<typeof guideActionSchema>
export type GuideContentInput = z.input<typeof guideContentSchema>
