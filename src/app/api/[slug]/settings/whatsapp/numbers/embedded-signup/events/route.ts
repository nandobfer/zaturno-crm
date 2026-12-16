import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { loggerFor } from "@/lib/logger"
import { embeddedSignupEventSchema } from "@/features/whatsapp/numbers/schemas"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const LOG_MESSAGES = {
    CANCEL: "[whatsapp] Cadastro incorporado cancelado na Meta",
    ERROR: "[whatsapp] Erro no Cadastro incorporado da Meta",
    SEM_EVENTO: "[whatsapp] Cadastro incorporado encerrado sem evento da Meta",
    CONCLUIDO_SEM_CODE: "[whatsapp] Cadastro incorporado concluído na Meta sem code",
} as const

/**
 * POST /api/{slug}/settings/whatsapp/numbers/embedded-signup/events — tentativa do Cadastro incorporado encerrada sem
 * conclusão (etapa da Meta, erro, sessão, se a coexistência foi pedida e se a mensagem da Meta chegou atrasada). Só vai
 * para o log estruturado, com a empresa; nada é gravado. Code, token e PIN nunca entram (schema estrito).
 */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, embeddedSignupEventSchema)
        if (!body.ok) return body.response
        const { evento, currentStep, errorId, errorMessage, sessionId, coexistenciaPedida, tardio, ocorridoEm } = body.data
        loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info(
            {
                evento,
                etapaMeta: currentStep ?? null,
                errorId: errorId ?? null,
                errorMessage: errorMessage ?? null,
                sessionId: sessionId ?? null,
                coexistenciaPedida,
                tardio,
                ocorridoEm: ocorridoEm ?? null,
            },
            LOG_MESSAGES[evento],
        )
        return ok({ registrado: true })
    },
    { permission: "settings.whatsapp.edit" },
)
