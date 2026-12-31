import type { Types } from "mongoose"
import { Appointment, type IAppointment } from "@/lib/db/models/Appointment"
import type { ILead } from "@/lib/db/models/Lead"
import { LeadEvent, type ILeadEvent } from "@/lib/db/models/LeadEvent"
import type { IMarketingEventDefinition } from "@/lib/db/models/MarketingEventDefinition"
import { MarketingSubmission, type IMarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { Quote, type IQuote } from "@/lib/db/models/Quote"
import type { CompanyContext } from "@/lib/auth/context"
import { SALE_STAGE } from "@/features/funnel/board"
import { getRetentionPolicy } from "../../services/policy-service"
import { isExpiredByDate, type RetentionPolicy } from "../../utils/expiration"
import { CONVERSION_CURRENCY, type Impediment } from "../constants"
import type { ConversionSimulationDto } from "../types"
import { occurrenceIdentity } from "../utils/occurrence-identity"
import { matchingVersions } from "../utils/event-matching"
import { factOrigin, ruleSummary } from "../utils/rule-summary"
import { marketingAvailability } from "./availability"
import { assessEligibility, loadLeadSignals } from "./conversion-eligibility"
import { impedimentDtos, interactionLabel, money, openLead, type CommercialAccess } from "./conversion-query"
import { isAnyEventActive } from "./event-activity"
import { findDefinition } from "./event-definition-service"
import { loadEventOptions, resolveReference } from "./event-options-service"
import { ENTRY_EVENTS, loadVersions } from "./lead-facts"
import { findOccurrence } from "./occurrence-service"
import { submissionTime } from "./submission-facts"

/** Simulação sob demanda: lê os registros reais e avalia. Não grava ocorrência, tentativa nem pendência. */

/** Compromissos lidos por vez até achar o primeiro marco válido. */
const APPOINTMENT_BATCH = 10

interface PreviewFact {
    ocorridaEm: Date
    caminho: string
    appointmentId?: Types.ObjectId
    submissaoId?: Types.ObjectId
    valor: number | null
    moeda: string | null
}

async function findFact(lead: ILead, { acontecimento, referencia }: IMarketingEventDefinition, { agenda }: CommercialAccess, policy: RetentionPolicy, now: Date): Promise<PreviewFact | null> {
    const { companyId } = lead
    const none = { valor: null, moeda: null }
    const leadIds = [lead._id, ...(lead.leadsAbsorvidos ?? [])]
    if (acontecimento === "submissao_site") {
        const [kind, id] = (referencia ?? "").split(":")
        const last = (await MarketingSubmission.findOne({ companyId, leadId: { $in: leadIds }, estado: "concluida", [kind === "site" ? "siteId" : "formId"]: id }).sort({ recebidaEm: -1, _id: -1 }).lean()) as IMarketingSubmission | null
        return last && { ocorridaEm: submissionTime(last), caminho: "formulario", submissaoId: last._id, ...none }
    }
    if (acontecimento === "criacao_lead" || acontecimento === "entrada_coluna") {
        const kind = acontecimento === "criacao_lead" ? { tipo: "criacao" as const } : { tipo: { $in: [...ENTRY_EVENTS] }, para: referencia }
        const event = (await LeadEvent.findOne({ companyId, leadId: lead._id, ...kind }).sort({ em: 1, _id: 1 }).lean()) as ILeadEvent | null
        return event && { ocorridaEm: event.em, caminho: event.caminho, ...none }
    }
    if (acontecimento === "compromisso") {
        if (!agenda) return null
        // Marco eliminado não é refeito: a data de criação só vale para o compromisso que nunca teve marco. O prazo vale para as duas.
        const candidates = Appointment.find({ $and: [agenda, { "marketing.validoEm": { $not: { $type: "null" } } }, { companyId, leadId: { $in: leadIds }, tipo: referencia!, status: "agendado" }] })
            .select("createdAt marketing.validoEm")
            .sort({ createdAt: -1, _id: -1 })
            .lean<Pick<IAppointment, "_id" | "createdAt" | "marketing">[]>()
            .cursor({ batchSize: APPOINTMENT_BATCH })
        try {
            for await (const item of candidates) {
                const ocorridaEm = item.marketing?.validoEm ?? item.createdAt ?? item._id.getTimestamp()
                if (!isExpiredByDate(policy, "retencaoJornada", ocorridaEm, now)) return { ocorridaEm, caminho: "agenda", appointmentId: item._id, ...none }
            }
            return null
        } finally {
            // Sair do laço não fecha o cursor do Mongoose.
            await candidates.close()
        }
    }
    if (acontecimento === "primeira_cotacao") {
        const quote = (await Quote.findOne({ companyId, leadId: { $in: leadIds } }).sort({ createdAt: 1, _id: 1 }).lean()) as IQuote | null
        if (!quote) return null
        const event = (await LeadEvent.findOne({ companyId, leadId: lead._id, tipo: "cotacao", para: String(quote._id) }).lean()) as ILeadEvent | null
        return { ocorridaEm: event?.em ?? quote.createdAt ?? quote._id.getTimestamp(), caminho: event?.caminho ?? "card", ...none }
    }
    if (lead.etapa !== SALE_STAGE) return null
    const sold = (await Quote.findOne({ companyId, leadId: { $in: leadIds }, status: "aceita" }).sort({ aceitaEm: -1, _id: -1 }).lean()) as IQuote | null
    return sold?.aceitaEm ? { ocorridaEm: sold.aceitaEm, caminho: "card", valor: sold.total, moeda: sold.moeda ?? CONVERSION_CURRENCY } : null
}

export async function simulateLeadConversion(ctx: CompanyContext, leadId: string, eventId: string, now = new Date()): Promise<ConversionSimulationDto> {
    const { lead, access } = await openLead(ctx, leadId)
    const definition = await findDefinition(ctx.companyId, eventId)
    const { companyId } = definition
    const [options, availability, policy] = await Promise.all([loadEventOptions(ctx), marketingAvailability(ctx.companyId, now), getRetentionPolicy()])
    const found = await findFact(lead, definition, access, policy, now)
    const evento = { id: String(definition._id), nome: definition.nome, resumo: ruleSummary(definition.acontecimento, resolveReference(options, definition.acontecimento, definition.referencia).nome) }
    if (!found) {
        const impedimentos: Impediment[] = [...(availability.impedimento ? [availability.impedimento] : []), ...(definition.ativo ? [] : (["evento_desativado"] as const))]
        return { evento, fato: null, jaRegistrado: false, anteriorAoEvento: false, situacao: null, impedimentos: impedimentDtos(impedimentos), origemPublicitaria: null }
    }
    const known = await findOccurrence(companyId, occurrenceIdentity({ acontecimento: definition.acontecimento, leadId: lead._id, referencia: definition.referencia, appointmentId: found.appointmentId, submissaoId: found.submissaoId }))
    const registered = known?.vigente ? known : null
    const fact = registered ? { ...found, ocorridaEm: registered.ocorridaEm, caminho: registered.caminho, valor: registered.valor, moeda: registered.moeda } : found
    // A mesma resolução da rotina: os eventos que a ocorrência guarda ou guardaria, e se algum segue ativo desde o fato.
    const eventos = registered
        ? registered.eventos
        : matchingVersions(await loadVersions(companyId, [definition.acontecimento]), { acontecimento: definition.acontecimento, referencia: definition.referencia, em: fact.ocorridaEm })
    const covered = eventos.some((event) => String(event.definitionId) === String(definition._id))
    const eventoAtivo = covered ? await isAnyEventActive({ companyId, eventos }) : definition.ativo
    const signals = await loadLeadSignals(lead, policy, now)
    const { impedimentos, autorizacoes } = assessEligibility({ availability, eventoAtivo, contactId: signals.contactId, consents: signals.consents, submissoes: signals.submissoes, submissaoId: found.submissaoId ? String(found.submissaoId) : null, policy, ocorridaEm: fact.ocorridaEm, now })
    const attributed = autorizacoes.some((record) => record.finalidade === "atribuicao")
    return {
        evento,
        fato: { ocorridaEm: fact.ocorridaEm.toISOString(), origemFato: factOrigin(definition.acontecimento, fact.caminho), ...money(fact, access) },
        jaRegistrado: Boolean(registered),
        anteriorAoEvento: !registered && !covered,
        situacao: signals.origemPendente ? "pendente" : impedimentos.length > 0 ? "bloqueado" : "simulado",
        impedimentos: impedimentDtos(impedimentos),
        origemPublicitaria: attributed && signals.interacao ? interactionLabel(signals.interacao) : null,
    }
}
