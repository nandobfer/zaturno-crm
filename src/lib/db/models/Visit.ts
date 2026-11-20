import mongoose, { Schema, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import { VISIT_FIELD_TYPES, VISIT_ORIGINS, VISIT_RESULTS, VISIT_STATUSES, type VisitFieldType, type VisitOrigin, type VisitResult, type VisitStatus } from "@/features/visits/constants"

/**
 * Visita presencial (`visits`, issue #51): um documento por visita, inclusive a planejada (compromisso do
 * tipo Visita na Agenda). Check-in com localização e/ou fotos (horário real do aparelho, mesmo enviado depois
 * sem internet), check-out com o resultado, o formulário da empresa (cópia do campo em cada resposta) e a
 * duração. Uma visita em andamento por vendedor (índice único parcial). `data` = dia de Brasília.
 */
export interface IVisitLocation {
    latitude: number
    longitude: number
    precisao: number | null
}

export interface IVisitAnswer {
    campoId: string
    nome: string
    tipo: VisitFieldType
    valor: unknown
}

export interface IVisit {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    filialId: Types.ObjectId | null
    clientId: Types.ObjectId
    leadId: Types.ObjectId | null
    /** Quem faz (ou fará) a visita. */
    vendedorId: Types.ObjectId
    appointmentId: Types.ObjectId | null
    /**
     * Id gerado no aparelho quando o check-in realizou uma visita planejada (o documento já existia): o reenvio
     * da fila e o check-out feito sem internet encontram a visita por ele.
     */
    aliasId: string | null
    origem: VisitOrigin
    status: VisitStatus
    /** `YYYY-MM-DD` (Brasília): do compromisso ou do check-in. */
    data: string
    /** Horário planejado (compromisso), para ordenar e exibir. */
    planejadaInicio: string | null
    planejadaFim: string | null
    checkin: {
        em: Date
        recebidoEm: Date
        offline: boolean
        localizacao: IVisitLocation | null
        fotos: string[]
        distanciaMetros: number | null
        raioMetros: number | null
        foraDoRaio: boolean
        justificativa: string | null
        /** Fora do raio registrado sem internet, sem a justificativa (o aparelho não conhecia o ponto do cliente). */
        justificativaPendente: boolean
        /** O check-in passou a ser a localização do cliente (cliente sem localização). */
        definiuLocalizacaoCliente: boolean
    } | null
    checkout: {
        em: Date
        recebidoEm: Date
        offline: boolean
        resultado: VisitResult
        motivo: { id: string; nome: string; texto: string | null } | null
        proposalId: Types.ObjectId | null
        respostas: IVisitAnswer[]
        fotos: string[]
        duracaoMin: number
        /** Check-out recebido depois do fechamento automático (horário real anterior à meia-noite). */
        aposFechamento: boolean
    } | null
    lembreteEm: Date | null
    fechadaAutomaticamenteEm: Date | null
    criadoPorId: Types.ObjectId
    createdAt?: Date
    updatedAt?: Date
}

const locationSchema = new Schema<IVisitLocation>({ latitude: { type: Number, required: true }, longitude: { type: Number, required: true }, precisao: { type: Number, default: null } }, { _id: false })

const answerSchema = new Schema<IVisitAnswer>(
    { campoId: { type: String, required: true }, nome: { type: String, required: true }, tipo: { type: String, enum: VISIT_FIELD_TYPES, required: true }, valor: { type: Schema.Types.Mixed, default: null } },
    { _id: false },
)

const checkinSchema = new Schema(
    {
        em: { type: Date, required: true },
        recebidoEm: { type: Date, required: true },
        offline: { type: Boolean, default: false },
        localizacao: { type: locationSchema, default: null },
        fotos: { type: [String], default: [] },
        distanciaMetros: { type: Number, default: null },
        raioMetros: { type: Number, default: null },
        foraDoRaio: { type: Boolean, default: false },
        justificativa: { type: String, default: null },
        justificativaPendente: { type: Boolean, default: false },
        definiuLocalizacaoCliente: { type: Boolean, default: false },
    },
    { _id: false },
)

const checkoutSchema = new Schema(
    {
        em: { type: Date, required: true },
        recebidoEm: { type: Date, required: true },
        offline: { type: Boolean, default: false },
        resultado: { type: String, enum: VISIT_RESULTS, required: true },
        motivo: { type: new Schema({ id: String, nome: String, texto: { type: String, default: null } }, { _id: false }), default: null },
        proposalId: { type: Schema.Types.ObjectId, ref: "Proposal", default: null },
        respostas: { type: [answerSchema], default: [] },
        fotos: { type: [String], default: [] },
        duracaoMin: { type: Number, required: true },
        aposFechamento: { type: Boolean, default: false },
    },
    { _id: false },
)

const visitSchema = new Schema<IVisit>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        filialId: { type: Schema.Types.ObjectId, ref: "Branch", default: null },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true },
        leadId: { type: Schema.Types.ObjectId, ref: "Lead", default: null },
        vendedorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        appointmentId: { type: Schema.Types.ObjectId, ref: "Appointment", default: null },
        aliasId: { type: String, default: null },
        origem: { type: String, enum: VISIT_ORIGINS, required: true },
        status: { type: String, enum: VISIT_STATUSES, required: true },
        data: { type: String, required: true },
        planejadaInicio: { type: String, default: null },
        planejadaFim: { type: String, default: null },
        checkin: { type: checkinSchema, default: null },
        checkout: { type: checkoutSchema, default: null },
        lembreteEm: { type: Date, default: null },
        fechadaAutomaticamenteEm: { type: Date, default: null },
        criadoPorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    },
    { collection: "visits", timestamps: true },
)

visitSchema.plugin(auditPlugin)
visitSchema.index({ companyId: 1, vendedorId: 1, status: 1, data: -1 })
visitSchema.index({ companyId: 1, clientId: 1, data: -1 })
visitSchema.index({ companyId: 1, filialId: 1, status: 1, data: -1 })
visitSchema.index({ companyId: 1, appointmentId: 1 }, { partialFilterExpression: { appointmentId: { $type: "objectId" } } })
visitSchema.index({ companyId: 1, aliasId: 1 }, { partialFilterExpression: { aliasId: { $type: "string" } } })
// Rotina: em andamento (lembrete e fechamento) e planejadas vencidas.
visitSchema.index({ companyId: 1, status: 1, data: 1 })
// Uma visita aberta por vez (por vendedor e empresa).
visitSchema.index({ companyId: 1, vendedorId: 1 }, { unique: true, partialFilterExpression: { status: "em_andamento" }, name: "visit_one_open" })

export const Visit: Model<IVisit> = (mongoose.models.Visit as Model<IVisit>) || mongoose.model<IVisit>("Visit", visitSchema)
