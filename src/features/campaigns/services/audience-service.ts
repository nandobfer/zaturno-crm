import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { Client } from "@/lib/db/models/Client"
import { Contact } from "@/lib/db/models/Contact"
import { Lead } from "@/lib/db/models/Lead"
import { Branch } from "@/lib/db/models/Branch"
import { Offer } from "@/lib/db/models/Offer"
import { Product } from "@/lib/db/models/Product"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { clientPurchaseStatus, getPurchaseRules } from "@/features/clients/services/purchase-status-service"
import { clientsWhoPurchasedBetween, purchaseHistoryAvailability, purchaseTotals, type PurchaseHistoryAvailability } from "@/features/purchase-history/services/purchase-history-service"
import { resolvePurchaseRules, ruleCategories, rulePeriods, type ClientPurchases, type PurchaseRule, type ResolvedPurchaseRule } from "@/features/purchase-history/utils/purchase-rules"
import { clientScopeFilter } from "@/features/clients/services/client-access"
import { IMPOSSIBLE_FILTER } from "@/lib/permissions/scope-query"
import type { AudienceClientRowDto, AudienceClientsDto, AudienceSampleDto, RevenueStatusDto } from "../types"
import type { CompanyContext } from "@/lib/auth/context"
import type { CampaignProductsInput, SegmentInput } from "../schemas"
import { evaluateAudience, type AudienceClient, type AudienceResult } from "../utils/audience"
import { clientFieldMatches, precomputeClientFieldMatches } from "./segment-client-fields"
import { purchaseDay, purchaseMonths, todayBrasilia } from "../utils/purchase-period"
import { loadUnclosedQuotes, type UnclosedQuotesData } from "@/features/unclosed-quotes/services/unclosed-quotes-service"
import { clientsMatching, resolveUnclosedFilter } from "@/features/unclosed-quotes/utils/unclosed-quotes"
import { clientsWhoBought, loadClassificadorAudience, type ClassificadorAudienceContext } from "@/features/classificador/services/audience-classificador"
import { compareIndicated } from "@/features/classificador/engine/indication"
import { INDICATION_REASONS, NO_CLASS, NO_CLASS_LABEL } from "@/features/classificador/constants"
import type { AudienceClassificadorDto } from "@/features/classificador/types"

const SAMPLE_SIZE = 5

/**
 * Carrega a base de clientes para o público da campanha. Escopo `filial` de campanhas limita as
 * filiais do segmento: "todas" para quem tem filial restrita significa "todas as MINHAS filiais".
 */

export async function scopedFiliais(ctx: CompanyContext): Promise<string[] | null> {
    const scope = await ctx.scope("campaigns.view")
    if (!scope.allowed) return []
    const dim = scope.dimensions.filial
    if (!dim || dim.kind === "global") return null
    return dim.values.filter((value): value is string => typeof value === "string")
}

export function effectiveSegment(segment: SegmentInput, allowed: string[] | null): SegmentInput {
    if (!allowed) return segment
    const filiais = segment.filiais === "todas" ? allowed : segment.filiais.filter((id) => allowed.includes(id))
    return { ...segment, filiais }
}

/**
 * Filtros que dependem de estado da empresa: os do Classificador só valem com ele ligado; "Indicados" só
 * com oferta/produtos.
 */
export function applicableFilters(segment: SegmentInput, classificador: ClassificadorAudienceContext | null): SegmentInput {
    const filtros = { ...segment.filtros }
    if (!classificador) delete filtros.classificador
    else if (filtros.classificador?.indicados && !classificador.temProdutos) filtros.classificador = { ...filtros.classificador, indicados: null }
    return { ...segment, filtros }
}

/**
 * Base do público já carregada (#197): a mesma base serve a vários segmentos (o público da campanha e as
 * contagens dos públicos prontos) sem reler clientes, contatos, leads e o Classificador.
 */
