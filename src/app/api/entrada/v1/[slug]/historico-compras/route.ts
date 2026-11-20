import { inboundRoute } from "@/features/data-sources/inbound/inbound-route"

export const runtime = "nodejs"
export const maxDuration = 60

/** POST /api/entrada/v1/{slug}/historico-compras — API de entrada: compras mensais por cliente, produto e filial (OpenAPI em /api/docs). */
export const POST = inboundRoute("historicoCompras")
