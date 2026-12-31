import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getDelivery } from "@/features/marketing/google-ads/services/delivery-service"

/** GET — diagnóstico de um envio. */
export const GET = withCompanyRoute<{ deliveryId: string }>(async ({ ctx, params }) => ok(await getDelivery(ctx, params.deliveryId)), { anyPermission: ["marketing.view", "marketing.manage_sends"] })