export interface PreparedAudience {
    clients: AudienceClient[]
    classificador: ClassificadorAudienceContext | null
    historico: PurchaseHistoryAvailability
    escopo: AudienceScope
    /** A carteira de quem consulta restringe os clientes (#197): o grupo "Carteira e vendedor" some. */
    carteiraRestrita: boolean
    now: Date
    /** Cotações não fechadas da empresa: lidas uma vez só e reaproveitadas pelos públicos prontos. */
    unclosedQuotes?: () => Promise<UnclosedQuotesData>
    /**
     * Correspondências dos campos do cliente já calculadas para vários segmentos (ZC-87, cartões dos públicos prontos:
     * `withClientFieldMatches`), por `clientFieldCriterionKey`. Só os ids ficam retidos, nunca os valores brutos.
     */
    clientFieldSets?: ReadonlyMap<string, Set<string>>
}

/**
 * Escopo do público (#197): filiais do escopo de campanhas e vendedores da carteira; `null` = sem restrição.
 * Submeter grava o escopo de quem submete na campanha, e a aprovação congela o público com ele — não com o
 * de quem aprova.
 */
export interface AudienceScope {
    filiais: string[] | null
    /** `null` na lista = clientes sem vendedor (o Bolsão); lista vazia = ninguém. */
    vendedores: Array<string | null> | null
}

/**
 * Carteira de `clients.view` no público (#197, decisão D3): com a carteira restrita, só os próprios clientes
 * e — com "Ver o Bolsão" — os sem vendedor (`clientScopeFilter`). Sem `clients.view`, só o escopo de filial
 * de campanhas, como antes.
 */
async function carteiraVendedores(ctx: CompanyContext): Promise<Array<string | null> | null> {
    if (!ctx.can("clients.view")) return null
    const scope = await ctx.scope("clients.view")
    const dim = scope.allowed ? scope.dimensions.carteira : undefined
    if (!dim || dim.kind === "global") return null
    const full = await clientScopeFilter(ctx)
    if ("_id" in full) return []
    const condition = full.vendedorId as { $in: Array<Types.ObjectId | null> } | undefined
    return condition ? condition.$in.map((id) => (id ? String(id) : null)) : null
}

export async function audienceScope(ctx: CompanyContext): Promise<AudienceScope> {
    const [filiais, vendedores] = await Promise.all([scopedFiliais(ctx), carteiraVendedores(ctx)])
    return { filiais, vendedores }
}

/** Filtro Mongo da base do público: empresa, filiais e carteira do escopo (#197). */
export function audienceBaseFilter(companyId: CompanyContext["companyId"], escopo: AudienceScope): Record<string, unknown> {
    const filter: Record<string, unknown> = { companyId }
    if (escopo.vendedores) Object.assign(filter, escopo.vendedores.length ? { vendedorId: { $in: escopo.vendedores.map((id) => (id ? new Types.ObjectId(id) : null)) } } : IMPOSSIBLE_FILTER)
    if (escopo.filiais) filter.filialId = { $in: escopo.filiais.map((id) => new Types.ObjectId(id)) }
    return filter
}

