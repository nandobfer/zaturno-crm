import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { importRowsBodySchema } from "@/features/spreadsheet-import/types"
import { validateAudienceList } from "@/features/campaigns/services/audience-list-service"

export const runtime = "nodejs"

/**
 * POST /api/{slug}/campaigns/audience-list/validate — prévia da lista de clientes da campanha: cada linha
 * (CNPJ/CPF) vira encontrado, não encontrado, fora da carteira/filial, repetido ou inválido. Nada é gravado:
 * a lista entra no segmento e é salva (e auditada) com a campanha.
 */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, importRowsBodySchema)
        if (!body.ok) return body.response
        return ok(await validateAudienceList(ctx, body.data.rows))
    },
    { permission: "campaigns.edit" },
)
