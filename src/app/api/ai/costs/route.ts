import { withAuthRoute } from "@/lib/auth/route"
import { ok, validationError } from "@/lib/api/responses"
import { aiCostsQuerySchema } from "@/features/ai/costs"
import { computeAiCosts } from "@/features/ai-billing/server/usage-costs"

/**
 * GET /api/ai/costs?from&to&agent&company — painel "Custos por agente" (ZC-63): custo de tabela, custo efetivo e
 * economia em US$ e R$, por agente, por dia e divididos por provedor, modelo, chave/plano e empresa, com as opções do
 * filtro de empresa. Dado global da integração (todas as empresas, ou uma com `company`: id ou `none`), como as abas
 * Consumo. Sessão interna + `integrations.ai.view`.
 */
export const GET = withAuthRoute(
    async ({ req }) => {
        const parsed = aiCostsQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await computeAiCosts(parsed.data))
    },
    { permission: "integrations.ai.view" },
)
