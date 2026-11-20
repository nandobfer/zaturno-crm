import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { proposalPdfUrl } from "@/features/proposals/services/proposal-service"

/** GET /api/{slug}/leads/{id}/proposals/{proposalId}/pdf?download=1 — URL assinada do PDF. */
export const GET = withCompanyRoute<{ id: string; proposalId: string }>(
    async ({ req, ctx, params }) => ok({ url: await proposalPdfUrl(ctx, params.id, params.proposalId, req.nextUrl.searchParams.get("download") === "1") }),
    { permission: "proposals.view" },
)
