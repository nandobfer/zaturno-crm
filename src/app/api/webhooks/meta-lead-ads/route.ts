import { NextResponse, type NextRequest } from "next/server"
import { receiveLeadAdsWebhook, verifyLeadAdsHandshake } from "@/features/marketing/meta-lead-ads/services/webhook"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

/** Webhook público dos formulários instantâneos da Meta (ZC-96), autenticado pela assinatura do app: ver a OpenAPI. */
export async function GET(req: NextRequest) {
    const challenge = await verifyLeadAdsHandshake(Object.fromEntries(req.nextUrl.searchParams))
    return challenge === null ? new NextResponse("Forbidden", { status: 403 }) : new NextResponse(challenge, { status: 200, headers: { "Content-Type": "text/plain" } })
}

export async function POST(req: NextRequest) {
    const { status, outcome } = await receiveLeadAdsWebhook(req)
    return NextResponse.json({ received: status === 200, outcome }, { status })
}
