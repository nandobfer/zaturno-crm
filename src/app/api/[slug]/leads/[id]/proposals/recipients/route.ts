import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listProposalRecipients } from "@/features/proposals/services/proposal-send-service"

/** GET /api/{slug}/leads/{id}/proposals/recipients — contatos do cliente com bloqueio e janela de 24 h. */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await listProposalRecipients(ctx, params.id)), { permission: "proposals.send" })