/** `escopo` gravado na campanha (aprovação); sem ele, o de quem consulta. */
export async function prepareAudience(ctx: CompanyContext, products?: CampaignProductsInput | null, escopoGravado?: AudienceScope | null): Promise<PreparedAudience> {
    await dbConnect()
    const [escopo, historico] = await Promise.all([escopoGravado ?? audienceScope(ctx), purchaseHistoryAvailability(ctx.companyId)])
    const filter = audienceBaseFilter(ctx.companyId, escopo)
    const [clients, rules] = await Promise.all([
        Client.find(filter).select("_id filialId cidade uf optOut ultimaCompraEm frequenciaCompra12mDias frequenciaCompra24mDias classificador vendedorId importancia.faturamento12m").lean(),
        getPurchaseRules(ctx.companyId),
    ])
    const now = new Date()
    const ids = clients.map((client) => client._id)
    const [contacts, leads, recipients] = await Promise.all([
        Contact.find({ companyId: ctx.companyId, clientId: { $in: ids }, arquivadoEm: null }).select("_id clientId whatsappValido").lean(),
        Lead.find({ companyId: ctx.companyId, clientId: { $in: ids } }).sort({ ultimaMovimentacaoEm: 1 }).select("clientId etapa interesse").lean(),
        CampaignRecipient.find({ companyId: ctx.companyId, clientId: { $in: ids } }).select("clientId campaignId").lean(),
    ])
    const contactsBy = new Map<string, Array<{ id: string; whatsappValido: boolean }>>()
    for (const contact of contacts) {
        const key = String(contact.clientId)
        contactsBy.set(key, [...(contactsBy.get(key) ?? []), { id: String(contact._id), whatsappValido: contact.whatsappValido === true }])
    }
    const leadBy = new Map(leads.map((lead) => [String(lead.clientId), lead]))
    const campaignsBy = new Map<string, string[]>()
    for (const recipient of recipients) {
        const key = String(recipient.clientId)
        campaignsBy.set(key, [...(campaignsBy.get(key) ?? []), String(recipient.campaignId)])
    }
    const classificador = await loadClassificadorAudience(ctx.companyId, clients, products)
    const result = clients.map((client): AudienceClient => {
        const key = String(client._id)
        const lead = leadBy.get(key)
        const stored = client as typeof client & { vendedorId?: Types.ObjectId | null; importancia?: { faturamento12m?: number } | null }
        return {
            id: key,
            filialId: client.filialId ? String(client.filialId) : null,
            cidade: client.cidade ?? "",
            uf: client.uf ?? "",
            optOut: Boolean(client.optOut),
            contatos: contactsBy.get(key) ?? [],
            etapa: lead?.etapa ?? null,
            interesse: lead?.interesse ?? null,
            campanhas: campaignsBy.get(key) ?? [],
            situacaoCompra: clientPurchaseStatus(rules, client.filialId, client.ultimaCompraEm, now).status,
            frequencia12m: client.frequenciaCompra12mDias ?? null,
            frequencia24m: client.frequenciaCompra24mDias ?? null,
            vendedorId: stored.vendedorId ? String(stored.vendedorId) : null,
            faturamento12m: stored.importancia?.faturamento12m ?? null,
            ultimaCompra: purchaseDay(client.ultimaCompraEm),
            ...(classificador ? { classificador: classificador.byClient.get(key) } : {}),
        }
    })
    let unclosed: Promise<UnclosedQuotesData> | null = null
    const unclosedQuotes = () => (unclosed ??= loadUnclosedQuotes(ctx.companyId, { now, historico }))
    return { clients: result, classificador, historico, escopo, carteiraRestrita: escopo.vendedores !== null, now, unclosedQuotes }
}

/**
 * Base preparada com as correspondências dos campos do cliente de vários segmentos (cartões dos públicos prontos, ZC-87):
 * cada campo é lido uma vez no escopo e os valores brutos são descartados antes do próximo.
 */
export async function withClientFieldMatches(ctx: CompanyContext, prepared: PreparedAudience, filtros: ReadonlyArray<SegmentInput["filtros"]>): Promise<PreparedAudience> {
    const campos = filtros.flatMap((item) => item.camposCliente ?? [])
    if (!campos.length) return prepared
    return { ...prepared, clientFieldSets: await precomputeClientFieldMatches(audienceBaseFilter(ctx.companyId, prepared.escopo), campos) }
}

/**
 * Produtos atuais da campanha: os avulsos ATIVOS ou os itens da oferta escolhida (resolvido a cada
 * cálculo, issue #125). Sem oferta ou sem produtos: nenhum.
 */
export async function campaignProductIds(ctx: CompanyContext, input: CampaignProductsInput | null | undefined): Promise<string[]> {
    if (!input) return []
    if (input.modo === "produtos") {
        const ids = input.productIds.filter((id) => Types.ObjectId.isValid(id))
        if (!ids.length) return []
        const active = await Product.find({ companyId: ctx.companyId, _id: { $in: ids.map((id) => new Types.ObjectId(id)) }, ativo: true }).select("_id").lean()
        const found = new Set(active.map((product) => String(product._id)))
        return ids.filter((id) => found.has(id))
    }
    if (input.modo === "oferta" && input.offerId && Types.ObjectId.isValid(input.offerId)) {
        const offer = (await Offer.findOne({ _id: input.offerId, companyId: ctx.companyId }).select("itens.productId").lean()) as { itens?: Array<{ productId: Types.ObjectId }> } | null
        return [...new Set((offer?.itens ?? []).map((item) => String(item.productId)))]
    }
    return []
}

