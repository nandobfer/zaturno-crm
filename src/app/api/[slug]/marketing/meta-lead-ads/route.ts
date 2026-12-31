import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getOverview } from "@/features/marketing/meta-lead-ads/services/form-service"

/** GET — disponibilidade da conexão e páginas da empresa (ZC-96); `marketing.view` ou `marketing.configure`. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getOverview(ctx)))
