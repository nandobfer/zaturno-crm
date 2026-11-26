import { withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { suggestAffinities } from "@/features/classificador/services/affinity-suggestion-service"

/** POST /api/{slug}/settings/classificador/affinities/suggest — a IA sugere pares (chegam inativos). */
export const POST = withCompanyRoute(async ({ ctx }) => ok(await suggestAffinities(ctx)), { permission: "classificador.configure" })
