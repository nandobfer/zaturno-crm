import type { ClientSession, Types } from "mongoose"
import { inTransaction } from "@/lib/db/transaction"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { LeadEvent, type ILeadEvent } from "@/lib/db/models/LeadEvent"
import { MarketingEventVersion, type IMarketingEventVersion } from "@/lib/db/models/MarketingEventVersion"
import { Quote } from "@/lib/db/models/Quote"
import { SALE_STAGE } from "@/features/funnel/board"
import { leadOrSurvivor } from "@/features/funnel/utils/absorbed-lead"
import type { RetentionPolicy } from "../../utils/expiration"
import type { ConversionFact } from "../constants"
import { matchingVersions } from "../utils/event-matching"
import { occurrenceIdentity } from "../utils/occurrence-identity"
import { recognizes, type MarketingAvailability } from "./availability"
import { cancelOccurrence, findOccurrence, registerOccurrence, type FactInput, type FactOutcome } from "./occurrence-service"
import { finish, readHeld } from "./queue"

export interface FactsResult {
    /** Lead cuja ficha mudou. */
    lead: ILead | null
    outcomes: Array<{ resultado: FactOutcome; em: Date }>
}

export interface FactsContext {
    availability: MarketingAvailability
    policy: RetentionPolicy
    now: Date
}

type LeadFact = Pick<FactInput, "acontecimento" | "referencia" | "quoteId" | "valor" | "moeda">

export const ENTRY_EVENTS = ["criacao", "etapa", "reabertura"] as const

export async function loadVersions(companyId: Types.ObjectId, acontecimentos: readonly ConversionFact[], session?: ClientSession): Promise<IMarketingEventVersion[]> {
    return (await MarketingEventVersion.find({ companyId, ativo: true, acontecimento: { $in: [...acontecimentos] } }, null, { session }).lean()) as IMarketingEventVersion[]
}

/** Os marcos que um evento do lead pode representar. */
function factsOf(event: ILeadEvent): LeadFact[] {
    if (event.tipo === "cotacao") return [{ acontecimento: "primeira_cotacao", referencia: null }]
    if (event.para === SALE_STAGE) {
        const venda = event.marketing?.venda
        return venda ? [{ acontecimento: "venda", referencia: null, quoteId: venda.quoteId, valor: venda.valor, moeda: venda.moeda }] : []
    }
    const entry: LeadFact = { acontecimento: "entrada_coluna", referencia: event.para }
    return event.tipo === "criacao" ? [{ acontecimento: "criacao_lead", referencia: null }, entry] : [entry]
}

/**
 * O marco já tinha acontecido antes deste evento? Voltar à coluna, a criação do lead absorvido e as cotações seguintes
 * não contam, mesmo que a primeira vez seja anterior à configuração (nada é reconstruído).
 */
async function happenedBefore(event: ILeadEvent, lead: ILead, fact: LeadFact, session?: ClientSession): Promise<boolean> {
    const { companyId } = event
    if (fact.acontecimento === "venda") return false
    if (fact.acontecimento === "primeira_cotacao") {
        const first = (await Quote.findOne({ companyId, leadId: { $in: [lead._id, ...(lead.leadsAbsorvidos ?? [])] } }, "_id", { session }).sort({ createdAt: 1, _id: 1 }).lean()) as { _id: Types.ObjectId } | null
        return String(first?._id ?? "") !== event.para
    }
    const kind = fact.acontecimento === "criacao_lead" ? { tipo: "criacao" } : { tipo: { $in: [...ENTRY_EVENTS] }, para: event.para }
    const earlier = await LeadEvent.findOne({ companyId, leadId: lead._id, ...kind, $or: [{ em: { $lt: event.em } }, { em: event.em, _id: { $lt: event._id } }] } as never, "_id", { session }).lean()
    return Boolean(earlier)
}

/** Fato anterior do mesmo lead ainda na fila: a ordem importa (venda → reabertura → nova venda). */
export async function hasEarlierPending(event: ILeadEvent): Promise<boolean> {
    return Boolean(await LeadEvent.exists({ companyId: event.companyId, leadId: event.leadId, "marketing.estado": "pendente", $or: [{ em: { $lt: event.em } }, { em: event.em, _id: { $lt: event._id } }] }))
}

export function processLeadEvent(claimed: ILeadEvent, token: string, { availability, policy, now }: FactsContext): Promise<FactsResult> {
    return inTransaction(async (session) => {
        const event = await readHeld(LeadEvent, claimed, token, session)
        const { companyId } = event
        const lead = (await Lead.findOne({ ...leadOrSurvivor(event.leadId), companyId }, null, { session }).lean()) as ILead | null
        const outcomes: FactsResult["outcomes"] = []
        let changed = false
        if (lead) {
            const context = { policy, now, session }
            // Correção vale mesmo com o Marketing desligado: o resultado já registrado não pode continuar errado.
            if (event.de === SALE_STAGE && event.para !== SALE_STAGE) {
                const sale = await findOccurrence(companyId, occurrenceIdentity({ acontecimento: "venda", leadId: lead._id }), session)
                if (sale?.vigente) {
                    await cancelOccurrence(sale, "venda_reaberta", event.em, context)
                    changed = true
                }
            }
            if (recognizes(availability, event.em)) {
                const facts = factsOf(event)
                const versions = facts.length > 0 ? await loadVersions(companyId, facts.map((fact) => fact.acontecimento), session) : []
                for (const fact of facts) {
                    const versoes = matchingVersions(versions, { ...fact, em: event.em })
                    if (versoes.length === 0) continue
                    const repeated = await happenedBefore(event, lead, fact, session)
                    if (repeated) {
                        const known = await findOccurrence(companyId, occurrenceIdentity({ ...fact, leadId: lead._id }), session)
                        if (known) outcomes.push({ resultado: "duplicada", em: event.em })
                        continue
                    }
                    const resultado = await registerOccurrence({ companyId, lead, ...fact, ocorridaEm: event.em, caminho: event.caminho, versoes }, context)
                    outcomes.push({ resultado, em: event.em })
                    changed ||= resultado === "registrada"
                }
            }
        }
        await finish(LeadEvent, event, token, {}, session)
        return { lead: changed ? lead : null, outcomes }
    })
}
