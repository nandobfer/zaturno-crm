import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { syncPageForms } from "@/features/marketing/meta-lead-ads/services/form-service"

/** POST — relê os formulários da página na Meta. */
export const POST = withCompanyRoute<{ slug: string; id: string }>(
    async ({ ctx, params }) => {
        await syncPageForms(ctx, params.id)
        return ok({ id: params.id })
    },
    { permission: "marketing.configure" },
)
