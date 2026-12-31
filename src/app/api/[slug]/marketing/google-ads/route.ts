import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getGoogleAds } from "@/features/marketing/google-ads/services/overview"

/** GET /api/{slug}/marketing/google-ads — conexões, contas, ações e vínculos (ZC-98), sem ids do Google nem segredos. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getGoogleAds(ctx)), { anyPermission: ["marketing.view", "marketing.configure", "marketing.manage_sends"] })
