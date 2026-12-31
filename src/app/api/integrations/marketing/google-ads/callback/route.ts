import { NextResponse } from "next/server"
import { fail } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { requireCompany } from "@/lib/auth/server"
import { loggerFor } from "@/lib/logger"
import { settingsPath } from "@/features/settings/tabs"
import { GOOGLE_ADS_CALLBACK_PATH, GOOGLE_ADS_SESSION_COOKIE, type AuthorizationReturn } from "@/features/marketing/google-ads/constants"
import { callbackUrl } from "@/features/marketing/google-ads/oauth"
import { consumeState, finishAuthorization } from "@/features/marketing/google-ads/services/connection-service"

/**
 * GET /api/integrations/marketing/google-ads/callback — retorno do Google (ZC-98). A empresa vem só da autorização
 * pendente guardada no servidor; o acesso e a permissão são conferidos de novo antes de trocar o código.
 */
export const GET = withAuthRoute(async ({ req, auth }) => {
    const query = req.nextUrl.searchParams
    const [state, sessao] = [query.get("state"), req.cookies.get(GOOGLE_ADS_SESSION_COOKIE)?.value]
    const pending = state && sessao ? await consumeState({ state, sessao, userId: auth.userId }) : null
    const base = callbackUrl()
    if (!pending || !base) return fail(400, "Esta autorização venceu ou já foi usada. Volte ao CRM e conecte de novo.", "MARKETING_GOOGLE_STATE")
    const ctx = await requireCompany(pending.slug)
    const back = (resultado: AuthorizationReturn) => {
        const url = new URL(settingsPath(ctx.company.slug, "marketing", "google-ads"), base)
        url.searchParams.set("google", resultado)
        const response = NextResponse.redirect(url, 303)
        response.cookies.set(GOOGLE_ADS_SESSION_COOKIE, "", { path: GOOGLE_ADS_CALLBACK_PATH, maxAge: 0 })
        return response
    }
    const code = query.get("code")
    if (!code) return back("cancelado")
    try {
        return back(await finishAuthorization(ctx, pending, code))
    } catch (error) {
        loggerFor({ companyId: ctx.companyId, userId: auth.userId, module: "marketing" }).warn({ err: error }, "[marketing] Autorização do Google Ads não concluída")
        return back("erro")
    }
})
