import { NextResponse } from "next/server"
import { authErrorResponse, isAuthorizationError, requireAnyPermission } from "@/lib/auth/server"
import { INTEGRATION_VIEW_KEYS } from "@/lib/integrations/catalog"
import { logApiError } from "@/lib/logger"
import { listIntegrations } from "@/features/integrations/services/integration-service"

/**
 * GET /api/integrations — integrações que o usuário pode visualizar, com ambiente, modo
 * debug e o último status do teste de conexão.
 */
export async function GET() {
    try {
        const ctx = await requireAnyPermission(INTEGRATION_VIEW_KEYS)
        const data = await listIntegrations((key) => ctx.can(key))
        return NextResponse.json({ success: true, data })
    } catch (error) {
        if (isAuthorizationError(error)) return authErrorResponse(error, "api")
        logApiError({ route: "/api/integrations", method: "GET", error })
        return NextResponse.json({ success: false, error: "Erro ao listar integrações" }, { status: 500 })
    }
}
