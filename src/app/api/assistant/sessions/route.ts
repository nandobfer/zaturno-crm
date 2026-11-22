import { created, ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { assistantSessionCreateSchema } from "@/features/assistant/schemas"
import { resolveOpenCompany, withAssistantRoute } from "@/features/assistant/server/route"
import { createSession, listSessions, toSessionDto } from "@/features/assistant/server/sessions"

export const dynamic = "force-dynamic"

/** GET /api/assistant/sessions — conversas da própria pessoa (`?arquivadas=1` para as arquivadas). */
export const GET = withAssistantRoute(async ({ req, auth }) => {
    const archived = req.nextUrl.searchParams.get("arquivadas")
    return ok(await listSessions(auth.userId, archived === null ? {} : { archived: archived === "1" }))
})

/** POST /api/assistant/sessions — nova conversa (a anterior continua na lista). */
export const POST = withAssistantRoute(async ({ req, auth }) => {
    const body = await parseBody(req, assistantSessionCreateSchema)
    if (!body.ok) return body.response
    const company = await resolveOpenCompany(auth, body.data.slug)
    return created(toSessionDto(await createSession(auth.userId, company?.id ?? null)))
})
