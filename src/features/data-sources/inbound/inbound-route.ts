import { PlanLimitError } from "@/features/company-plan/services/plan-limits"
import type { NextRequest } from "next/server"
import { fail, notFoundResponse, ok } from "@/lib/api/responses"
import { findActiveCompanyBySlug } from "@/lib/auth/server"
import { logApiError, loggerFor } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { DATA_SOURCES_EVENT } from "../constants"
import { applyExternalClients } from "../engine/clients"
import { applyExternalOffers } from "../engine/offers"
import { applyExternalProducts } from "../engine/products"
import { applyExternalStock } from "@/features/stock/engine/stock"
import { applyExternalPurchases } from "@/features/purchase-history/engine/purchase-history"
import type { IgnoredItem } from "../engine/result"
import { inboundBatchSchema, type InboundEntity } from "../schemas"
import { authenticateApiToken, type InboundToken } from "../services/api-tokens"
import { getEntitySource } from "../services/data-source-service"

/**
 * API de entrada: `POST /api/entrada/v1/{slug}/{entidade}` com `Authorization: Bearer
 * crm_…`. Ordem: token (401) → empresa do slug entre as do token (a dele, ou as escolhidas no token
 * do sistema; senão a 404 genérica, nunca revela se a empresa existe) → o token pode enviar a entidade (403) → a fonte dona da entidade é a API de
 * entrada (409) → lote válido (400) → motor. Resposta: contagens e os itens ignorados com o motivo.
 */

export interface InboundResultDto {
    recebidos: number
    criados: number
    atualizados: number
    ignorados: number
    detalhes: IgnoredItem[]
}

const ENTITY_LABELS: Record<InboundEntity, string> = { clientes: "Clientes", produtos: "Produtos", ofertas: "Ofertas", estoque: "Estoque", historicoCompras: "Histórico de compras" }

/** 409 quando a fonte da entidade não é a API de entrada. */
export function sourceNotApiMessage(entidade: InboundEntity, source: { nome: string } | null): string {
    const action = "Para receber pela API, troque a fonte em Configurações › Fontes de dados."
    if (entidade === "estoque") return `${source ? `O estoque desta empresa vem ${source.nome === "Planilha" ? "da" : "do"} ${source.nome}` : "Esta empresa não usa estoque"}. ${action}`
    if (entidade === "historicoCompras") return `${source ? `O histórico de compras desta empresa vem ${source.nome === "Planilha" ? "da" : "do"} ${source.nome}` : "Esta empresa não usa histórico de compras"}. ${action}`
    return `${ENTITY_LABELS[entidade]} desta empresa ${source ? `vêm do ${source.nome}` : "são do cadastro do CRM"}. ${action}`
}

type Guarded = { ok: true; token: InboundToken; companyId: string } | { ok: false; response: Response }

/** Token + empresa do slug (o que toda rota da API de entrada repete). */
export async function guardInbound(req: NextRequest, slug: string): Promise<Guarded> {
    const token = await authenticateApiToken(req.headers.get("authorization"))
    if (!token) return { ok: false, response: fail(401, "Token ausente, inválido ou revogado", "INVALID_TOKEN") }
    // Tolera a barra que se cola junto (`/acme` no Swagger vira `%2Facme` na URL).
    const company = await findActiveCompanyBySlug(slug.replace(/^\/+|\/+$/g, "").trim())
    if (!company || !token.companyIds.includes(company.id)) return { ok: false, response: notFoundResponse() }
    return { ok: true, token, companyId: company.id }
}

export function inboundRoute(entidade: InboundEntity) {
    return async (req: NextRequest, context: { params: Promise<{ slug: string }> }): Promise<Response> => {
        const { slug } = await context.params
        let companyId: string | undefined
        try {
            const guard = await guardInbound(req, slug)
            if (!guard.ok) return guard.response
            companyId = guard.companyId
            if (!guard.token.entidades.includes(entidade)) return fail(403, `Este token não pode enviar ${ENTITY_LABELS[entidade].toLowerCase()}`, "TOKEN_SCOPE")
            const source = await getEntitySource(companyId, entidade)
            if (source?.conector !== "api") return fail(409, sourceNotApiMessage(entidade, source), "SOURCE_NOT_API")
            const body = inboundBatchSchema.safeParse(await req.json().catch(() => null))
            if (!body.success) return fail(400, body.error.issues[0]?.message ?? "Envie `{ \"itens\": [...] }`", "INVALID_BATCH", body.error.issues)

            const now = new Date()
            const input = { companyId, source, items: body.data.itens, now, token: guard.token.prefixo }
            const result =
                entidade === "estoque"
                    ? await applyExternalStock(input)
                    : entidade === "historicoCompras"
                      ? await applyExternalPurchases(input)
                      : entidade === "ofertas"
                        ? await applyExternalOffers(input)
                        : entidade === "produtos"
                          ? await applyExternalProducts(input)
                          : await applyExternalClients({ ...input, desde: null })
            const ignorados = Object.values(result.ignorados).reduce((sum, n) => sum + n, 0)
            await publishCompanyEvent({ companyId, filialId: null, event: DATA_SOURCES_EVENT, payload: { entidade } })
            loggerFor({ companyId }).info({ entidade, token: guard.token.prefixo, tokenId: guard.token.id, tokenSistema: guard.token.sistema, recebidos: result.recebidos, criados: result.criados, atualizados: result.atualizados, ignorados }, "[entrada] Lote recebido")
            return ok<InboundResultDto>({ recebidos: result.recebidos, criados: result.criados, atualizados: result.atualizados, ignorados, detalhes: result.detalhes })
        } catch (error) {
            // Limite do plano (ZC-12): o lote inteiro foi recusado sem gravar nada.
            if (error instanceof PlanLimitError) return fail(error.status, error.message, error.code, error.details)
            logApiError({ route: req.nextUrl?.pathname ?? "", method: req.method, error, companyId })
            return fail(500, "Erro interno. Tente novamente.")
        }
    }
}
