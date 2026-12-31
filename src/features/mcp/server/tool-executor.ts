import { z } from "zod"
import type { AuthContext } from "@/lib/auth/context"
import { assertTermsAccepted } from "@/lib/auth/terms"
import { assertCompanySetupDone } from "@/lib/auth/company-setup"
import { isAuthorizationError } from "@/lib/auth/errors"
import { DomainError } from "@/lib/auth/company-route"
import { MCP_MAX_RESULT_CHARS } from "../constants"
import { mcpTextResult, type McpCallResult } from "../protocol"
import { isCompanyPath, McpToolError, type McpToolDef } from "../tools/define"
import { invokeRouteTool } from "./route-invoker"
import { resolveToolCompanySlug } from "./company-resolver"
import { toolJsonSchema } from "../tool-json-schema"

/**
 * Executor único das ferramentas do Zaturno (ZC-19/ZC-20): o servidor MCP (`/api/mcp`) e o Agente Assistente
 * chamam a MESMA função. Valida a entrada, confere termos e empresa pendente, resolve a empresa e executa a
 * rota espelhada dentro do contexto de quem chama (o principal do `token-principal-store`).
 */

const EMPRESA_DESCRIPTION = "Slug da empresa (como na URL do CRM). Omitido: a última empresa acessada, ou a única que você acessa."

const CONFIRMAR_DESCRIPTION =
    "Obrigatório e igual a true: esta ação é irreversível (exclui, aborta ou envia mensagem real pelo WhatsApp ao cliente ou ao público da campanha). Confirme com a pessoa antes de chamar."

/** Campo `empresa` das ferramentas de empresa. */
export function companyInputShape(tool: McpToolDef): Record<string, z.ZodType> {
    return tool.kind === "route" && isCompanyPath(tool.path) ? { empresa: z.string().trim().min(1).max(80).optional().describe(EMPRESA_DESCRIPTION) } : {}
}

/**
 * Schema de entrada completo: o da ferramenta + `empresa` nas ferramentas de empresa + `confirmar: true` nas
 * destrutivas (o mesmo papel do diálogo de confirmação da tela; o MCP não executa sem ele).
 */
export function toolInputSchema(tool: McpToolDef): z.ZodObject {
    const company = companyInputShape(tool)
    const confirm = tool.risco === "destructive" ? { confirmar: z.literal(true, { message: "Confirme a ação com confirmar: true (irreversível)" }).describe(CONFIRMAR_DESCRIPTION) } : {}
    return Object.keys(company).length || Object.keys(confirm).length ? z.object({ ...tool.input.shape, ...company, ...confirm }) : tool.input
}

export { toolJsonSchema }
/** A pessoa tem ao menos uma das permissões da ferramenta (vazio = só a identificação). */
export const personCanUse = (tool: McpToolDef, auth: AuthContext) => tool.todasPermissoes?tool.permissoes.every(key=>auth.canAny([key])):tool.permissoes.length === 0 || auth.canAny(tool.permissoes)

function truncate(text: string): string {
    if (text.length <= MCP_MAX_RESULT_CHARS) return text
    return `${text.slice(0, MCP_MAX_RESULT_CHARS)}\n\n[Resultado cortado em ${MCP_MAX_RESULT_CHARS} caracteres. Use filtros, paginação (page/limit/cursor) ou peça um item por id.]`
}

const errorText = (code: string | undefined, status: number | undefined, message: string, details?: unknown) =>
    `${code ?? (status ? `HTTP_${status}` : "ERRO")}: ${message}${details !== undefined ? `\n${JSON.stringify(details, null, 2)}` : ""}`

export interface CallOutcome {
    result: McpCallResult
    ok: boolean
    status?: number
    code?: string
    slug?: string
    /** Payload cru da rota (sem o texto para o modelo), quando é um objeto JSON. */
    data?: unknown
}

export interface ExecuteToolOptions {
    headers?: Record<string, string>
    /** Empresa padrão quando a ferramenta não recebe `empresa` (ex.: o CRM aberto no navegador, já resolvido). */
    defaultCompanySlug?: string | null
}

export async function executeTool(tool: McpToolDef, args: Record<string, unknown>, auth: AuthContext, options: ExecuteToolOptions = {}): Promise<CallOutcome> {
    const parsed = toolInputSchema(tool).safeParse(args)
    if (!parsed.success) {
        const issues = parsed.error.issues.map((issue) => ({ campo: issue.path.join("."), motivo: issue.message }))
        return { ok: false, status: 400, code: "INVALID_INPUT", result: mcpTextResult(errorText("INVALID_INPUT", 400, "Parâmetros inválidos", issues), true) }
    }
    // `confirmar` só autoriza a chamada: não vai para a rota espelhada.
    const { confirmar: _confirmar, ...input } = parsed.data as Record<string, unknown>
    void _confirmar
    await assertTermsAccepted(auth)
    assertCompanySetupDone(auth)
    if (tool.kind === "custom") {
        const value = await tool.execute(input, { auth })
        return { ok: true, status: 200, result: mcpTextResult(truncate(JSON.stringify(value ?? null, null, 2))) }
    }
    const informed = (input.empresa as string | undefined) ?? options.defaultCompanySlug ?? undefined
    const slug = isCompanyPath(tool.path) ? await resolveToolCompanySlug(auth, informed) : undefined
    const invocation = await invokeRouteTool(tool, input, { slug, headers: options.headers })
    if (!invocation.ok) {
        return { ok: false, status: invocation.status, code: invocation.code, slug, result: mcpTextResult(errorText(invocation.code, invocation.status, invocation.error ?? "Falha", invocation.details), true) }
    }
    const payload = invocation.pagination !== undefined || invocation.meta !== undefined ? { data: invocation.data, pagination: invocation.pagination, meta: invocation.meta } : invocation.data
    return { ok: true, status: invocation.status, slug, data: payload, result: mcpTextResult(truncate(JSON.stringify(payload ?? null, null, 2))) }
}

/** Erro conhecido (ferramenta, autorização, domínio) → resultado com `isError`; o resto sobe. */
export function errorOutcome(error: unknown): CallOutcome {
    if (error instanceof McpToolError) return { ok: false, status: error.status, code: error.code, result: mcpTextResult(errorText(error.code, error.status, error.message), true) }
    if (isAuthorizationError(error)) return { ok: false, status: error.status, code: error.code, result: mcpTextResult(errorText(error.code, error.status, error.message), true) }
    if (error instanceof DomainError) return { ok: false, status: error.status, code: error.code, result: mcpTextResult(errorText(error.code, error.status, error.message, error.details), true) }
    throw error
}
