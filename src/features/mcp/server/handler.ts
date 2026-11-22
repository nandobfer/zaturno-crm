import { z } from "zod"
import type { NextRequest } from "next/server"
import type { AuthContext } from "@/lib/auth/context"
import { getAuthContext } from "@/lib/auth/server"
import { isAuthorizationError } from "@/lib/auth/errors"
import { runWithTokenPrincipal, type TokenPrincipal } from "@/lib/auth/token-principal-store"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { loggerFor } from "@/lib/logger"
import {
    handleMcpBody,
    JSON_RPC_ERRORS,
    MCP_FORBIDDEN_CODE,
    MCP_REFUSALS,
    MCP_UNAUTHORIZED_CODE,
    mcpTextResult,
    type McpToolDescriptor,
} from "../protocol"
import { authenticatePersonalToken, type AuthenticatedPersonalToken } from "../services/personal-tokens"
import type { McpToolDef } from "../tools/define"
import { MCP_TOOLS } from "../tools"
import { errorOutcome, executeTool, personCanUse, toolInputSchema, type CallOutcome } from "./tool-executor"
import { consumeRateLimit } from "./rate-limit"
import { recordMcpCall } from "./call-log"

/**
 * Servidor MCP do Zaturno (ZC-19): autentica o token pessoal, monta o contexto do DONO do token (perfil relido a
 * cada requisição, sem "visualizar como") e atende `tools/list`/`tools/call`. Cada chamada roda dentro de
 * `runWithTokenPrincipal`, então a rota espelhada aplica as regras da tela e a auditoria grava a origem `mcp`.
 */

function jsonRpcError(status: number, code: number, message: string, headers: Record<string, string> = {}): Response {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code, message } }, { status, headers })
}

export { personCanUse, toolInputSchema }

export function toolDescriptor(tool: McpToolDef): McpToolDescriptor {
    const { $schema: _ignored, ...inputSchema } = z.toJSONSchema(toolInputSchema(tool), { io: "input", unrepresentable: "any" }) as Record<string, unknown>
    void _ignored
    return {
        name: tool.name,
        title: tool.title,
        description: tool.description,
        inputSchema,
        annotations: tool.risco === "read" ? { readOnlyHint: true } : { readOnlyHint: false, destructiveHint: tool.risco === "destructive" },
    }
}

/** Escopo do token (somente leitura e domínios): `null` = liberado; senão, o motivo da recusa. */
export function tokenScopeRefusal(tool: McpToolDef, token: Pick<AuthenticatedPersonalToken, "acesso" | "dominios">): string | null {
    if (token.acesso === "leitura" && tool.risco !== "read") return MCP_REFUSALS.readOnly(tool.name)
    if (tool.dominio !== "geral" && token.dominios.length > 0 && !token.dominios.includes(tool.dominio)) return MCP_REFUSALS.domain(tool.name, tool.dominio)
    return null
}

/** Ferramentas que o token e a pessoa podem usar. */
export function visibleTools(token: Pick<AuthenticatedPersonalToken, "acesso" | "dominios">, auth: AuthContext, tools: readonly McpToolDef[] = MCP_TOOLS): McpToolDef[] {
    return tools.filter((tool) => tokenScopeRefusal(tool, token) === null && personCanUse(tool, auth))
}

async function companyIdOf(slug: string | undefined): Promise<string | null> {
    if (!slug) return null
    await dbConnect()
    const company = await Company.findOne({ slug }).select("_id").lean()
    return company ? String(company._id) : null
}

