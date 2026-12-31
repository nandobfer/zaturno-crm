import type { NextRequest } from "next/server"
import type { ZodType } from "zod"
import { fail, notFoundResponse, ok } from "@/lib/api/responses"
import { observeFormInstallation, observeFormRejection, observeReferenceRejection, type FormRejection } from "@/lib/analytics/metrics"
import { DomainError } from "@/lib/auth/company-route"
import { findActiveCompanyBySlug } from "@/lib/auth/server"
import { MarketingForm, type IMarketingForm } from "@/lib/db/models/MarketingForm"
import { MarketingSite, type IMarketingSite } from "@/lib/db/models/MarketingSite"
import { logApiError, loggerFor } from "@/lib/logger"
import { publishMarketingUpdated } from "../../services/events"
import { BROWSER_SESSION_MS, CREDENTIAL_PREFIX, RATE_LIMITS, SITE_LIMITS, type SiteProblem } from "../constants"
import { consumeSiteRate, trafficKey } from "../services/rate-limit"
import { hashCredential, readSigned, safeEqual, signPayload } from "../services/signing"

/**
 * Guardas das rotas públicas dos sites (ZC-94). Ordem: empresa e site (a mesma 404) → frequência → origem exata ou
 * credencial → corpo limitado → contrato. `Origin` sozinho não prova nada: o canal do navegador é complementado por
 * comprovante temporário, limites, deduplicação e pela resposta neutra.
 */
export class PublicError extends Error {
    constructor(
        readonly status: number,
        message: string,
        readonly code: string,
        readonly reason: FormRejection,
        readonly details?: unknown,
    ) {
        super(message)
        this.name = "PublicError"
    }
}
class NotFound extends Error {}

type Params = { slug: string; siteId: string; formId?: string }
export type Caller = { tipo: "navegador"; origem: string } | { tipo: "servidor" }
export interface PublicArgs {
    req: NextRequest
    site: IMarketingSite
    params: Params
    caller: Caller
}
interface PublicOptions {
    /** `ambos`: com `Authorization`, vale a credencial; sem ele, o navegador. */
    canal: "navegador" | "servidor" | "ambos"
    /** Rota que grava envio: limite próprio, menor. */
    captura?: boolean
    /** Onde as recusas são contadas; ausente = formulários. */
    metrica?: "referencia"
    handler: (args: PublicArgs) => Promise<Response>
}

const COMMUNICATION_THROTTLE_MS = 5 * 60_000

async function findSite({ slug, siteId }: Params): Promise<IMarketingSite> {
    const company = await findActiveCompanyBySlug(slug)
    const site = company ? ((await MarketingSite.findOne({ publicId: siteId, companyId: company.id }).lean()) as IMarketingSite | null) : null
    if (!site) throw new NotFound()
    return site
}

/** Relata o problema no máximo uma vez a cada cinco minutos por categoria. O que é de um formulário fica nele, sob a filial dele. */
export async function reportProblem(site: IMarketingSite, categoria: SiteProblem, form: IMarketingForm | null = null, now = new Date()): Promise<void> {
    const previous = form ? form.diagnostico : site.problema
    if (previous?.categoria === categoria && now.getTime() - previous.em.getTime() < COMMUNICATION_THROTTLE_MS) return
    try {
        if (form) await MarketingForm.updateOne({ _id: form._id, companyId: site.companyId }, { $set: { diagnostico: { categoria, em: now } } })
        else await MarketingSite.updateOne({ _id: site._id, companyId: site.companyId }, { $set: { problema: { categoria, em: now } } })
        await publishMarketingUpdated(String(site.companyId))
    } catch (error) {
        loggerFor({ companyId: String(site.companyId), module: "marketing" }).warn({ err: error }, "[marketing] Diagnóstico do site não gravado")
    }
}

/** Última comunicação do script; a primeira é a detecção da instalação. */
export async function markCommunication(site: IMarketingSite, now = new Date()): Promise<void> {
    if (site.ultimaComunicacaoEm && now.getTime() - site.ultimaComunicacaoEm.getTime() < COMMUNICATION_THROTTLE_MS && site.detectadoEm) return
    const where = { _id: site._id, companyId: site.companyId }
    const first = await MarketingSite.updateOne({ ...where, detectadoEm: null }, { $set: { detectadoEm: now, ultimaComunicacaoEm: now } })
    if (first.modifiedCount === 0) {
        await MarketingSite.updateOne(where, { $set: { ultimaComunicacaoEm: now } })
        return
    }
    observeFormInstallation()
    await publishMarketingUpdated(String(site.companyId))
}

