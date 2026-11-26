import { NextResponse, type NextRequest } from "next/server"
import { runAfterResponse } from "@/lib/after-response"
import { loggerFor } from "@/lib/logger"
import { WHATSAPP_WEB_WEBHOOK_SECRET_HEADER } from "@/features/whatsapp/evolution/constants"
import { authenticateWhatsAppWebWebhook, processWhatsAppWebEvent } from "@/features/whatsapp/evolution/server/webhook"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

/**
 * POST /api/webhooks/whatsapp-web/{instanceId} — webhook público do WhatsApp Web (Evolution API, ZC-47), um por
 * instância, autenticado SÓ pelo segredo da instância no header `x-zaturno-webhook-secret`. Sem segredo ou com segredo
 * inválido → 401. Instância inexistente ou excluída → 200 e descarte. Responde 200 logo e processa depois da resposta.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ instanceId: string }> }) {
    const { instanceId } = await params
    const raw = await req.text()
    const auth = await authenticateWhatsAppWebWebhook(instanceId, raw, req.headers.get(WHATSAPP_WEB_WEBHOOK_SECRET_HEADER))
    if (auth.kind === "ignored") {
        loggerFor({}).debug({ instanceId, motivo: auth.reason }, "[whatsapp-web] Evento ignorado")
        return NextResponse.json({ received: true, outcome: "ignorado" })
    }
    if (auth.kind === "rejected") {
        loggerFor({}).warn({ instanceId, motivo: auth.reason }, "[whatsapp-web] Evento recusado")
        return NextResponse.json({ error: auth.status === 401 ? "Não autorizado" : "Corpo inválido" }, { status: auth.status })
    }
    const { instance, body } = auth
    runAfterResponse("whatsapp-web-webhook", () => processWhatsAppWebEvent(instance, body))
    return NextResponse.json({ received: true, outcome: "recebido" })
}