export async function handleMcpRequest(req: NextRequest): Promise<Response> {
    let body: unknown
    try {
        body = await req.json()
    } catch {
        return jsonRpcError(400, JSON_RPC_ERRORS.parse, MCP_REFUSALS.invalidJson)
    }

    const authentication = await authenticatePersonalToken(req.headers.get("authorization"))
    if (authentication.status === "invalid") return jsonRpcError(401, MCP_UNAUTHORIZED_CODE, MCP_REFUSALS.unauthorized, { "WWW-Authenticate": 'Bearer realm="zaturno-mcp"' })
    if (authentication.status === "revoked") return jsonRpcError(403, MCP_FORBIDDEN_CODE, MCP_REFUSALS.revoked)
    if (authentication.status === "expired") return jsonRpcError(403, MCP_FORBIDDEN_CODE, MCP_REFUSALS.expired)
    const token = authentication.token
    const principal: TokenPrincipal = { authId: token.authId, userId: token.userId, tokenId: token.id, prefixo: token.prefixo }

    return runWithTokenPrincipal(principal, async () => {
        let auth: AuthContext
        try {
            auth = await getAuthContext()
        } catch (error) {
            if (isAuthorizationError(error)) return jsonRpcError(401, MCP_UNAUTHORIZED_CODE, MCP_REFUSALS.unauthorized, { "WWW-Authenticate": 'Bearer realm="zaturno-mcp"' })
            throw error
        }
        if (auth.userId !== token.userId) return jsonRpcError(401, MCP_UNAUTHORIZED_CODE, MCP_REFUSALS.unauthorized)
        if (!auth.can("profile.api_token.view")) return jsonRpcError(403, MCP_FORBIDDEN_CODE, MCP_REFUSALS.noPermission)

        const forwarded: Record<string, string> = {}
        const userAgent = req.headers.get("user-agent")
        const ip = req.headers.get("x-forwarded-for") ?? req.headers.get("x-real-ip")
        forwarded["user-agent"] = `mcp ${userAgent ?? ""}`.trim()
        if (ip) forwarded["x-forwarded-for"] = ip

        const responses = await handleMcpBody(body, {
            listTools: () => visibleTools(token, auth).map(toolDescriptor),
            callTool: async (name, args) => {
                const tool = MCP_TOOLS.find((item) => item.name === name)
                if (!tool) return mcpTextResult(MCP_REFUSALS.unknownTool(name), true)
                const refusal = tokenScopeRefusal(tool, token)
                if (refusal) {
                    await recordMcpCall({ tokenId: token.id, userId: token.userId, ferramenta: name, ok: false, status: 403, codigo: "TOKEN_SCOPE", duracaoMs: 0 })
                    return mcpTextResult(refusal, true)
                }
                let rate: { allowed: boolean; retryAfterSeconds: number }
                try {
                    rate = await consumeRateLimit(token.id)
                } catch (error) {
                    // Sem conseguir contar, não executa (falha fechada) e não devolve a mensagem interna do banco.
                    loggerFor({ userId: token.userId }).error({ err: error, ferramenta: name }, "Falha no limite de uso do MCP")
                    return mcpTextResult("INTERNAL: não foi possível executar a ferramenta agora. Tente novamente.", true)
                }
                if (!rate.allowed) {
                    await recordMcpCall({ tokenId: token.id, userId: token.userId, ferramenta: name, ok: false, status: 429, codigo: "RATE_LIMITED", duracaoMs: 0 })
                    return mcpTextResult(MCP_REFUSALS.rateLimited(rate.retryAfterSeconds), true)
                }
                const startedAt = Date.now()
                const outcome = await runWithTokenPrincipal({ ...principal, ferramenta: name }, async () => {
                    try {
                        return await executeTool(tool, args, auth, { headers: forwarded })
                    } catch (error) {
                        try {
                            return errorOutcome(error)
                        } catch {
                            loggerFor({ userId: token.userId }).error({ err: error, ferramenta: name }, "Falha inesperada em ferramenta MCP")
                            return { ok: false, status: 500, code: "INTERNAL", result: mcpTextResult("INTERNAL: erro interno ao executar a ferramenta. Tente novamente.", true) } satisfies CallOutcome
                        }
                    }
                })
                await recordMcpCall({
                    tokenId: token.id,
                    userId: token.userId,
                    companyId: await companyIdOf(outcome.slug).catch(() => null),
                    ferramenta: name,
                    ok: outcome.ok,
                    status: outcome.status ?? null,
                    codigo: outcome.code ?? null,
                    duracaoMs: Date.now() - startedAt,
                })
                return outcome.result
            },
        })
        if (responses === null) return new Response(null, { status: 202 })
        return Response.json(responses)
    })
}
