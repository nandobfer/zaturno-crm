import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { disconnect } from "@/features/marketing/google-ads/services/connection-service"

/** DELETE — desconecta a conta do Google (funciona também sem o plano). */
export const DELETE = withCompanyRoute<{ connectionId: string }>(async ({ ctx, params }) => ok(await disconnect(ctx, params.connectionId)), { permission: "marketing.configure" })