async function limitRate(req: NextRequest, site: IMarketingSite, captura: boolean): Promise<void> {
    const companyId = String(site.companyId)
    const scope = `${captura ? "captura" : "geral"}:${site.publicId}`
    const traffic = await consumeSiteRate(companyId, `${scope}:${trafficKey(req.headers, companyId)}`, captura ? RATE_LIMITS.capturaTrafegoPorMinuto : RATE_LIMITS.trafegoPorMinuto)
    // Quem já excedeu o próprio limite não conta no do site: uma origem sozinha não esgota a cota de todos.
    if (traffic && (await consumeSiteRate(companyId, scope, captura ? RATE_LIMITS.capturaSitePorMinuto : RATE_LIMITS.sitePorMinuto))) return
    throw new PublicError(429, "Muitas chamadas. Aguarde um minuto e tente de novo.", "RATE_LIMITED", "abuso")
}

async function authenticate(req: NextRequest, site: IMarketingSite, options: PublicOptions): Promise<Caller> {
    const authorization = req.headers.get("authorization")
    if (options.canal === "servidor" || (options.canal === "ambos" && authorization)) {
        const value = authorization?.startsWith("Bearer ") ? authorization.slice(7).trim() : ""
        const valid = value.startsWith(CREDENTIAL_PREFIX) && Boolean(site.credencial) && safeEqual(hashCredential(value), site.credencial!.hash)
        if (!valid) {
            // As chamadas válidas têm o limite da credencial; as recusadas, o do tráfego.
            await limitRate(req, site, true)
            if (value) await reportProblem(site, "credencial_invalida")
            throw new PublicError(401, "Credencial ausente, inválida ou revogada", "INVALID_CREDENTIAL", "credencial")
        }
        if (await consumeSiteRate(String(site.companyId), `credencial:${site.publicId}`, RATE_LIMITS.credencialPorMinuto)) return { tipo: "servidor" }
        throw new PublicError(429, "Muitas chamadas. Aguarde um minuto e tente de novo.", "RATE_LIMITED", "abuso")
    }
    await limitRate(req, site, Boolean(options.captura))
    const origem = req.headers.get("origin")
    if (origem && site.origens.includes(origem)) return { tipo: "navegador", origem }
    await reportProblem(site, "origem_nao_autorizada")
    throw new PublicError(403, "Origem não autorizada", "ORIGIN_NOT_ALLOWED", "configuracao")
}

/** Só a origem autorizada, sem credenciais de sessão. */
function withCors(response: Response, origem: string | null): Response {
    response.headers.set("Cache-Control", "no-store")
    response.headers.append("Vary", "Origin")
    if (origem) {
        response.headers.set("Access-Control-Allow-Origin", origem)
        response.headers.set("Access-Control-Expose-Headers", "Retry-After")
    }
    return response
}

function errorResponse(error: unknown, req: NextRequest, companyId?: string, observeRejection: (reason: FormRejection) => void = observeFormRejection): Response {
    if (error instanceof NotFound) return notFoundResponse()
    if (error instanceof PublicError) {
        observeRejection(error.reason)
        const response = fail(error.status, error.message, error.code, error.details)
        if (error.status === 429) response.headers.set("Retry-After", "60")
        return response
    }
    if (error instanceof DomainError) {
        if (error.status < 500) observeRejection(error.status === 429 ? "abuso" : "validacao")
        const response = fail(error.status, error.message, error.code)
        if (error.status === 429) response.headers.set("Retry-After", "60")
        return response
    }
    logApiError({ route: req.nextUrl?.pathname ?? "", method: req.method, error, companyId })
    return fail(500, "Erro interno. Tente novamente.")
}

export function publicSiteRoute(options: PublicOptions) {
    return async (req: NextRequest, context: { params: Promise<Params> }): Promise<Response> => {
        let site: IMarketingSite | null = null
        try {
            const params = await context.params
            site = await findSite(params)
            const caller = await authenticate(req, site, options)
            return withCors(await options.handler({ req, site, params, caller }), caller.tipo === "navegador" ? caller.origem : null)
        } catch (error) {
            const origem = req.headers.get("origin")
            return withCors(errorResponse(error, req, site ? String(site.companyId) : undefined, options.metrica === "referencia" ? observeReferenceRejection : observeFormRejection), origem && site?.origens.includes(origem) ? origem : null)
        }
    }
}

