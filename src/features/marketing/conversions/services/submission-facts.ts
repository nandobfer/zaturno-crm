import { inTransaction } from "@/lib/db/transaction"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { MarketingConversion, type IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingSubmission, type IMarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { leadOrSurvivor } from "@/features/funnel/utils/absorbed-lead"
import { wakeMetaDeliveries } from "../destinations/meta-whatsapp/enqueue"
import { matchingVersions } from "../utils/event-matching"
import { formReference, siteReference } from "../utils/form-reference"
import { occurrenceIdentity } from "../utils/occurrence-identity"
import { recognizes } from "./availability"
import { loadVersions, type FactsContext, type FactsResult } from "./lead-facts"
import { correctOccurrenceTime, registerOccurrence } from "./occurrence-service"
import { finish, readHeld } from "./queue"

/** Quando o site aceitou o formulário. */
export const submissionTime = ({ ocorridaEm, recebidaEm }: Pick<IMarketingSubmission, "ocorridaEm" | "recebidaEm">) => ocorridaEm ?? recebidaEm

/**
 * Envio de formulário como fato próprio (ZC-99): um por envio, mesmo quando ele reaproveita um lead aberto. O marcador
 * nasce na conclusão do envio e volta quando a origem chega depois: aí a ocorrência já existe, e só os destinos são
 * avaliados de novo.
 */
export function processSubmissionFact(claimed: IMarketingSubmission, token: string, { availability, policy, now }: FactsContext): Promise<FactsResult> {
    return inTransaction(async (session): Promise<FactsResult> => {
        const submission = await readHeld(MarketingSubmission, claimed, token, session)
        const { companyId } = submission
        const lead = submission.leadId ? ((await Lead.findOne({ ...leadOrSurvivor(submission.leadId), companyId }, null, { session }).lean()) as ILead | null) : null
        const em = submissionTime(submission)
        const outcomes: FactsResult["outcomes"] = []
        if (lead && recognizes(availability, em)) {
            const versions = await loadVersions(companyId, ["submissao_site"], session)
            const versoes = [formReference(submission.formId), siteReference(submission.siteId)].flatMap((referencia) => matchingVersions(versions, { acontecimento: "submissao_site", referencia, em }))
            if (versoes.length > 0) {
                const resultado = await registerOccurrence({ companyId, lead, acontecimento: "submissao_site", referencia: formReference(submission.formId), ocorridaEm: em, caminho: "formulario", versoes, submissaoId: submission._id }, { policy, now, session })
                // O mesmo envio relido não é fato repetido na telemetria: é a origem que chegou depois.
                if (resultado === "duplicada") {
                    const known = (await MarketingConversion.findOne({ companyId, identidade: occurrenceIdentity({ acontecimento: "submissao_site", leadId: lead._id, submissaoId: submission._id }) }, "ocorridaEm revisao", { session }).lean()) as Pick<IMarketingConversion, "_id" | "ocorridaEm" | "revisao"> | null
                    if (known && known.ocorridaEm.getTime() !== em.getTime()) await correctOccurrenceTime(companyId, known, em, session)
                    if (known) await wakeMetaDeliveries(companyId, [known._id], now, session)
                } else outcomes.push({ resultado, em })
            }
        }
        await finish(MarketingSubmission, submission, token, {}, session)
        return { lead: outcomes.some((item) => item.resultado === "registrada") ? lead : null, outcomes }
    })
}
