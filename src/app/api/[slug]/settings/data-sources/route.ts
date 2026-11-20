import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getDataSourceSettings } from "@/features/data-sources/services/data-source-settings"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/settings/data-sources — de onde vem cada entidade da empresa, totais e sincronização. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getDataSourceSettings(ctx)), { permission: "settings.datasources.view" })
