import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listSendableTemplates, templateNumberFor } from "@/features/conversations/services/template-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/{slug}/conversations/templates[?conversa=|?numero=] — templates aprovados do número da conversa
 * (compositor) ou do número escolhido (sem nenhum, o único ativo da empresa).
 */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => ok(await listSendableTemplates(ctx, await templateNumberFor(ctx, req.nextUrl.searchParams))),
    { permission: "conversations.send_template" },
)
