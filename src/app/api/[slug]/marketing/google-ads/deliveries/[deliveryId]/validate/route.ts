import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { validateDelivery } from "@/features/marketing/google-ads/services/delivery-service"

/** POST — envia o marco ao Google só para conferência (`validateOnly`). */
export const POST = withCompanyRoute<{ deliveryId: string }>(async ({ ctx, params }) => ok(await validateDelivery(ctx, params.deliveryId)), { permission: "marketing.manage_sends" })
