import { withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { listContactMemories } from "@/features/sales-agent/services/contact-memory-service"

/** GET /api/{slug}/conversations/{id}/contact-memories — memórias do contato (registradas pelo agente). */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await listContactMemories(ctx, params.id)), { permission: "conversations.view" })
