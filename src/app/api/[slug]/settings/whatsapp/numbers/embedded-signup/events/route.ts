import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { loggerFor } from "@/lib/logger"
import { embeddedSignupEventSchema } from "@/features/whatsapp/numbers/schemas"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * POST /api/{slug}/settings/whatsapp/numbers/embedded-signup/events — cancelamento ou erro no fluxo da Meta (etapa em que
 * a pessoa saiu, id do erro e da sessão da Meta). Só vai para o log estruturado, com a empresa; nada é gravado.
 */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, embeddedSignupEventSchema)
        if (!body.ok) return body.response
        const { evento, currentStep, errorId, sessionId } = body.data
        loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info(
            { evento, etapaMeta: currentStep ?? null, errorId: errorId ?? null, sessionId: sessionId ?? null },
            evento === "CANCEL" ? "[whatsapp] Cadastro incorporado cancelado na Meta" : "[whatsapp] Erro no Cadastro incorporado da Meta",
        )
        return ok({ registrado: true })
    },
    { permission: "settings.whatsapp.edit" },
)
