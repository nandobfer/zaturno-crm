import { withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { listClientContactMemories } from "@/features/sales-agent/services/contact-memory-service"

/** GET /api/{slug}/clients/{id}/contact-memories — memórias do agente dos contatos do cliente (ficha). */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await listClientContactMemories(ctx, params.id)), { permission: "clients.view" })