/** Produtos da empresa em cada categoria das regras (#197); categoria sem produto = nenhum. */
export async function categoryProductIds(companyId: string, categorias: readonly string[]): Promise<Map<string, string[]>> {
    const byCategory = new Map<string, string[]>()
    if (!categorias.length) return byCategory
    const products = (await Product.find({ companyId, categoria: { $in: [...categorias] } }).select("_id categoria").lean()) as Array<{ _id: Types.ObjectId; categoria?: string }>
    for (const product of products) byCategory.set(product.categoria ?? "", [...(byCategory.get(product.categoria ?? "") ?? []), String(product._id)])
    return byCategory
}

/** Filiais das compras do segmento já com o escopo: `null` = todas da empresa. */
const purchaseBranches = (segment: SegmentInput): string[] | null => (segment.filiais === "todas" ? null : segment.filiais)

/**
 * Regras de compra resolvidas e as compras de cada cliente por período. Histórico indisponível ("Não
 * usar" ou sem carga): as regras são IGNORADAS (o resumo avisa), nunca esvaziam nem inflam o público.
 */
async function purchaseFilter(
    ctx: CompanyContext,
    segment: SegmentInput,
    produtos: CampaignProductsInput | null | undefined,
    availability: PurchaseHistoryAvailability,
): Promise<{ regras: ResolvedPurchaseRule[] | null; compras: Map<string, ClientPurchases> }> {
    const rules = (segment.filtros.compraProdutos ?? []) as PurchaseRule[]
    if (!rules.length || !availability.disponivel) return { regras: null, compras: new Map() }
    const usesShortcut = rules.some((rule) => "atalho" in rule.produtos)
    const [produtosCampanha, produtosCategoria] = await Promise.all([usesShortcut ? campaignProductIds(ctx, produtos) : Promise.resolve([]), categoryProductIds(ctx.companyId, ruleCategories(rules))])
    const regras = resolvePurchaseRules(rules, produtosCampanha, produtosCategoria)
    const productIds = [...new Set(regras.flatMap((rule) => rule.productIds))]
    const compras = new Map<string, ClientPurchases>()
    for (const periodo of rulePeriods(regras)) {
        const totals = await purchaseTotals({ companyId: ctx.companyId, context: availability.context, productIds, filialIds: purchaseBranches(segment), meses: periodo })
        for (const [clientId, perProduct] of totals.porCliente) {
            const current = compras.get(clientId) ?? {}
            current[periodo] = Object.fromEntries(perProduct)
            compras.set(clientId, current)
        }
    }
    return { regras, compras }
}

/**
 * Público calculado: a régua de exclusão, o contexto do Agente Classificador (indicados) e o histórico de
 * compras (filtro "Compra de produtos" e Demanda prevista, issue #125).
 */
export interface AudienceComputation extends AudienceResult {
    classificador: ClassificadorAudienceContext | null
    /** Segmento efetivo (com o escopo de filial do usuário e só os filtros que valem na empresa). */
    segmento: SegmentInput
    /** Histórico de compras disponível para o filtro e a demanda. */
    historico: PurchaseHistoryAvailability
    /** O segmento tem regras de compra que foram ignoradas por falta de histórico. */
    regrasCompraIgnoradas: boolean
    /** "Comprou entre" ignorado por falta de histórico (#197). */
    periodoCompraIgnorado: boolean
    /** A carteira de quem consulta restringe o público (#197). */
    carteiraRestrita: boolean
    /** "Cotação não fechada" sem histórico de compras: quem comprou depois da cotação não sai do público. */
    cotacaoCompraIgnorada: boolean
}

