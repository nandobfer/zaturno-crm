import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { runInstanceAction } from "@/features/whatsapp/evolution/server/instances"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/{slug}/settings/whatsapp/web/instances/{instanceId}/logout — desconecta o celular. */
export const POST = withCompanyRoute<{ instanceId: string }>(async ({ ctx, params }) => ok({ instance: await runInstanceAction(ctx, params.instanceId, "logout") }), {
    permission: "settings.whatsapp.edit",
})
