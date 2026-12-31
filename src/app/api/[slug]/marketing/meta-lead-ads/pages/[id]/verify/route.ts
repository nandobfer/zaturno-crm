import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { verifyPage } from "@/features/marketing/meta-lead-ads/services/connection-service"

/** POST — confere o acesso e a assinatura da página. */
export const POST = withCompanyRoute<{ slug: string; id: string }>(
    async ({ ctx, params }) => {
        await verifyPage(ctx, params.id)
        return ok({ id: params.id })
    },
    { permission: "marketing.configure" },
)
