import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { paymentConditionInputSchema } from "@/features/products/payment-condition-schemas"
import { createPaymentCondition, listPaymentConditions } from "@/features/products/services/payment-condition-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/settings/payment-conditions — condições da empresa (base primeiro, arquivadas por último). Quem vê produtos também lê (colunas dos preços). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listPaymentConditions(ctx.companyId)), { anyPermission: ["settings.products.view", "products.view"] })

/** POST /api/{slug}/settings/payment-conditions — cria uma condição (chave gerada do nome). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, paymentConditionInputSchema)
        if (!body.ok) return body.response
        return created(await createPaymentCondition(ctx, body.data))
    },
    { permission: "settings.products.manage" },
)
