import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getHistorySync, startHistorySync } from "@/features/whatsapp/evolution/server/history-sync"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

/** GET /api/{slug}/settings/whatsapp/web/instances/{instanceId}/history-sync — progresso da última sincronização. */
export const GET = withCompanyRoute<{ instanceId: string }>(async ({ ctx, params }) => ok({ sync: await getHistorySync(ctx, params.instanceId) }), {
    permission: "settings.whatsapp.view",
})

/** POST — sincroniza o histórico (importa sem criar leads, sem acionar o agente e sem notificar). */
export const POST = withCompanyRoute<{ instanceId: string }>(async ({ ctx, params }) => ok({ sync: await startHistorySync(ctx, params.instanceId) }, { status: 202 }), {
    permission: "settings.whatsapp.edit",
})
