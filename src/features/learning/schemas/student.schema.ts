import { z } from "zod"

/** Contratos Zod da área dos alunos (`/api/learning/me/**`), compartilhados pela API e pelo cliente. */

/** Limite sensato de segundos aceitos (24 h): rejeita lixo antes de chegar ao serviço. */
const SECONDS_MAX = 24 * 60 * 60

export const positionSchema = z.object({
    posicaoSegundos: z.number().finite("Informe a posição em segundos.").min(0).max(SECONDS_MAX),
    maisAdianteSegundos: z.number().finite("Informe o ponto mais adiante em segundos.").min(0).max(SECONDS_MAX),
})
export type PositionPayload = z.infer<typeof positionSchema>

/** `?empresa=<slug>&tela=<rota do CRM sem o slug>`; ambos opcionais (origem ausente = sem bloco de ajuda). */
export const homeQuerySchema = z.object({
    empresa: z.string().trim().max(60).optional(),
    tela: z.string().trim().max(120).optional(),
})
export type HomeQueryPayload = z.infer<typeof homeQuerySchema>
