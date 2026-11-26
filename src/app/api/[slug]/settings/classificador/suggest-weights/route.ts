import { withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { suggestWeights } from "@/features/classificador/services/weights-suggestion-service"

/** POST /api/{slug}/settings/classificador/suggest-weights — a IA propõe pesos e cortes (só números agregados). */
export const POST = withCompanyRoute(async ({ ctx }) => ok(await suggestWeights(ctx)), { permission: "classificador.configure" })
