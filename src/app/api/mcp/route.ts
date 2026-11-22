import type { NextRequest } from "next/server"
import { handleMcpRequest } from "@/features/mcp/server/handler"
import { logApiError } from "@/lib/logger"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * POST /api/mcp — servidor MCP do Zaturno (ZC-19), transporte Streamable HTTP sem estado e com respostas JSON.
 * Rota pública por token (fora da sessão do navegador): `Authorization: Bearer ztn_…`, o token pessoal gerado em
 * Meu perfil › Acesso por agentes (MCP). Cada ferramenta age como o dono do token. Documentada na OpenAPI.
 */
export async function POST(req: NextRequest): Promise<Response> {
    try {
        return await handleMcpRequest(req)
    } catch (error) {
        logApiError({ route: "/api/mcp", method: "POST", error })
        return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "Erro interno. Tente novamente." } }, { status: 500 })
    }
}

/** GET/DELETE — sem stream nem sessão no servidor (transporte sem estado). */
export async function GET(): Promise<Response> {
    return new Response(null, { status: 405, headers: { Allow: "POST" } })
}

export async function DELETE(): Promise<Response> {
    return new Response(null, { status: 405, headers: { Allow: "POST" } })
}
