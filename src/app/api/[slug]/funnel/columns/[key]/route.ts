import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { updateColumnSchema } from "@/features/funnel/board-schemas"
import { deleteFunnelColumn, updateFunnelColumn } from "@/features/funnel/services/funnel-board-service"

export const runtime = "nodejs"

/** PATCH /api/{slug}/funnel/columns/{key} — edita nome, cor, ícone, descrição e regras (a chave nunca muda). */
export const PATCH = withCompanyRoute<{ key: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, updateColumnSchema)
        if (!body.ok) return body.response
        return ok(await updateFunnelColumn(ctx, params.key, body.data))
    },
    { permission: "funnel.columns.edit" },
)

/** DELETE /api/{slug}/funnel/columns/{key} — exclui coluna vazia e fora de uso (409 `COLUMN_NOT_EMPTY`/`COLUMN_AUTOMATION_IN_USE`). */
export const DELETE = withCompanyRoute<{ key: string }>(async ({ ctx, params }) => ok(await deleteFunnelColumn(ctx, params.key)), { permission: "funnel.columns.edit" })
