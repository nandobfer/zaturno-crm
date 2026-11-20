import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listClientDocuments } from "@/features/proposals/services/client-document-history"

type Params = { id: string }

/**
 * GET /api/{slug}/clients/{id}/documents — histórico de cotações (`quotes.view`) e propostas
 * (`proposals.view`) do cliente, de todos os leads no escopo de quem vê, mais recentes primeiro.
 * Exige `clients.view` e ao menos uma das duas permissões.
 */
export const GET = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await listClientDocuments(ctx, params.id)), { anyPermission: ["proposals.view", "quotes.view"] })
