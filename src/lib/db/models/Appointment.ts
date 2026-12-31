import mongoose, { Schema, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import { queueMarkerFields, type QueueMarker } from "@/features/marketing/conversions/marker"
import { APPOINTMENT_STATUSES, type AppointmentStatus } from "@/features/agenda/constants"

/**
 * Compromisso da Agenda (`appointments`, issue #89): tipo (fixo — `reuniao`, `ligacao`, `visita` —
 * ou o id de um tipo da empresa), cliente, dia, início e fim (horas de Brasília) e observações.
 * `inicioEm`/`fimEm` são os instantes UTC (ordem, período e "próximo compromisso").
 */
export interface IAppointmentHistoryEntry {
    tipo: "criado" | "repassado" | "reagendado" | "editado" | "cancelado"
    em: Date
    porId: Types.ObjectId
    porNome: string
    deNome?: string | null
    paraNome?: string | null
    /** Reagendamento: "23/10 14:00" → "24/10 09:00". */
    antes?: string | null
    depois?: string | null
    motivo?: string | null
}

/**
 * Fato do compromisso para as conversões do Marketing (ZC-95): retrato de tipo, vínculo e horário logo depois da
 * mudança. Vários podem se acumular até a rotina passar; nenhum substitui o anterior.
 */
export interface IAppointmentFact {
    _id: Types.ObjectId
    acao: "agendado" | "alterado" | "reagendado" | "cancelado"
    em: Date
    tipo: string
    leadId: Types.ObjectId | null
    inicioEm: Date
}

export interface IAppointmentMarketing extends QueueMarker {
    /**
     * Quando o compromisso passou a ter o tipo e o lead atuais: a data do marco. Continua depois que a fila esvazia.
     * `null` = eliminado, vencido ou sem lead: o marco não pode ser refeito. Ausente = compromisso anterior às conversões.
     */
    validoEm?: Date | null
    fatos: IAppointmentFact[]
}

export interface IAppointment {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    filialId: Types.ObjectId | null
    clientId: Types.ObjectId
    leadId: Types.ObjectId | null
    /** Tipo fixo ou id (string) do tipo da empresa. */
    tipo: string
    /** `YYYY-MM-DD` (Brasília). */
    data: string
    /** `HH:mm` (Brasília). */
    inicio: string
    fim: string
    inicioEm: Date
    fimEm: Date
    observacoes: string
    responsavelId: Types.ObjectId
    status: AppointmentStatus
    motivoCancelamento: string | null
    criadoPorId: Types.ObjectId
    historico: IAppointmentHistoryEntry[]
    marketing?: IAppointmentMarketing | null
    createdAt?: Date
    updatedAt?: Date
}

const historySchema = new Schema<IAppointmentHistoryEntry>(
    {
        tipo: { type: String, enum: ["criado", "repassado", "reagendado", "editado", "cancelado"], required: true },
        em: { type: Date, required: true },
        porId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        porNome: { type: String, required: true },
        deNome: { type: String, default: null },
        paraNome: { type: String, default: null },
        antes: { type: String, default: null },
        depois: { type: String, default: null },
        motivo: { type: String, default: null },
    },
    { _id: false },
)

const factSchema = new Schema<IAppointmentFact>({
    acao: { type: String, enum: ["agendado", "alterado", "reagendado", "cancelado"], required: true },
    em: { type: Date, required: true },
    tipo: { type: String, required: true },
    leadId: { type: Schema.Types.ObjectId, ref: "Lead", default: null },
    inicioEm: { type: Date, required: true },
})

const appointmentSchema = new Schema<IAppointment>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        filialId: { type: Schema.Types.ObjectId, ref: "Branch", default: null },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true },
        leadId: { type: Schema.Types.ObjectId, ref: "Lead", default: null },
        tipo: { type: String, required: true },
        data: { type: String, required: true },
        inicio: { type: String, required: true },
        fim: { type: String, required: true },
        inicioEm: { type: Date, required: true },
        fimEm: { type: Date, required: true },
        observacoes: { type: String, default: "", maxlength: 1000 },
        responsavelId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        status: { type: String, enum: APPOINTMENT_STATUSES, default: "agendado" },
        motivoCancelamento: { type: String, default: null },
        criadoPorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        historico: { type: [historySchema], default: [] },
        marketing: { type: new Schema<IAppointmentMarketing>({ ...queueMarkerFields, validoEm: { type: Date }, fatos: { type: [factSchema], default: [] } }, { _id: false }), default: undefined },
    },
    { collection: "appointments" },
)

appointmentSchema.plugin(auditPlugin)
appointmentSchema.index({ companyId: 1, responsavelId: 1, status: 1, inicioEm: 1 })
appointmentSchema.index({ companyId: 1, clientId: 1, status: 1, inicioEm: 1 })
appointmentSchema.index({ companyId: 1, filialId: 1, status: 1, inicioEm: 1 })
// Fila das conversões do Marketing (ZC-95): a rotina procura as pendências de todas as empresas.
appointmentSchema.index({ "marketing.proximaEm": 1 }, { partialFilterExpression: { "marketing.estado": "pendente" } })
/** Limpeza do marco pelo prazo da jornada. */
appointmentSchema.index({ "marketing.validoEm": 1 }, { partialFilterExpression: { "marketing.validoEm": { $type: "date" } } })

export const Appointment: Model<IAppointment> = (mongoose.models.Appointment as Model<IAppointment>) || mongoose.model<IAppointment>("Appointment", appointmentSchema)
