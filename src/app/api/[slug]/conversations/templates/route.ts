import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listSendableTemplates } from "@/features/conversations/services/template-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/conversations/templates — templates aprovados do número de envio da empresa (compositor). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listSendableTemplates(ctx)), { permission: "conversations.send_template" })
