import { Types } from "mongoose"
import { Branch } from "@/lib/db/models/Branch"
import { Campaign } from "@/lib/db/models/Campaign"
import { Offer, type IOffer } from "@/lib/db/models/Offer"
import type { IProduct } from "@/lib/db/models/Product"
import { PaymentCondition } from "@/lib/db/models/PaymentCondition"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { endsOnOrAfter, OFFER_LOCKING_CAMPAIGN_STATUSES } from "../constants"
import { branchDirectory, offerUfList, productsById } from "./offer-dto"
import { BASE_CONDITION, basePriceTimeline, conditionTimelines } from "@/features/products/pricing"
import { offerItemError, todayBrasilia, type OfferPeriod } from "../pricing"
import type { OfferLine } from "../lines"

/**
 * Regras de negócio das ofertas, compartilhadas pelas telas de oferta e de produto, pela planilha
 * e pela API de entrada:
 * - produtos da empresa, ativos ao entrar na oferta, com desconto coerente com o MENOR preço das
 *   UFs das filiais da oferta em toda a vigência, agendados inclusive (ADR 0004: o preço é o da UF
 *   da filial que vende);
 * - sem sobreposição: o mesmo produto não fica em duas ofertas ATIVAS com vigência e filiais que
 *   se cruzam (o preço da cotação nunca é ambíguo);
 * - oferta divulgada por campanha (aguardando aprovação, agendada, em disparo ou pausada) fica
 *   travada: só dá para desativá-la;
 * - quem tem escopo de filial só mexe em ofertas das suas filiais (nunca em "todas").
 */

export interface OverlapCandidate {
    id?: Types.ObjectId | string
    ativa: boolean
    inicio: Date
    /** `null` = vigência indeterminada. */
    fim: Date | null
    filiais: "todas" | Array<Types.ObjectId | string>
    productIds: Array<Types.ObjectId | string>
}

export interface OverlapConflict {
    offerId: string
    codigo: string
    nome: string
    productIds: string[]
}

/** Filiais restritas do usuário para ofertas (`null` = sem restrição). */
export async function restrictedBranches(ctx: CompanyContext): Promise<Set<string> | null> {
    const scope = await ctx.scope("offers.view")
    if (!scope.allowed) return new Set()
    const dim = scope.dimensions.filial
    if (!dim || dim.kind === "global") return null
    return new Set(dim.values.filter((value): value is string => typeof value === "string"))
}

export function filiaisWithinScope(filiais: "todas" | Array<Types.ObjectId | string>, allowed: Set<string> | null): boolean {
    if (!allowed) return true
    if (filiais === "todas") return false
    return filiais.every((id) => allowed.has(String(id)))
}

/** Mexer numa oferta exige que todas as filiais dela estejam no escopo do usuário. */
export async function assertOfferInEditScope(ctx: CompanyContext, filiais: IOffer["filiais"]): Promise<void> {
    if (!filiaisWithinScope(filiais, await restrictedBranches(ctx))) {
        throw new DomainError(403, "Esta oferta vale para filiais fora do seu escopo: só quem vê essas filiais pode alterá-la.", "OFFER_OUT_OF_SCOPE")
    }
}

/** Filiais da oferta: existentes e ativas na empresa e dentro do escopo de quem grava. */
export async function resolveOfferBranches(ctx: CompanyContext, filiais: "todas" | string[]): Promise<"todas" | Types.ObjectId[]> {
    const allowed = await restrictedBranches(ctx)
    if (filiais === "todas") {
        if (allowed) throw new DomainError(403, "Com o seu escopo de filial, escolha as filiais da oferta (não é possível usar todas).", "OFFER_OUT_OF_SCOPE")
        return "todas"
    }
    const unique = [...new Set(filiais)]
    const found = await Branch.find({
        companyId: ctx.companyId,
        ativa: true,
        _id: { $in: unique.map((id) => new Types.ObjectId(id)) },
    })
        .select("_id")
        .lean()
    if (found.length !== unique.length) throw new DomainError(422, "Filial inexistente ou inativa na oferta", "BRANCH_NOT_FOUND")
    if (!filiaisWithinScope(unique, allowed)) throw new DomainError(403, "Filiais fora do seu escopo", "OFFER_OUT_OF_SCOPE")
    return unique.map((id) => new Types.ObjectId(id))
}

/** Oferta divulgada por campanha em andamento: só pode ser desativada. */
export async function assertOfferNotLocked(companyId: string, offerId: Types.ObjectId | string): Promise<void> {
    const campaign = await Campaign.findOne({
        companyId,
        offerId,
        status: { $in: [...OFFER_LOCKING_CAMPAIGN_STATUSES] },
    })
        .select("codigo")
        .lean()
    if (campaign) {
        throw new DomainError(409, `A oferta está sendo divulgada pela campanha ${campaign.codigo}: produtos, preços e vigência não podem mudar. Desative-a ou crie outra oferta.`, "OFFER_LOCKED")
    }
}

/** UFs das filiais da oferta (as do preço): "todas" = UFs das filiais ativas. */
export async function offerUfs(companyId: string, filiais: IOffer["filiais"]): Promise<string[]> {
    return offerUfList(filiais, await branchDirectory(companyId))
}

/**
 * Condições ativas da empresa além da base (chave → nome), só consultadas quando alguma linha traz
 * valores de condição. Leitura pura (não cria a condição base).
 */
