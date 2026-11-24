import { withAuthRoute } from "@/lib/auth/route"
import { fail, ok } from "@/lib/api/responses"
import { parseAdminScope } from "@/features/engramind/display/agent-memory-scope"
import { resolveAdminMemoryScope } from "@/features/engramind/server/agent-memory-scopes"
import { decodeSegments, handleScopedEngramind, readJsonBody } from "@/features/engramind/server/scoped-proxy"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * /api/ai/agent-memory/{escopo}/... — proxy dos universos de memórias da administração (ZC-36): `vendedor` (global
 * do Agente Vendedor), `assistente/global`, `assistente/empresa/{id}` e `assistente/usuario/{id}`. Ler exige
 * `integrations.ai.view`, escrever `integrations.ai.edit`, e os dois exigem acesso a todas as empresas.
 */
const handler = withAuthRoute<{ path: string[] }>(
    async ({ req, auth, params }) => {
        const parsed = parseAdminScope(decodeSegments(params.path))
        if (!parsed) return fail(404, "Operação não encontrada", "ENGRAMIND_ROUTE_NOT_FOUND")
        const scope = await resolveAdminMemoryScope(auth, parsed.scope, req.method === "GET" ? "read" : "write")
        const body = await readJsonBody(req)
        return ok(await handleScopedEngramind(scope, { method: req.method, segments: parsed.rest, query: Object.fromEntries(req.nextUrl.searchParams.entries()), body }))
    },
    { permission: "integrations.ai.view" },
)

export const GET = handler
export const POST = handler
export const PATCH = handler
export const DELETE = handler
