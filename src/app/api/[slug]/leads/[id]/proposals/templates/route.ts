import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listLeadProposalTemplates } from "@/features/proposals/services/proposal-service"

/** GET /api/{slug}/leads/{id}/proposals/templates — modelos da filial do cliente e os de todas as filiais. */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await listLeadProposalTemplates(ctx, params.id)), { permission: "proposals.create" })
