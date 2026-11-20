import { Types } from "mongoose"
import { Offer } from "@/lib/db/models/Offer"
import { Product } from "@/lib/db/models/Product"
import type { ICampaign } from "@/lib/db/models/Campaign"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { goalTypesByIds } from "@/features/goal-types/services/goal-type-service"
import { campaignChangeSchema, type CampaignChangeInput } from "../schemas"
import type { CampaignPendingChangeDto } from "../types"
import { applyChange, changeLines, changeOf, type ChangeLine, type ChangeNames } from "../utils/campaign-change"
import { inputOf, pendingChangeOf, type CampaignPeople } from "./campaign-dto"

/** Leitura da alteração de campanha em andamento (#293): nomes do "O que mudou" e o detalhe da pendente. */

const ids = (values: Iterable<string | null | undefined>) => [...new Set([...values].filter((id): id is string => Boolean(id) && Types.ObjectId.isValid(id!)))]

/** Nomes de oferta, produtos, vendedores e tipos de meta citados nas versões comparadas. */
export async function changeNames(companyId: string, changes: readonly CampaignChangeInput[]): Promise<ChangeNames> {
    const offerIds = ids(changes.map((change) => change.offerId))
    const productIds = ids(changes.flatMap((change) => change.oferta?.productIds ?? []))
    const goalIds = ids(changes.flatMap((change) => (change.metas ?? []).map((meta) => meta.goalTypeId)))
    const [offers, products, users, goals] = await Promise.all([
        offerIds.length ? Offer.find({ companyId, _id: { $in: offerIds.map((id) => new Types.ObjectId(id)) } }).select("_id nome").lean() : [],
        productIds.length ? Product.find({ companyId, _id: { $in: productIds.map((id) => new Types.ObjectId(id)) } }).select("_id nome").lean() : [],
        userDisplayNames(changes.flatMap((change) => change.alocacao?.vendedores ?? [])),
        goalTypesByIds(companyId, goalIds),
    ])
    return {
        offers: new Map(offers.map((offer) => [String(offer._id), offer.nome])),
        products: new Map(products.map((product) => [String(product._id), product.nome])),
        users,
        goals: new Map([...goals].map(([id, goal]) => [id, { nome: goal.nome, tipoValor: goal.tipoValor }])),
    }
}

/** Campos da alteração gravados → formato do schema (`null` se o documento não for mais válido). */
export function storedChange(campaign: Pick<ICampaign, "alteracaoPendente">): CampaignChangeInput | null {
    const parsed = campaignChangeSchema.safeParse(campaign.alteracaoPendente?.campos)
    return parsed.success ? parsed.data : null
}

/** "O que mudou" entre a versão aprovada e a alteração. */
export async function campaignChangeLines(companyId: string, campaign: ICampaign, change: CampaignChangeInput): Promise<ChangeLine[]> {
    const before = changeOf(inputOf(campaign))
    return changeLines(before, change, await changeNames(companyId, [before, change]))
}

/** Detalhe da alteração pendente: quem enviou, o que mudou e a campanha como vai ficar. */
export async function pendingChangeDetail(companyId: string, campaign: ICampaign, people: CampaignPeople): Promise<CampaignPendingChangeDto | null> {
    const summary = pendingChangeOf(campaign, people)
    const change = storedChange(campaign)
    if (!summary || !change) return null
    return { ...summary, mudancas: await campaignChangeLines(companyId, campaign, change), input: applyChange(inputOf(campaign), change) }
}
