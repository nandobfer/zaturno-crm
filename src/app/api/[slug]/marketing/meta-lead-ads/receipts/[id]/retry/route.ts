import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { recoverReceipt } from "@/features/marketing/meta-lead-ads/services/receipt-service"

/** POST — põe o recebimento de volta na fila. */
export const POST = withCompanyRoute<{ slug: string; id: string }>(async ({ ctx, params }) => ok(await recoverReceipt(ctx, params.id)), { permission: "marketing.configure" })
