import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { followSubscription } from "@/features/billing/services/apply-plan"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/companies/{id}/plan/follow-subscription — "Seguir assinatura": tira a sobreposição da administração (D17). */
export const POST = withAuthRoute<{ id: string }>(async ({ auth, params }) => ok(await followSubscription(params.id, auth)), { permission: "companies.plan" })
