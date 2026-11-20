import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { importRowsBodySchema } from "@/features/spreadsheet-import/types"
import { importClients } from "@/features/clients/services/client-import-service"

/** POST /api/{slug}/clients/import — revalida e grava só as linhas válidas; audita os totais. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, importRowsBodySchema)
        if (!body.ok) return body.response
        return ok(await importClients(ctx, body.data.rows, body.data.arquivoNome))
    },
    { permission: "clients.import" },
)
