import type { ClientSession, Types } from "mongoose"
import { inTransaction } from "@/lib/db/transaction"
import { Appointment, type IAppointment, type IAppointmentFact } from "@/lib/db/models/Appointment"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { MarketingConversion } from "@/lib/db/models/MarketingConversion"
import { leadOrSurvivor } from "@/features/funnel/utils/absorbed-lead"
import { matchingVersions } from "../utils/event-matching"
import { occurrenceIdentity } from "../utils/occurrence-identity"
import { recognizes } from "./availability"
import { loadVersions, type FactsContext, type FactsResult } from "./lead-facts"
import { cancelOccurrence, findOccurrence, registerOccurrence } from "./occurrence-service"
import { finish, readHeld } from "./queue"

/**
 * Compromissos (ZC-95): um marco por compromisso. Reagendar só atualiza a data prevista; trocar o tipo ou o lead
 * reavalia; cancelar corrige. Os fatos acumulados são aplicados na ordem em que aconteceram.
 */
export function processAppointment(claimed: IAppointment, token: string, { availability, policy, now }: FactsContext): Promise<FactsResult> {
    return inTransaction(async (session) => {
        const appointment = await readHeld(Appointment, claimed, token, session)
        const { companyId } = appointment
        // A ordem da lista é a das gravações; `em` é o relógio de cada requisição e pode vir trocado.
        const facts = appointment.marketing?.fatos ?? []
        const versions = facts.length > 0 ? await loadVersions(companyId, ["compromisso"], session) : []
        const context = { policy, now, session }
        const identity = occurrenceIdentity({ acontecimento: "compromisso", leadId: null, appointmentId: appointment._id })
        const outcomes: FactsResult["outcomes"] = []
        let changed: ILead | null = null

        for (const fact of facts) {
            const lead = await findLead(companyId, fact, session)
            const current = await findOccurrence(companyId, identity, session)
            const valid = current?.vigente ? current : null
            const sameTarget = Boolean(valid && lead && fact.tipo === valid.referencia && String(lead._id) === String(valid.leadId))
            if (fact.acao === "cancelado" || (fact.acao === "alterado" && valid && !sameTarget)) {
                if (valid) {
                    await cancelOccurrence(valid, fact.acao === "cancelado" ? "compromisso_cancelado" : "compromisso_alterado", fact.em, context)
                    changed = lead ?? ((await Lead.findOne({ _id: valid.leadId, companyId }, null, { session }).lean()) as ILead | null)
                }
                if (fact.acao === "cancelado") continue
            }
            if (valid && sameTarget) {
                if (valid.previstaPara?.getTime() !== fact.inicioEm.getTime()) {
                    await MarketingConversion.updateOne({ _id: valid._id, companyId }, { $set: { previstaPara: fact.inicioEm } }, { session })
                    changed = lead
                }
                continue
            }
            // Só agendar ou passar a corresponder cria o marco: reagendar um compromisso antigo não.
            if (!lead || fact.acao === "reagendado" || !recognizes(availability, fact.em)) continue
            const versoes = matchingVersions(versions, { acontecimento: "compromisso", referencia: fact.tipo, em: fact.em })
            if (versoes.length === 0) continue
            const resultado = await registerOccurrence(
                { companyId, lead, acontecimento: "compromisso", referencia: fact.tipo, ocorridaEm: fact.em, previstaPara: fact.inicioEm, caminho: "agenda", appointmentId: appointment._id, versoes },
                context,
                "compromisso_vinculado",
            )
            outcomes.push({ resultado, em: fact.em })
            if (resultado === "registrada") changed = lead
        }
        await finish(Appointment, appointment, token, { $pull: { "marketing.fatos": { _id: { $in: facts.map((fact) => fact._id) } } } }, session)
        return { lead: changed, outcomes }
    })
}

async function findLead(companyId: Types.ObjectId, fact: IAppointmentFact, session?: ClientSession): Promise<ILead | null> {
    if (!fact.leadId) return null
    return (await Lead.findOne({ ...leadOrSurvivor(fact.leadId), companyId }, null, { session }).lean()) as ILead | null
}
