import { withCompanyRoute, type CompanyRouteArgs } from "@/lib/auth/company-route"
import { fail, ok } from "@/lib/api/responses"
import { parseCompanyScope } from "@/features/engramind/display/agent-memory-scope"
import { resolveCompanyMemoryScope } from "@/features/engramind/server/agent-memory-scopes"
import { decodeSegments, handleScopedEngramind, readJsonBody } from "@/features/engramind/server/scoped-proxy"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * /api/{slug}/agent-memory/{escopo}/... — proxy do universo de memórias do agente na empresa (ZC-36): `empresa`,
 * `cliente/{id}` ou `conversa/{id}`, seguido da rota do Engramind (sem o `/v1`). A empresa vem do slug; os canais,
 * as permissões e o escopo de dados são resolvidos no servidor (`agent-memory-scopes.ts`).
 */
async function handle({ req, ctx, params }: CompanyRouteArgs<{ path: string[] }>): Promise<Response> {
    const parsed = parseCompanyScope(decodeSegments(params.path))
    if (!parsed) return fail(404, "Operação não encontrada", "ENGRAMIND_ROUTE_NOT_FOUND")
    const scope = await resolveCompanyMemoryScope(ctx, parsed.scope)
    const body = await readJsonBody(req)
    return ok(await handleScopedEngramind(scope, { method: req.method, segments: parsed.rest, query: Object.fromEntries(req.nextUrl.searchParams.entries()), body }))
}

export const GET = withCompanyRoute(handle)
export const POST = withCompanyRoute(handle)
export const PATCH = withCompanyRoute(handle)
export const DELETE = withCompanyRoute(handle)
