import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withAuthRoute } from "@/lib/auth/route"
import { dbConnect } from "@/lib/db"
import { AUDIT_LOG_ARRAY_KEYS, auditLogQuerySchema } from "@/features/audit/schemas"
import { listAuditLogs } from "@/features/audit/services/audit-log-service"

/**
 * GET /api/audit-logs — trilha de auditoria global (todas as empresas + eventos globais).
 * Filtros: `de`, `ate`, `usuarios`, `acao`, `entidade`, `empresa` (ids e/ou `global`).
 */
export const GET = withAuthRoute(
    async ({ req }) => {
        const parsed = auditLogQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, AUDIT_LOG_ARRAY_KEYS))
        if (!parsed.success) return validationError(parsed.error)
        await dbConnect()
        return ok(await listAuditLogs(parsed.data))
    },
    { permission: "audit.view" },
)
