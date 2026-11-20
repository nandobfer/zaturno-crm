import { NextResponse } from "next/server"
import { buildPublicApiSpec } from "@/features/public-api/openapi/spec"

/**
 * GET /api/openapi.json — especificação OpenAPI 3.1 da API do CRM.
 *
 * Pública (sem sessão nem token): expõe só o contrato, nenhum dado. É a `swaggerUrl` gerenciada
 * da integração API do CRM em Administração › Integrações.
 */
export const dynamic = "force-static"

export function GET() {
    return NextResponse.json(buildPublicApiSpec(), {
        headers: { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" },
    })
}
