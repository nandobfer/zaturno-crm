import { inboundRoute } from "@/features/data-sources/inbound/inbound-route"

export const runtime = "nodejs"
export const maxDuration = 60

/** POST /api/entrada/v1/{slug}/produtos — API de entrada (token da empresa; OpenAPI em /api/docs). */
export const POST = inboundRoute("produtos")