export async function activeConditionLabels(companyId: string, linhas: ReadonlyArray<readonly OfferLine[]>): Promise<Record<string, string>> {
    if (!linhas.some((list) => list.some((line) => Object.keys(line.condicoes).length > 0))) return {}
    const rows = await PaymentCondition.find({ companyId, arquivadoEm: null, chave: { $ne: BASE_CONDITION } })
        .select("chave rotulo")
        .lean()
    return Object.fromEntries(rows.map((row) => [row.chave, row.rotulo]))
}

/** Chave de condição que a empresa não tem ativa (ou a base, que entra pelo desconto), ou `null`. */
export function unknownCondition(linhas: readonly OfferLine[], rotulos: Readonly<Record<string, string>>): string | null {
    for (const line of linhas) for (const chave of Object.keys(line.condicoes)) if (!(chave in rotulos)) return chave
    return null
}

/**
 * Erro das linhas de preço de um produto (UF sem filial na oferta, desconto do à vista e valores das
 * condições contra a tabela das UFs em que cada linha vale, em toda a vigência), ou `null`.
 */
export function productLinesError(product: Pick<IProduct, "precos">, linhas: readonly OfferLine[], ufs: readonly string[], periodo: OfferPeriod, rotulos: Readonly<Record<string, string>>, today = todayBrasilia()): string | null {
    const unknown = unknownCondition(linhas, rotulos)
    if (unknown) return `Condição de pagamento inexistente ou arquivada: ${unknown}`
    return offerItemError(basePriceTimeline(product.precos), ufs, linhas, periodo, today, { tabelas: conditionTimelines(product.precos), rotulos })
}

/**
 * Itens novos/alterados: produtos da empresa, ativos (se exigido) e linhas de preço coerentes com a
 * tabela das UFs da oferta (`ufs`, de `offerUfs`) na vigência (`periodo`, de `periodFromDates`).
 */
export async function validateOfferItems(
    companyId: string,
    itens: Array<{ productId: string; linhas: OfferLine[] }>,
    options: { requireActive: Set<string>; ufs: string[]; periodo: OfferPeriod },
): Promise<Map<string, IProduct>> {
    const today = todayBrasilia()
    const [products, rotulos] = await Promise.all([
        productsById(
            companyId,
            itens.map((item) => item.productId),
        ),
        activeConditionLabels(
            companyId,
            itens.map((item) => item.linhas),
        ),
    ])
    for (const item of itens) {
        const product = products.get(item.productId)
        if (!product) throw new DomainError(422, "Produto inexistente na oferta", "PRODUCT_NOT_FOUND")
        if (options.requireActive.has(item.productId) && product.ativo === false) {
            throw new DomainError(422, `O produto ${product.sku} está inativo e não pode entrar na oferta`, "PRODUCT_INACTIVE")
        }
        const error = productLinesError(product, item.linhas, options.ufs, options.periodo, rotulos, today)
        if (error) throw new DomainError(422, `${product.sku}: ${error}`, "INVALID_DISCOUNT")
    }
    return products
}

/** Ofertas ativas que cruzam vigência, filiais e produtos com a candidata. */
export async function findOverlaps(companyId: string, candidate: OverlapCandidate): Promise<OverlapConflict[]> {
    if (!candidate.ativa || candidate.productIds.length === 0) return []
    const productIds = [...new Set(candidate.productIds.map(String))].map((id) => new Types.ObjectId(id))
    const filter: Record<string, unknown> = {
        companyId,
        ativa: true,
        "itens.productId": { $in: productIds },
    }
    // Vigências se cruzam; fim nulo = sem término (dos dois lados).
    const and: Record<string, unknown>[] = [endsOnOrAfter(candidate.inicio)]
    if (candidate.fim) filter["vigencia.inicio"] = { $lte: candidate.fim }
    if (candidate.id) filter._id = { $ne: new Types.ObjectId(String(candidate.id)) }
    if (candidate.filiais !== "todas")
        and.push({ $or: [
            { filiais: "todas" },
            {
                filiais: {
                    $in: candidate.filiais.map((id) => new Types.ObjectId(String(id))),
                },
            },
        ] })
    filter.$and = and
    const wanted = new Set(productIds.map(String))
    const rows = (await Offer.find(filter).select("_id codigo nome itens.productId").lean()) as Array<Pick<IOffer, "_id" | "codigo" | "nome" | "itens">>
    return rows.map((row) => ({
        offerId: String(row._id),
        codigo: row.codigo,
        nome: row.nome,
        productIds: [...new Set((row.itens ?? []).map((item) => String(item.productId)).filter((id) => wanted.has(id)))],
    }))
}

export function overlapMessage(conflicts: OverlapConflict[], products: Map<string, Pick<IProduct, "sku">>): string {
    const first = conflicts[0]!
    const skus = first.productIds.map((id) => products.get(id)?.sku ?? "produto").join(", ")
    return `${skus} já está na oferta ativa "${first.nome}" (${first.codigo}) no mesmo período e filial. Ajuste a vigência ou as filiais, ou desative a outra oferta.`
}

export async function assertNoOverlap(companyId: string, candidate: OverlapCandidate): Promise<void> {
    const conflicts = await findOverlaps(companyId, candidate)
    if (conflicts.length === 0) return
    const products = await productsById(
        companyId,
        conflicts.flatMap((conflict) => conflict.productIds),
    )
    throw new DomainError(409, overlapMessage(conflicts, products), "OFFER_OVERLAP", {
        ofertas: conflicts.map(({ offerId, codigo, nome }) => ({
            id: offerId,
            codigo,
            nome,
        })),
    })
}
