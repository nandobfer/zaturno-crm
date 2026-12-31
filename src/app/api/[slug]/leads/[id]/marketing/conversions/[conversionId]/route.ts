import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getLeadConversion } from "@/features/marketing/conversions/services/conversion-query"

/** GET /api/{slug}/leads/{id}/marketing/conversions/{conversionId} — diagnóstico, revisões e tentativas. */
export const GET = withCompanyRoute<{ id: string; conversionId: string }>(async ({ ctx, params }) => ok(await getLeadConversion(ctx, params.id, params.conversionId)), { permission: "marketing.view" })
