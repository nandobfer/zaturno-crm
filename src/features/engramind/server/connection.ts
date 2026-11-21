import { dbConnect } from "@/lib/db"
import type { EngramindConnectionDto } from "../types"
import { engramindConnection, webhookUrlOf } from "./client"
import { memoryContextHealth } from "./memory-context"
import { ENGRAMIND_STATE_ID, EngramindState } from "./models"
import { pendingWritesSummary } from "./pending-writes"

/** Estado da integração para a tela (sem segredos: só se cada token existe). */
export async function getConnectionState(): Promise<EngramindConnectionDto> {
    await dbConnect()
    const [connection, state, health, pending] = await Promise.all([engramindConnection(), EngramindState.findById(ENGRAMIND_STATE_ID).lean(), memoryContextHealth(), pendingWritesSummary()])
    const bootstrap = state?.bootstrap
    return {
        configured: Boolean(connection),
        webhookUrl: connection?.publicAppUrl ? webhookUrlOf(connection.publicAppUrl) : null,
        bootstrap: bootstrap?.steps
            ? {
                  ok: Boolean(bootstrap.ok),
                  ranAt: new Date(bootstrap.ranAt).toISOString(),
                  steps: bootstrap.steps.map((step) => ({ id: step.id, label: step.label, status: step.status, message: step.message, at: new Date(step.at).toISOString() })),
              }
            : null,
        agentTokenConfigured: Boolean(connection?.agentToken),
        webhookSecretConfigured: Boolean(connection?.webhookSecret),
        memoryContext: health,
        pending: {
            total: pending.total,
            lastRunAt: state?.pendingWrites?.lastRunAt ? new Date(state.pendingWrites.lastRunAt).toISOString() : null,
            failures: pending.failures,
        },
    }
}
