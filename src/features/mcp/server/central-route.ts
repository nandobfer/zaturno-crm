import type { NextRequest } from "next/server"
import type { HttpMethod, RouteModule } from "../tools/define"

/**
 * Rotas da central de integrações para as ferramentas espelhadas (ZC-76): as rotas de Landing Page e Guias são do módulo
 * da biblioteca, servidas pelo catch-all `/api/integrations/[[...path]]`. O handler recebe o caminho já montado pelo
 * `route-invoker` e despacha pela central — a mesma autorização (Perfix), validação, auditoria e evento da tela.
 */

const PREFIX = "/api/integrations/"
const METHODS: readonly HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"]

function segmentsOf(req: NextRequest): string[] {
    const pathname = new URL(req.url).pathname
    return pathname.startsWith(PREFIX) ? pathname.slice(PREFIX.length).split("/").filter(Boolean).map(decodeURIComponent) : []
}

export async function centralRouteModule(): Promise<RouteModule> {
    const { integrations } = await import("@/lib/integrations/runtime")
    const handlers = integrations.nextHandlers("integrations") as Record<HttpMethod, (req: Request, context: { params: Promise<{ path?: string[] }> }) => Promise<Response>>
    return Object.fromEntries(METHODS.map((method) => [method, (req: NextRequest) => handlers[method](req, { params: Promise.resolve({ path: segmentsOf(req) }) })])) as RouteModule
}
