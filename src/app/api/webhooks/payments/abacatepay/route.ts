import { NextResponse, type NextRequest } from "next/server"

/**
 * Webhook público do AbacatePay (ZC-23). Sem sessão: a origem é provada pelo segredo gerado pelo Zaturno e a
 * integridade, pelo HMAC do corpo bruto (módulo `@nandobfer/integracoes/pagamentos`, ZC-71). Processa dentro da
 * requisição: 2xx = entregue; 500 = o gateway tenta de novo; 401 = recusado sem efeito nenhum.
 */

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

export async function POST(req: NextRequest) {
    const rawBody = Buffer.from(await req.arrayBuffer())
    await import("@/lib/integrations/runtime")
    const { handleWebhook } = await import("@nandobfer/integracoes/pagamentos/server")
    const result = await handleWebhook("abacatepay", { rawBody, headers: req.headers, url: req.url })
    return NextResponse.json(result.body, { status: result.status })
}
