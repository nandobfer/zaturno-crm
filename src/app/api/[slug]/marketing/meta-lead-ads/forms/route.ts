import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { listForms } from "@/features/marketing/meta-lead-ads/services/form-service"

/** GET — formulários das páginas conectadas. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listForms(ctx)))