/**
 * "Comprou entre" (#197): quem comprou nos meses inteiros do período, nas filiais do segmento. Sem
 * histórico disponível o filtro é IGNORADO (aviso no painel), como as regras de compra.
 */
async function purchasedInPeriod(ctx: CompanyContext, segment: SegmentInput, availability: PurchaseHistoryAvailability): Promise<Set<string> | null> {
    const period = segment.filtros.periodoCompra
    if (period?.modo !== "comprou_entre" || !availability.disponivel) return null
    const months = purchaseMonths(period)
    if (!months) return null
    return clientsWhoPurchasedBetween({ companyId: ctx.companyId, context: availability.context, filialIds: purchaseBranches(segment), de: months.de, ate: months.ate })
}

/** Avalia um segmento sobre a base já carregada (`prepareAudience`). */
export async function evaluatePrepared(ctx: CompanyContext, prepared: PreparedAudience, segment: SegmentInput, products?: CampaignProductsInput | null): Promise<AudienceComputation> {
    const { historico, classificador } = prepared
    const effective = applicableFilters(effectiveSegment(segment, prepared.escopo.filiais), classificador)
    const periodoCompraIgnorado = effective.filtros.periodoCompra?.modo === "comprou_entre" && !historico.disponivel
    if (periodoCompraIgnorado) effective.filtros = { ...effective.filtros, periodoCompra: null }
    const [{ regras, compras }, periodo, bought] = await Promise.all([
        purchaseFilter(ctx, effective, products, historico),
        purchasedInPeriod(ctx, effective, historico),
        effective.filtros.produtosComprados?.productIds.length
            ? clientsWhoBought(ctx.companyId, effective.filtros.produtosComprados, prepared.now)
            : Promise.resolve(null),
    ])
    const unclosedFilter = effective.filtros.cotacaoNaoFechada
    const unclosedData = unclosedFilter ? await (prepared.unclosedQuotes?.() ?? loadUnclosedQuotes(ctx.companyId, { now: prepared.now, historico })) : null
    const unclosed = unclosedData ? clientsMatching(unclosedData.porCliente, resolveUnclosedFilter(unclosedFilter, todayBrasilia(prepared.now))) : null
    // Campos do cliente (ZC-87): só consulta quando o segmento os usa; a base do público não carrega `campos`.
    const fieldFilters = effective.filtros.camposCliente?.filter((campo) => campo.valores.length)
    const fields = fieldFilters?.length ? await clientFieldMatches(fieldFilters, audienceBaseFilter(ctx.companyId, prepared.escopo), prepared.clientFieldSets) : null
    const clients =
        regras || periodo || bought || unclosed || fields
            ? prepared.clients.map((client) => ({
                  ...client,
                  ...(regras ? { compras: compras.get(client.id) } : {}),
                  ...(periodo ? { comprouNoPeriodo: periodo.has(client.id) } : {}),
                  ...(bought ? { comprouProduto: bought.has(client.id) } : {}),
                  ...(unclosed ? { cotacaoNaoFechada: unclosed.has(client.id) } : {}),
                  ...(fields ? { camposCliente: Object.fromEntries([...fields].map(([chave, ids]) => [chave, ids.has(client.id)])) } : {}),
              }))
            : prepared.clients
    return {
        ...evaluateAudience(clients, { ...effective, regrasCompra: regras }),
        classificador,
        segmento: effective,
        historico,
        regrasCompraIgnoradas: Boolean(segment.filtros.compraProdutos?.length) && !historico.disponivel,
        periodoCompraIgnorado,
        carteiraRestrita: prepared.carteiraRestrita,
        cotacaoCompraIgnorada: Boolean(unclosedData?.compraIgnorada),
    }
}

/**
 * Os dois filtros de compra convivem (aicontext/modules/campaigns.md, "Filtros de compra"):
 * "Comprou o produto" (Classificador: `client_purchases`) e "Compra de produtos" (histórico de compras da fonte de dados). Os dois valem
 * quando gravados.
 */
