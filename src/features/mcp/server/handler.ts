import { z } from "zod"
import type { NextRequest } from "next/server"
import type { AuthContext } from "@/lib/auth/context"
import { getAuthContext } from "@/lib/auth/server"
import { assertTermsAccepted } from "@/lib/auth/terms"
import { assertCompanySetupDone } from "@/lib/auth/company-setup"
import { isAuthorizationError } from "@/lib/auth/errors"
import { DomainError } from "@/lib/auth/company-route"
import { runWithTokenPrincipal, type TokenPrincipal } from "@/lib/auth/token-principal-store"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { loggerFor } from "@/lib/logger"
import { MCP_MAX_RESULT_CHARS } from "../constants"
import {
    handleMcpBody,
    JSON_RPC_ERRORS,
    MCP_FORBIDDEN_CODE,
    MCP_REFUSALS,
    MCP_UNAUTHORIZED_CODE,
    mcpTextResult,
    type McpCallResult,
    type McpToolDescriptor,
} from "../protocol"
import { authenticatePersonalToken, type AuthenticatedPersonalToken } from "../services/personal-tokens"
import { isCompanyPath, McpToolError, type McpToolDef } from "../tools/define"
import { MCP_TOOLS } from "../tools"
import { invokeRouteTool } from "./route-invoker"
import { resolveToolCompanySlug } from "./company-resolver"
import { consumeRateLimit } from "./rate-limit"
import { recordMcpCall } from "./call-log"

/**
 * Servidor MCP do Zaturno (ZC-19): autentica o token pessoal, monta o contexto do DONO do token (perfil relido a
 * cada requisição, sem "visualizar como") e atende `tools/list`/`tools/call`. Cada chamada roda dentro de
 * `runWithTokenPrincipal`, então a rota espelhada aplica as regras da tela e a auditoria grava a origem `mcp`.
 */

const EMPRESA_DESCRIPTION = "Slug da empresa (como na URL do CRM). Omitido: a última empresa acessada, ou a única que você acessa."

function jsonRpcError(status: number, code: number, message: string, headers: Record<string, string> = {}): Response {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code, message } }, { status, headers })
}

const CONFIRMAR_DESCRIPTION =
    "Obrigatório e igual a true: esta ação é irreversível (exclui, aborta ou envia mensagem real pelo WhatsApp ao cliente ou ao público da campanha). Confirme com a pessoa antes de chamar."

/**
 * Schema de entrada completo: o da ferramenta + `empresa` nas ferramentas de empresa + `confirmar: true` nas
 * destrutivas (o mesmo papel do diálogo de confirmação da tela; o MCP não executa sem ele).
 */
export function toolInputSchema(tool: McpToolDef): z.ZodObject {
    const company = tool.kind === "route" && isCompanyPath(tool.path) ? { empresa: z.string().trim().min(1).max(80).optional().describe(EMPRESA_DESCRIPTION) } : {}
    const confirm = tool.risco === "destructive" ? { confirmar: z.literal(true, { message: "Confirme a ação com confirmar: true (irreversível)" }).describe(CONFIRMAR_DESCRIPTION) } : {}
    return Object.keys(company).length || Object.keys(confirm).length ? z.object({ ...tool.input.shape, ...company, ...confirm }) : tool.input
}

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

/** A pessoa tem ao menos uma das permissões da ferramenta (vazio = só o token). */
export const personCanUse = (tool: McpToolDef, auth: AuthContext) => tool.permissoes.length === 0 || auth.canAny(tool.permissoes)

/** Ferramentas que o token e a pessoa podem usar. */
export function visibleTools(token: Pick<AuthenticatedPersonalToken, "acesso" | "dominios">, auth: AuthContext, tools: readonly McpToolDef[] = MCP_TOOLS): McpToolDef[] {
    return tools.filter((tool) => tokenScopeRefusal(tool, token) === null && personCanUse(tool, auth))
}

function truncate(text: string): string {
    if (text.length <= MCP_MAX_RESULT_CHARS) return text
    return `${text.slice(0, MCP_MAX_RESULT_CHARS)}\n\n[Resultado cortado em ${MCP_MAX_RESULT_CHARS} caracteres. Use filtros, paginação (page/limit/cursor) ou peça um item por id.]`
}

const errorText = (code: string | undefined, status: number | undefined, message: string, details?: unknown) =>
    `${code ?? (status ? `HTTP_${status}` : "ERRO")}: ${message}${details !== undefined ? `\n${JSON.stringify(details, null, 2)}` : ""}`

interface CallOutcome {
    result: McpCallResult
    ok: boolean
    status?: number
    code?: string
    slug?: string
}

async function executeTool(tool: McpToolDef, args: Record<string, unknown>, auth: AuthContext, headers: Record<string, string>): Promise<CallOutcome> {
    const parsed = toolInputSchema(tool).safeParse(args)
    if (!parsed.success) {
        const issues = parsed.error.issues.map((issue) => ({ campo: issue.path.join("."), motivo: issue.message }))
        return { ok: false, status: 400, code: "INVALID_INPUT", result: mcpTextResult(errorText("INVALID_INPUT", 400, "Parâmetros inválidos", issues), true) }
    }
    // `confirmar` só autoriza a chamada no MCP: não vai para a rota espelhada.
    const { confirmar: _confirmar, ...input } = parsed.data as Record<string, unknown>
    void _confirmar
    await assertTermsAccepted(auth)
    assertCompanySetupDone(auth)
    if (tool.kind === "custom") {
        const value = await tool.execute(input, { auth })
        return { ok: true, status: 200, result: mcpTextResult(truncate(JSON.stringify(value ?? null, null, 2))) }
    }
    const slug = isCompanyPath(tool.path) ? await resolveToolCompanySlug(auth, input.empresa as string | undefined) : undefined
    const invocation = await invokeRouteTool(tool, input, { slug, headers })
    if (!invocation.ok) {
        return { ok: false, status: invocation.status, code: invocation.code, slug, result: mcpTextResult(errorText(invocation.code, invocation.status, invocation.error ?? "Falha", invocation.details), true) }
    }
    const payload = invocation.pagination !== undefined || invocation.meta !== undefined ? { data: invocation.data, pagination: invocation.pagination, meta: invocation.meta } : invocation.data
    return { ok: true, status: invocation.status, slug, result: mcpTextResult(truncate(JSON.stringify(payload ?? null, null, 2))) }
}

function errorOutcome(error: unknown): CallOutcome {
    if (error instanceof McpToolError) return { ok: false, status: error.status, code: error.code, result: mcpTextResult(errorText(error.code, error.status, error.message), true) }
    if (isAuthorizationError(error)) return { ok: false, status: error.status, code: error.code, result: mcpTextResult(errorText(error.code, error.status, error.message), true) }
    if (error instanceof DomainError) return { ok: false, status: error.status, code: error.code, result: mcpTextResult(errorText(error.code, error.status, error.message, error.details), true) }
    throw error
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
                        return await executeTool(tool, args, auth, forwarded)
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
