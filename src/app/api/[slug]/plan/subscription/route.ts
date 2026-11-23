import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getBillingState } from "@/features/billing/services/billing-state"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/plan/subscription — cobrança da empresa: assinatura, blocos de vagas e dados de cobrança (ZC-23). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getBillingState(ctx)), { permission: "company_plan.view" })
