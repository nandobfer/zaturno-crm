import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { getMyLegal } from "@/features/legal/services/legal-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/users/me/terms — versão vigente dos termos e o aceite do usuário real (liberada com aceite pendente). */
export const GET = withAuthRoute(async ({ auth }) => ok(await getMyLegal(auth)), { allowPendingTerms: true, allowPendingCompany: true })
