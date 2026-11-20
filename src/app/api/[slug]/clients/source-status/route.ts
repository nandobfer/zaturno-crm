import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getSourceStatus } from "@/features/data-sources/panels/service"

/** GET /api/{slug}/clients/source-status — situação da fonte dos clientes para quem usa o CRM (sem permissão de integração). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getSourceStatus(ctx.companyId)))
