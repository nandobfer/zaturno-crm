import { z } from "zod"
import type { NextRequest } from "next/server"
import type { AuthContext } from "@/lib/auth/context"
import type { PermissionKey } from "@/lib/permissions/catalog"
import type { McpToolDomain } from "../constants"

/**
 * Contrato das ferramentas do MCP do Zaturno (ZC-19).
 *
 * - `route`: adaptador declarativo sobre um handler de `src/app/api/**` — a rota aplica autenticação, empresa
 *   (404 genérica), termos, empresa pendente, permissão (403), escopo, validação Zod, auditoria e tempo real.
 *   O `input` é achatado: os parâmetros do caminho (`[id]`) saem pelo nome; `empresa` vira o `[slug]`; o resto
 *   vai para a query (GET/DELETE) ou para o corpo (POST/PUT/PATCH). `request` sobrescreve essa divisão.
 * - `custom`: ferramenta sem rota (contexto da conta e documentação do app).
 *
 * `permissoes` serve para listar só o que a pessoa pode chamar (qualquer uma basta) e para a documentação; a
 * decisão continua na rota. Vazio = só exige o token.
 */

export type McpRisk = "read" | "write" | "destructive"
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE"

export class McpToolError extends Error {
    constructor(
        message: string,
        readonly code?: string,
        readonly status?: number,
    ) {
        super(message)
        this.name = "McpToolError"
    }
}

/** Handler de rota do Next; `params` como `Promise<never>` para aceitar qualquer formato de parâmetros (cada rota tipa os seus). */
type RouteHandler = (req: NextRequest, context: { params: Promise<never> }) => Promise<Response>
export type RouteModule = Partial<Record<HttpMethod, RouteHandler>>

export interface RouteRequestParts {
    params?: Record<string, string>
    query?: Record<string, unknown>
    body?: unknown
}

interface ToolBase<S extends z.ZodObject> {
    name: string
    title: string
    description: string
    dominio: McpToolDomain
    risco: McpRisk
    todasPermissoes?:boolean
    permissoes: readonly PermissionKey[]
    input: S
    /**
     * Campos da entrada que são segredo (ZC-28: token e App Secret do WhatsApp): a ferramenta grava, mas o valor
     * nunca é guardado no passo do chat nem mostrado no resumo da confirmação (`maskSecrets`).
     */
    segredos?: readonly string[]
}

export interface RouteToolDef<S extends z.ZodObject = z.ZodObject> extends ToolBase<S> {
    kind: "route"
    method: HttpMethod
    /** Caminho sob `/api`, com os segmentos dinâmicos do Next: `/[slug]/clients/[id]`. */
    path: string
    load: () => Promise<RouteModule>
    request?: (input: z.output<S>) => RouteRequestParts
}

export interface ToolExecContext {
    auth: AuthContext
}

export interface CustomToolDef<S extends z.ZodObject = z.ZodObject> extends ToolBase<S> {
    kind: "custom"
    execute: (input: z.output<S>, ctx: ToolExecContext) => Promise<unknown>
}

export type McpToolDef = RouteToolDef<z.ZodObject> | CustomToolDef<z.ZodObject>

/** O caminho atende uma empresa (`/[slug]/…`): a ferramenta aceita `empresa` (slug). */
export const isCompanyPath = (path: string) => path.startsWith("/[slug]")

export function routeTool<S extends z.ZodObject>(def: Omit<RouteToolDef<S>, "kind">): McpToolDef {
    return { ...def, kind: "route" } as unknown as McpToolDef
}

export function customTool<S extends z.ZodObject>(def: Omit<CustomToolDef<S>, "kind">): McpToolDef {
    return { ...def, kind: "custom" } as unknown as McpToolDef
}

export const SECRET_PLACEHOLDER = "definido"

/** Entrada sem os valores dos segredos da ferramenta (preenchido vira "definido"; vazio continua vazio). */
export function maskSecrets<T>(tool: { segredos?: readonly string[] } | null | undefined, input: T): T {
    if (!tool?.segredos?.length || !input || typeof input !== "object" || Array.isArray(input)) return input
    const masked = { ...(input as Record<string, unknown>) }
    for (const key of tool.segredos) {
        if (!(key in masked)) continue
        const value = masked[key]
        masked[key] = value === undefined || value === null || value === "" ? value : SECRET_PLACEHOLDER
    }
    return masked as T
}

/** Id (ObjectId) de um parâmetro do caminho. */
export const objectIdParam = (description: string) => z.string().regex(/^[a-f0-9]{24}$/i, "Id inválido").describe(description)

/**
 * Campos de um schema de objeto da feature, sem os refinamentos (que o Zod 4 não deixa estender). A rota
 * espelhada valida de novo com o schema completo, então nenhuma regra se perde. Aceita o objeto direto e o
 * `ZodPipe` de transformação (`z.object(...).transform(...)`), cujo objeto de entrada fica em `.def.in`.
 */
export function shapeOf(schema: z.ZodType): Record<string, z.ZodType> {
    if (schema instanceof z.ZodObject) return schema.shape
    const inner = (schema as unknown as { def?: { in?: z.ZodType; innerType?: z.ZodType } }).def
    if (inner?.in) return shapeOf(inner.in)
    if (inner?.innerType) return shapeOf(inner.innerType)
    throw new Error("shapeOf: o schema precisa ser um objeto ou um pipe de objeto")
}
