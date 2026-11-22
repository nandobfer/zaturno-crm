import { z } from "zod"
import { AUDIT_ACTIONS, AUDIT_GLOBAL_COMPANY } from "./constants"

export { AUDIT_GLOBAL_COMPANY }

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Identificador inválido")

/** Query de `GET /api/audit-logs` (listas em CSV ou parâmetro repetido). */
export const auditLogQuerySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(10),
    de: z.coerce.date().optional(),
    ate: z.coerce.date().optional(),
    usuarios: z.array(z.string().min(1)).optional(),
    acao: z.array(z.enum(AUDIT_ACTIONS)).optional(),
    entidade: z.array(z.string().min(1)).optional(),
    empresa: z.array(z.union([z.literal(AUDIT_GLOBAL_COMPANY), objectId])).optional(),
    /** `mcp` = só as ações feitas por agentes pelo MCP (ZC-19). */
    origem: z.enum(["mcp", "assistente"]).optional(),
})

export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>

export const AUDIT_LOG_ARRAY_KEYS = ["usuarios", "acao", "entidade", "empresa"] as const
