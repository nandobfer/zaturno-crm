import type { ILead } from "@/lib/db/models/Lead"
import { MarketingMetaConversionLeadsConnection as Connections } from "@/lib/db/models/MarketingMetaConversionLeadsConnection"
import { MarketingEventVersion, type IMarketingEventVersion } from "@/lib/db/models/MarketingEventVersion"
import { matchingVersions } from "../../utils/event-matching"
import { registerOccurrence, type OccurrenceContext } from "../../services/occurrence-service"
import type { Types } from "mongoose"
import type { IMarketingMetaForm } from "@/lib/db/models/MarketingMetaForm"
// Nova submissão em oportunidade existente: uma identidade por recebimento, só para este destino.
export async function registerReuse(lead: ILead, id: Types.ObjectId, em: Date, form: IMarketingMetaForm, context: OccurrenceContext) {
    const { companyId } = lead
    if (
        !(await Connections.exists({
            companyId,
            formularios: String(form._id),
            inicio: { $lte: em },
            $or: [{ modo: "simulacao" }, { modo: "transmissao", ativadaEm: { $lte: em } }],
        }).session(context.session ?? null))
    )
        return
    const versions = await MarketingEventVersion.find({ companyId, acontecimento: "criacao_lead", ativo: true }, null, { session: context.session }).lean<
        IMarketingEventVersion[]
    >()
    const versoes = matchingVersions(versions, { acontecimento: "criacao_lead", referencia: null, em })
    if (versoes.length)
        await registerOccurrence({ companyId, lead, acontecimento: "criacao_lead", referencia: `meta-lead:${id}`, ocorridaEm: em, caminho: "meta_lead_ads", versoes }, context)
}
