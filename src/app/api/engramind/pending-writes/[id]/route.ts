import { withAuthRoute } from "@/lib/auth/route"
import { ok } from "@/lib/api/responses"
import { DomainError } from "@/lib/auth/company-route"
import { discardPendingWrite } from "@/features/engramind/server/pending-writes"
import { AcaoAuditoria, auditEngramind, publishEngramind } from "@/features/engramind/server/shared"

/** DELETE /api/engramind/pending-writes/{id} — descarta uma pendência (a gravação não chega ao Engramind). */
export const DELETE = withAuthRoute<{ id: string }>(
    async ({ auth, params }) => {
        const id = decodeURIComponent(params.id)
        if (!(await discardPendingWrite(id))) throw new DomainError(404, "Pendência não encontrada")
        await auditEngramind(auth.userId, "pending_writes.discard", AcaoAuditoria.EXCLUIR, { pendencia: id })
        await publishEngramind({ type: "pending.updated" })
        return ok({ id })
    },
    { permission: "integrations.engramind.edit" },
)
