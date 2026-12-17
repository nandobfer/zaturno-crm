import { NextResponse, type NextRequest } from "next/server"
import { getIntegrationConfig } from "@/lib/integrations/config"
import { integrationDebug } from "@/lib/integrations/debug"
import { runAfterResponse } from "@/lib/after-response"
import { authenticateMetaWebhook, processMetaWebhookBody } from "@/features/whatsapp/meta/webhook-processor"
import { metaWebhookVerifyQuerySchema } from "@/features/whatsapp/meta/webhook-schemas"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

/**
 * Webhook público da Meta (WhatsApp Cloud API), sem sessão: documentado na especificação OpenAPI.
 * GET: handshake — responde `hub.challenge` quando `hub.verify_token` confere com o token da
 * integração Meta. POST: valida `X-Hub-Signature-256` com o App Secret dos números citados no corpo;
 * assinatura inválida → 401; válida → 200 na hora e o processamento segue depois da resposta
 * (`runAfterResponse`; descartes e falhas vão para o debug da integração).
 */
export async function GET(req: NextRequest) {
    const parsed = metaWebhookVerifyQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams))
    let verifyToken: string | undefined
    try {
        verifyToken = (await getIntegrationConfig("meta")).webhookVerifyToken
    } catch {
        verifyToken = undefined
    }
    if (!parsed.success || !verifyToken || parsed.data["hub.verify_token"] !== verifyToken) {
        integrationDebug("meta").warn("Handshake do webhook recusado (token de verificação não confere ou não definido)")
        return new NextResponse("Forbidden", { status: 403 })
    }
    integrationDebug("meta").success("Handshake do webhook confirmado")
    return new NextResponse(parsed.data["hub.challenge"], { status: 200, headers: { "Content-Type": "text/plain" } })
}

export async function POST(req: NextRequest) {
    // Chegada no CRM (ZC-90): limita a atribuição da resposta às campanhas enviadas antes dela.
    const arrivedAt = new Date()
    const raw = Buffer.from(await req.arrayBuffer())
    const rejected = await authenticateMetaWebhook(raw, req.headers.get("x-hub-signature-256"))
    if (rejected) return NextResponse.json({ received: false, outcome: rejected.outcome }, { status: rejected.status })
    runAfterResponse("meta-webhook", () => processMetaWebhookBody(raw, arrivedAt))
    return NextResponse.json({ received: true, outcome: "recebido" }, { status: 200 })
}
