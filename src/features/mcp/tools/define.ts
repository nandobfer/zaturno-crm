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
    permissoes: readonly PermissionKey[]
    input: S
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

/** Id (ObjectId) de um parâmetro do caminho. */
export const objectIdParam = (description: string) => z.string().regex(/^[a-f0-9]{24}$/i, "Id inválido").describe(description)

/**
 * Campos de um schema de objeto da feature, sem os refinamentos (que o Zod 4 não deixa estender). A rota
 * espelhada valida de novo com o schema completo, então nenhuma regra se perde.
 */
export function shapeOf<S extends z.ZodObject>(schema: S): S["shape"] {
    return schema.shape
}