export async function computeAudience(ctx: CompanyContext, segment: SegmentInput, products?: CampaignProductsInput | null, escopo?: AudienceScope | null): Promise<AudienceComputation> {
    return evaluatePrepared(ctx, await prepareAudience(ctx, products, escopo), segment, products)
}

/**
 * Indicados do Classificador no público (painel "Indicados: {n}"): total por motivo e por classe e uma
 * amostra (motivo na ordem da tabela e, dentro dele, a maior nota). `null` com o Classificador desligado.
 */
export async function audienceClassificadorSummary(ctx: CompanyContext, result: AudienceComputation): Promise<AudienceClassificadorDto | null> {
    const context = result.classificador
    if (!context) return null
    const indicated = result.incluidos.filter((client) => client.classificador?.motivo)
    const classes = new Map(context.classes.map((item) => [item.id, item]))
    const porClasse = new Map<string, number>()
    for (const client of indicated) {
        const key = client.classificador!.classeId ?? NO_CLASS
        porClasse.set(key, (porClasse.get(key) ?? 0) + 1)
    }
    const top = [...indicated].sort((a, b) => compareIndicated({ motivo: a.classificador!.motivo!, nota: a.classificador!.nota }, { motivo: b.classificador!.motivo!, nota: b.classificador!.nota })).slice(0, SAMPLE_SIZE)
    const names = new Map(
        ((await Client.find({ companyId: ctx.companyId, _id: { $in: top.map((client) => new Types.ObjectId(client.id)) } }).select("razaoSocial").lean()) as Array<{ _id: Types.ObjectId; razaoSocial: string }>).map((client) => [
            String(client._id),
            client.razaoSocial,
        ]),
    )
    return {
        indicados: indicated.length,
        porMotivo: INDICATION_REASONS.map((motivo) => ({ motivo, total: indicated.filter((client) => client.classificador!.motivo === motivo).length })).filter((row) => row.motivo !== "afinidade" || context.afinsAtivos),
        porClasse: [...context.classes.map((item) => item.id), NO_CLASS]
            .filter((id) => porClasse.has(id))
            .map((id) => ({ id, nome: classes.get(id)?.nome ?? NO_CLASS_LABEL, cor: classes.get(id)?.cor ?? "cinza", total: porClasse.get(id)! })),
        semHistoricoProdutos: context.temProdutos && context.semHistoricoProdutos,
        afinsAtivos: context.afinsAtivos,
        amostra: top.map((client) => {
            const klass = client.classificador!.classeId ? classes.get(client.classificador!.classeId) : undefined
            return { id: client.id, razaoSocial: names.get(client.id) ?? "", classe: klass ? { nome: klass.nome, cor: klass.cor } : null, motivo: client.classificador!.motivo!, nota: client.classificador!.nota }
        }),
    }
}

/**
 * Um cliente do público (o primeiro incluído) com os dados usados nas variáveis do template,
 * para a prévia "Ver com um cliente do público". Sempre dentro do escopo já aplicado ao público.
 */
export async function audienceSample(ctx: CompanyContext, result: AudienceResult): Promise<AudienceSampleDto | null> {
    const first = result.incluidos[0]
    if (!first) return null
    await dbConnect()
    const contactId = first.contatos.find((contact) => contact.whatsappValido)?.id
    const [client, contact] = await Promise.all([
        Client.findOne({ _id: first.id, companyId: ctx.companyId }).select("razaoSocial nomeFantasia cidade uf vendedorId filialId").lean(),
        contactId ? Contact.findOne({ _id: contactId, companyId: ctx.companyId }).select("nome").lean() : null,
    ])
    if (!client) return null
    const [names, branch] = await Promise.all([
        userDisplayNames(client.vendedorId ? [client.vendedorId] : []),
        client.filialId ? Branch.findOne({ _id: client.filialId, companyId: ctx.companyId }).select("nome").lean() : null,
    ])
    return {
        cliente: { razaoSocial: client.razaoSocial, nomeFantasia: client.nomeFantasia ?? null, cidade: client.cidade ?? "", uf: client.uf ?? "" },
        contato: { nome: contact?.nome ?? "" },
        responsavel: { vendedor: client.vendedorId ? (names.get(String(client.vendedorId)) ?? null) : null, filial: branch?.nome ?? null },
    }
}

