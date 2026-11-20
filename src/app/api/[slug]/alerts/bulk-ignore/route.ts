import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { bulkIgnoreAlertsSchema } from "@/features/alerts/schemas"
import { bulkIgnoreAlerts } from "@/features/alerts/services/alert-service"

export const runtime = "nodejs"

/**
 * POST /api/{slug}/alerts/bulk-ignore — Ignorar em lote (#287), com `motivo` e `detalhe`:
 * - os filtrados: `{ visao, tipo, responsavel? }`; o servidor refaz a busca da tela (só abertos, no escopo da pessoa) e ignora até 5.000;
 * - os selecionados: `{ visao, ids }` (até 200); só os abertos que a pessoa vê.
 * Sem Tipo e sem ids → 400; Equipe sem a carteira sem restrição → 403; "visualizar como" → 403.
 */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, bulkIgnoreAlertsSchema)
        if (!body.ok) return body.response
        return ok(await bulkIgnoreAlerts(ctx, body.data))
    },
    { permission: "alerts.bulk_ignore" },
)
