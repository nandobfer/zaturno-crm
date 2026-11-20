import { Types } from "mongoose"
import type { IAppointment } from "@/lib/db/models/Appointment"
import { Visit, type IVisit } from "@/lib/db/models/Visit"
import { loggerFor } from "@/lib/logger"
import { brasiliaDay } from "@/features/offers/constants"
import type { VisitStatus } from "../constants"
import { publishVisitChanged } from "./events"

/**
 * Visita planejada (issue #51): um compromisso do tipo Visita na Agenda tem uma visita `planejada` ligada.
 * Reagendar, repassar ou editar acompanha (volta a `planejada` se estava "Não realizada"); cancelar o
 * compromisso ou trocar o tipo cancela a visita planejada. Visita já com check-in não muda. Nunca derruba a
 * ação da Agenda: falha vai para o log.
 */

const OPEN_PLANNED: VisitStatus[] = ["planejada", "nao_realizada"]

export async function syncPlannedVisit(companyId: string, appointment: IAppointment, now: Date = new Date()): Promise<void> {
    try {
        const linked = (await Visit.findOne({ companyId: new Types.ObjectId(companyId), appointmentId: appointment._id }).lean()) as IVisit | null
        const isVisit = appointment.tipo === "visita" && appointment.status === "agendado"
        if (!isVisit) {
            if (!linked || !OPEN_PLANNED.includes(linked.status)) return
            await Visit.updateOne({ _id: linked._id, status: { $in: OPEN_PLANNED } }, { $set: { status: "cancelada" } })
            await publishVisitChanged(companyId, linked)
            return
        }
        const planned = {
            filialId: appointment.filialId ?? null,
            clientId: appointment.clientId,
            leadId: appointment.leadId ?? null,
            vendedorId: appointment.responsavelId,
            data: appointment.data,
            planejadaInicio: appointment.inicio,
            planejadaFim: appointment.fim,
        }
        if (!linked) {
            const created = await Visit.create({ companyId, appointmentId: appointment._id, origem: "agenda", status: "planejada", criadoPorId: appointment.criadoPorId, ...planned })
            await publishVisitChanged(companyId, created)
            return
        }
        if (!OPEN_PLANNED.includes(linked.status) && linked.status !== "cancelada") return
        // Reagendada para hoje ou depois volta a "Planejada"; o dia passado continua "Não realizada".
        const status: VisitStatus = appointment.data >= brasiliaDay(now) ? "planejada" : linked.status === "cancelada" ? "nao_realizada" : linked.status
        await Visit.updateOne({ _id: linked._id, status: { $in: [...OPEN_PLANNED, "cancelada"] } }, { $set: { ...planned, status } })
        await publishVisitChanged(companyId, { ...linked, ...planned }, [String(linked.vendedorId)])
    } catch (error) {
        loggerFor({ companyId }).error({ err: error, appointmentId: String(appointment._id) }, "[visitas] Falha ao sincronizar a visita planejada")
    }
}