/** Preflight: só confirma a origem autorizada. */
export function publicPreflight(method: "GET" | "POST") {
    return async (req: NextRequest, context: { params: Promise<Params> }): Promise<Response> => {
        try {
            const site = await findSite(await context.params)
            const origem = req.headers.get("origin")
            if (!origem || !site.origens.includes(origem)) return withCors(new Response(null, { status: 403 }), null)
            const response = new Response(null, { status: 204, headers: { "Access-Control-Allow-Methods": `${method}, OPTIONS`, "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "600" } })
            return withCors(response, origem)
        } catch (error) {
            return withCors(errorResponse(error, req), null)
        }
    }
}

const tooLarge = () => new PublicError(413, "Corpo acima do limite de 64 KB", "BODY_TOO_LARGE", "validacao")

/** Lê o corpo contando os bytes: para no limite, sem confiar no `Content-Length`. */
async function readLimited(req: Request): Promise<string> {
    if (Number(req.headers.get("content-length") ?? 0) > SITE_LIMITS.corpoBytes) throw tooLarge()
    const reader = req.body?.getReader()
    if (!reader) return ""
    const chunks: Uint8Array[] = []
    let total = 0
    for (;;) {
        const { done, value } = await reader.read()
        if (done) return Buffer.concat(chunks).toString("utf8")
        total += value.byteLength
        if (total > SITE_LIMITS.corpoBytes) {
            await reader.cancel()
            throw tooLarge()
        }
        chunks.push(value)
    }
}

/** O script envia como texto simples (sem preflight, para sobreviver à troca de página); o conteúdo é sempre JSON. */
export async function parsePublicBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
    let json: unknown = null
    try {
        json = JSON.parse(await readLimited(req))
    } catch (error) {
        if (error instanceof PublicError) throw error
    }
    const parsed = schema.safeParse(json)
    if (parsed.success) return parsed.data
    // Só caminho e mensagem: o valor recebido nunca volta na resposta.
    throw new PublicError(400, "Dados inválidos", "VALIDATION_ERROR", "validacao", parsed.error.issues.map(({ path, message }) => ({ path, message })))
}

interface SessionPayload {
    s: string
    o: string
    e: number
}
export const issueSession = (site: Pick<IMarketingSite, "publicId">, origem: string, now = Date.now()) => signPayload("sessao", { s: site.publicId, o: origem, e: now + BROWSER_SESSION_MS })

/** Comprovante temporário do navegador, preso ao site e à origem. */
export function assertSession(site: Pick<IMarketingSite, "publicId">, caller: Caller, token: string, now = Date.now()): void {
    const session = readSigned<SessionPayload>("sessao", token)
    if (caller.tipo === "navegador" && session?.s === site.publicId && session.o === caller.origem && session.e > now) return
    throw new PublicError(401, "Sessão do script inválida ou vencida", "SESSION_EXPIRED", "abuso")
}

/** Formulário do site pronto para receber. */
export async function receivingForm(site: IMarketingSite, identificador: string | undefined): Promise<IMarketingForm> {
    if (!site.ativo) throw new PublicError(409, "Recebimento pausado neste site", "SITE_PAUSED", "configuracao")
    const form = (await MarketingForm.findOne({ companyId: site.companyId, siteId: site._id, identificador }).lean()) as IMarketingForm | null
    if (form?.ativo) return form
    await reportProblem(site, "formulario_desconhecido", form)
    throw form ? new PublicError(409, "Recebimento pausado neste formulário", "FORM_PAUSED", "configuracao") : new PublicError(404, "Formulário não encontrado neste site", "FORM_NOT_FOUND", "configuracao")
}

/** Sempre a mesma resposta: nada diz se já havia contato, cliente, lead ou descadastro. */
export const neutralReceipt = () => ok({ recebido: true }, { status: 202 })
export const submissionConflict = () => new PublicError(409, "Este identificador já foi usado em outro envio", "SUBMISSION_CONFLICT", "validacao")
