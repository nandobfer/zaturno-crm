import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { clientBranchChangeSchema } from "@/features/clients/schemas"
import { changeClientBranch } from "@/features/clients/services/client-branch-service"

type Params = { id: string }

/** PATCH /api/{slug}/clients/{id}/branch — `{ filialId, motivo }`: troca a filial do cliente (com o motivo). */
export const PATCH = withCompanyRoute<Params>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, clientBranchChangeSchema)
        if (!body.ok) return body.response
        return ok(await changeClientBranch(ctx, params.id, body.data))
    },
    { permission: "clients.branch.edit" },
)
