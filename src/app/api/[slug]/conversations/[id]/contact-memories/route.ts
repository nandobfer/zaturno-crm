import { withCompanyRoute } from "@/lib/auth/company-route"
import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { contactMemoryListQuerySchema } from "@/features/ai/schemas"
import { listContactMemories } from "@/features/sales-agent/services/contact-memory-service"

/**
 * GET /api/{slug}/conversations/{id}/contact-memories — memórias do contato (registradas pelo agente): as ativas ou,
 * com `?arquivadas=1`, as arquivadas mais recentes (até 5).
 */
export const GET = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const parsed = contactMemoryListQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await listContactMemories(ctx, params.id, { arquivadas: parsed.data.arquivadas }))
    },
    { permission: "conversations.view" },
)
