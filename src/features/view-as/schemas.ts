import { parseViewAs, type ViewAs } from "@nandobfer/perfix"
import { z } from "zod"

/** Mesma validação estrita da biblioteca (formato do cabeçalho `x-perfix-view-as`). */
export const viewAsSchema = z.custom<ViewAs>((value) => parseViewAs(value) !== null, { message: "Simulação inválida" })

export const VIEW_AS_USERS_LIMIT = 20

/** `GET /api/view-as/users?q=&limit=` */
export const viewAsUsersQuerySchema = z.object({
    q: z.string().trim().max(100, "Busca muito longa").optional().default(""),
    limit: z.coerce.number().int().min(1).max(VIEW_AS_USERS_LIMIT).optional().default(VIEW_AS_USERS_LIMIT),
})

export type ViewAsUsersQuery = z.infer<typeof viewAsUsersQuerySchema>

/** `GET /api/view-as/branches?slug=` */
export const viewAsBranchesQuerySchema = z.object({
    slug: z.string().trim().min(1, "Informe a empresa").max(80),
})

/** `POST /api/view-as/events` — início, troca e fim (auditoria). */
export const viewAsEventSchema = z.object({
    evento: z.enum(["inicio", "troca", "fim"]),
    /** Simulação iniciada/trocada (início e troca) ou encerrada (fim). */
    viewAs: viewAsSchema,
    /** Empresa atual (slug), quando houver. */
    slug: z.string().trim().min(1).max(80).nullable().optional(),
})

export type ViewAsEventInput = z.infer<typeof viewAsEventSchema>

export interface ViewAsRoleOption {
    id: string
    slug: string
    nome: string
    cor: string
    posicao: number
    escopos: string[]
    /** Cargo com coringa (escolher encerra a simulação). */
    coringa: boolean
}

export interface ViewAsBranchOption {
    id: string
    nome: string
    codigo: string
}

export interface ViewAsUserOption {
    id: string
    nome: string
    email: string
    cargos: { id: string; nome: string; cor: string }[]
}
