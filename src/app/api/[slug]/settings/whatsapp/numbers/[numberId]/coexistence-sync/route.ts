import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { requestCompanyCoexistenceSync } from "@/features/whatsapp/embedded-signup/coexistence-sync"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * POST /api/{slug}/settings/whatsapp/numbers/{numberId}/coexistence-sync — pede de novo à Meta os contatos e o histórico
 * do app WhatsApp Business (só número em coexistência, nas 24 h seguintes à conexão).
 */
export const POST = withCompanyRoute<{ numberId: string }>(async ({ ctx, params }) => ok({ number: await requestCompanyCoexistenceSync(ctx, params.numberId) }), {
    permission: "settings.whatsapp.edit",
})
