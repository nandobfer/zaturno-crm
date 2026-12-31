import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { disconnectPage } from "@/features/marketing/meta-lead-ads/services/connection-service"

/** DELETE — desconecta a página: apaga a credencial e pausa os formulários dela. */
export const DELETE = withCompanyRoute<{ slug: string; id: string }>(
    async ({ ctx, params }) => {
        await disconnectPage(ctx, params.id)
        return ok({ id: params.id })
    },
    { permission: "marketing.configure" },
)