export const REVENUE_UNAVAILABLE_REASON = "O faturamento de 12 meses ainda não foi calculado para os clientes da empresa (Importância do cliente)."

/**
 * Filtro "Faturamento dos últimos 12 meses" (#197): usa `importancia.faturamento12m`, gravado pelo cálculo
 * diário da Importância do cliente. Sem nenhum cliente com faturamento, o filtro fica desabilitado.
 */
export async function revenueStatus(companyId: string): Promise<RevenueStatusDto> {
    await dbConnect()
    const disponivel = Boolean(await Client.exists({ companyId, "importancia.faturamento12m": { $gt: 0 } }))
    return { disponivel, motivo: disponivel ? null : REVENUE_UNAVAILABLE_REASON }
}

/**
 * Lista "Clientes do público" (#197): quem está no público MAIS os tirados à mão que ainda atendem aos
 * filtros (marcados `tirado`), com nome, cidade/UF, situação, última compra, faturamento de 12 meses e
 * vendedor. Ordem: faturamento (maior primeiro), depois nome. Vem INTEIRA numa chamada: calcular o
 * público é o caro, então a busca e a rolagem (virtualizada) ficam na tela, sem recalcular a cada página
 * ou letra digitada.
 */
export async function listAudienceClients(ctx: CompanyContext, segment: SegmentInput, products: CampaignProductsInput | null | undefined): Promise<AudienceClientsDto> {
    const result = await computeAudience(ctx, segment, products)
    const excluidos = new Set(segment.excluidos ?? [])
    const byId = new Map(result.elegiveis.map((client) => [client.id, client]))
    const stored = (await Client.find({ companyId: ctx.companyId, _id: { $in: [...byId.keys()].map((id) => new Types.ObjectId(id)) } })
        .select("razaoSocial nomeFantasia cidade uf vendedorId")
        .lean()) as Array<{ _id: Types.ObjectId; razaoSocial: string; nomeFantasia?: string | null; cidade?: string; uf?: string; vendedorId?: Types.ObjectId | null }>
    const sellers = await userDisplayNames([...new Set(stored.flatMap((client) => (client.vendedorId ? [String(client.vendedorId)] : [])))])
    const rows = stored
        .map((client): AudienceClientRowDto => {
            const audience = byId.get(String(client._id))!
            const vendedorId = client.vendedorId ? String(client.vendedorId) : null
            return {
                id: String(client._id),
                razaoSocial: client.razaoSocial,
                nomeFantasia: client.nomeFantasia ?? null,
                cidade: client.cidade ?? "",
                uf: client.uf ?? "",
                situacao: audience.situacaoCompra,
                ultimaCompra: audience.ultimaCompra ?? null,
                faturamento12m: audience.faturamento12m ?? null,
                vendedor: vendedorId ? { id: vendedorId, nome: sellers.get(vendedorId) ?? "Vendedor" } : null,
                contatos: audience.contatos.filter((contact) => contact.whatsappValido).length,
                tirado: excluidos.has(String(client._id)),
            }
        })
        .sort((a, b) => (b.faturamento12m ?? -1) - (a.faturamento12m ?? -1) || a.razaoSocial.localeCompare(b.razaoSocial, "pt-BR"))
    return {
        clientes: result.clientes,
        contatos: result.contatos,
        itens: rows,
    }
}

/** Categorias do cadastro de produtos (regras "Compra de produtos" por categoria, #197), em ordem alfabética. */
export async function listProductCategories(ctx: CompanyContext): Promise<string[]> {
    await dbConnect()
    const values = (await Product.distinct("categoria", { companyId: ctx.companyId })) as unknown[]
    return values
        .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
        .map((value) => value.trim())
        .filter((value, index, list) => list.indexOf(value) === index)
        .sort((a, b) => a.localeCompare(b, "pt-BR"))
}
