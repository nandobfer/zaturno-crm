import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { embeddedSignupSchema } from "@/features/whatsapp/numbers/schemas"
import { getEmbeddedSignupConfig } from "@/features/whatsapp/embedded-signup/config"
import { connectEmbeddedSignupNumber } from "@/features/whatsapp/embedded-signup/connect-service"
import { EMBEDDED_SIGNUP_GUIDANCE, embeddedSignupLink, type EmbeddedSignupInfoDto } from "@/features/whatsapp/embedded-signup/types"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/{slug}/settings/whatsapp/numbers/embedded-signup — configuração pública do Cadastro incorporado (App ID,
 * Config ID e versão do SDK; nunca o App Secret), o link da tela que abre o fluxo e a orientação em pt-BR.
 */
export const GET = withCompanyRoute(
    async ({ ctx }) => {
        const info: EmbeddedSignupInfoDto = { config: await getEmbeddedSignupConfig(), link: embeddedSignupLink(ctx.company.slug), orientacao: [...EMBEDDED_SIGNUP_GUIDANCE] }
        return ok(info)
    },
    { permission: "settings.whatsapp.edit" },
)

/**
 * POST /api/{slug}/settings/whatsapp/numbers/embedded-signup — conclui o Cadastro incorporado: troca o code pelo token,
 * valida, inscreve o app, registra e cadastra o número (201). Falha = nada gravado e `details.etapa`; PIN de duas etapas
 * necessário = 409 `TWO_STEP_PIN_REQUIRED` com `details.sessaoId`.
 */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, embeddedSignupSchema)
        if (!body.ok) return body.response
        return ok({ number: await connectEmbeddedSignupNumber(ctx, body.data) }, { status: 201 })
    },
    { permission: "settings.whatsapp.edit" },
)
