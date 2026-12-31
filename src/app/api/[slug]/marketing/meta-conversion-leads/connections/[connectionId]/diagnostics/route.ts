import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getDiagnostics } from "@/features/marketing/conversions/destinations/meta-conversion-leads/diagnostics-service"

/** GET …/{connectionId}/diagnostics — marcos dentro da retenção, só das oportunidades ao alcance da pessoa. */
export const GET = withCompanyRoute<{ connectionId: string }>(async ({ ctx, params }) => ok(await getDiagnostics(ctx, params.connectionId)), { permission: "marketing.view" })
