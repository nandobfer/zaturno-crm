import { withAuthRoute } from "@/lib/auth/route"
import { ok } from "@/lib/api/responses"
import { flushPendingWrites } from "@/features/engramind/server/pending-writes"
import { AcaoAuditoria, auditEngramind } from "@/features/engramind/server/shared"

/** POST /api/engramind/pending-writes — "Entregar agora": entrega as memórias pendentes. */
export const POST = withAuthRoute(
    async ({ auth }) => {
        const result = await flushPendingWrites()
        await auditEngramind(auth.userId, "pending_writes.flush", AcaoAuditoria.EXECUTAR, { ...result })
        return ok(result)
    },
    { permission: "integrations.engramind.edit" },
)
