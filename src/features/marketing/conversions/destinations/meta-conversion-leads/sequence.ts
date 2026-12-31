import type { ClientSession } from "mongoose"
import { Appointment } from "@/lib/db/models/Appointment"
import { LeadEvent } from "@/lib/db/models/LeadEvent"
import { MarketingConversion, type IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionDelivery, type IMarketingConversionDelivery as Delivery } from "@/lib/db/models/MarketingConversionDelivery"
import type { Impediment } from "../../constants"

type Previous = { ordem: number; em: Date; situacao: string }
export function checkSequence(order: number, at: Date, rows: Previous[], simulate: boolean): Impediment | null {
    if (!simulate && order > 0 && !rows.some(r => r.ordem === 0)) return "estagio_inicial_ausente"
    for (const r of rows) {
        if ((r.ordem === order && r.em <= at) || (r.ordem > order && (r.em < at || r.situacao === "aceito")) || (r.ordem < order && r.em > at)) return "estagio_ordem"
        if (r.ordem < order && r.situacao !== "aceito" && !(simulate && r.situacao === "simulado")) return "estagio_anterior"
    }
    return null
}
export async function sequence(delivery: Delivery, fact: IMarketingConversion, session?: ClientSession) {
    const { companyId, conexaoId, formularioMeta: stage, modo } = delivery
    const { ocorridaEm } = fact
    const leadId = { $in: [fact.leadId, ...fact.leadsOriginais] }
    const pending = { companyId, "marketing.estado": "pendente" } as const
    if (
        (await LeadEvent.exists({ ...pending, leadId, em: { $lte: ocorridaEm } }).session(session ?? null)) ||
        (await Appointment.exists({ ...pending, "marketing.fatos": { $elemMatch: { leadId, em: { $lte: ocorridaEm } } } }).session(session ?? null))
    )
        return "estagio_anterior"
    const rows = await MarketingConversionDelivery.find(
        {
            companyId,
            conexaoId,
            modo,
            _id: { $ne: delivery._id },
            "formularioMeta.receiptId": stage!.receiptId,
            "formularioMeta.datasetId": stage!.datasetId,
            $or: [
                { "formularioMeta.configuracao": stage!.configuracao },
                { "formularioMeta.ordem": 0, situacao: "aceito" },
            ],
            situacao: { $nin: ["cancelado", "substituido"] },
        },
        null,
        { session },
    ).lean<Delivery[]>()
    const facts = await MarketingConversion.find({ companyId, _id: { $in: rows.map((r) => r.conversionId) } }, "ocorridaEm vigente revisao", { session }).lean()
    return checkSequence(
        stage!.ordem,
        ocorridaEm,
        rows.flatMap((r) => {
            const other = facts.find((f) => String(f._id) === String(r.conversionId))
            return other && ((other.vigente && other.revisao === r.revisao) || ["incerto", "aceito"].includes(r.situacao))
                ? [{ ordem: r.formularioMeta!.ordem, em: other.ocorridaEm, situacao: r.situacao }]
                : []
        }),
        modo === "simulacao",
    )
}
