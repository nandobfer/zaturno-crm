import type { NextRequest } from "next/server"
import type { ZodType } from "zod"
import { fail, validationError } from "@/lib/api/responses"
import { logApiError } from "@/lib/logger"
import type { PermissionKey } from "@/lib/permissions/catalog"
import type { CompanyContext } from "./context"
import { AuthorizationError, authErrorResponse, isAuthorizationError } from "./errors"
import { requireCompany } from "./server"
import { assertTermsAccepted } from "./terms"
import { assertCompanySetupDone } from "./company-setup"
import { runWithViewAs } from "./view-as-store"

/**
 * Wrapper OBRIGATÓRIO das rotas `/api/[slug]/...`.
 *
 * Aplica, nesta ordem: autenticação (401) → empresa pelo slug + vínculo (404 genérica) → aceite dos
 * termos vigentes (403 `TERMS_ACCEPTANCE_REQUIRED`, ZC-9) → empresa própria criada (403 `COMPANY_SETUP_REQUIRED`,
 * ZC-11) → permissão (403). O `companyId` vem SEMPRE da empresa resolvida, nunca do corpo.
 * O escopo de dados é aplicado pelo serviço via `ctx.scopedFilter(...)`.
 */

export interface CompanyRouteOptions {
    permission?: PermissionKey
    anyPermission?: readonly PermissionKey[]
}

/** Parâmetros da rota; `string[]` nos segmentos catch-all (`[...path]`). */
type RouteParams = Record<string, string | string[]>

export interface CompanyRouteArgs<P extends RouteParams> {
    req: NextRequest
    ctx: CompanyContext
    params: P & { slug: string }
}

export type CompanyRouteHandler<P extends RouteParams> = (args: CompanyRouteArgs<P>) => Promise<Response>

export const COMPANY_ROUTE_MARKER = Symbol.for("crm.companyRoute")

export function withCompanyRoute<P extends RouteParams = RouteParams>(
    handler: CompanyRouteHandler<P>,
    options: CompanyRouteOptions = {},
) {
    const wrapped = async (req: NextRequest, context: { params: Promise<P & { slug: string }> }) => {
        const params = await context.params
        let ctx: CompanyContext | undefined
        try {
            ctx = await requireCompany(params.slug)
            await assertTermsAccepted(ctx.auth)
            assertCompanySetupDone(ctx.auth)
            if (options.permission && !ctx.can(options.permission)) throw new AuthorizationError(403)
            if (options.anyPermission && !options.anyPermission.some((key) => ctx!.can(key))) {
                throw new AuthorizationError(403)
            }
            const companyCtx = ctx
            // Durante "visualizar como", auditoria e logs do handler levam o marcador da simulação.
            return await runWithViewAs(companyCtx.auth.viewAs?.marker, () => handler({ req, ctx: companyCtx, params }))
        } catch (error) {
            if (isAuthorizationError(error)) return authErrorResponse(error)
            if (error instanceof DomainError) return fail(error.status, error.message, error.code, error.details)
            logApiError({
                route: req.nextUrl?.pathname ?? "",
                method: req.method,
                error,
                userId: ctx?.auth.userId,
                companyId: ctx?.companyId,
            })
            return fail(500, "Erro interno. Tente novamente.")
        }
    }
    Object.defineProperty(wrapped, COMPANY_ROUTE_MARKER, { value: true })
    return wrapped
}

/**
 * Erro de regra de negócio com status HTTP e mensagem pt-BR acionável. `instanceof` também reconhece o `DomainError`
 * dos módulos de `@nandobfer/integracoes` (mesmo nome e formato), para as rotas do CRM responderem o status certo.
 */
export class DomainError extends Error {
    static override [Symbol.hasInstance](value: unknown): boolean {
        if (Function.prototype[Symbol.hasInstance].call(this, value)) return true
        if (this !== DomainError) return false
        return value instanceof Error && value.name === "DomainError" && typeof (value as { status?: unknown }).status === "number"
    }

    constructor(
        readonly status: number,
        message: string,
        readonly code?: string,
        readonly details?: unknown,
    ) {
        super(message)
        this.name = "DomainError"
    }
}

/**
 * Erro de regra de negócio de UM campo do formulário (ex.: SKU duplicado): `details.fieldErrors`
 * leva o campo e a tela mostra a mensagem abaixo dele, com o foco nele, em vez do toast (#76).
 */
export function fieldDomainError(status: number, message: string, code: string, field: string): DomainError {
    return new DomainError(status, message, code, { fieldErrors: [{ field, reason: message }] })
}

/** Lê e valida o corpo JSON com o schema Zod; devolve a resposta 400 pronta em caso de erro. */
export async function parseBody<T>(
    req: Request,
    schema: ZodType<T>,
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
    let raw: unknown
    try {
        raw = await req.json()
    } catch {
        return { ok: false, response: fail(400, "Corpo da requisição inválido", "INVALID_JSON") }
    }
    const parsed = schema.safeParse(raw)
    if (!parsed.success) return { ok: false, response: validationError(parsed.error) }
    return { ok: true, data: parsed.data }
}
