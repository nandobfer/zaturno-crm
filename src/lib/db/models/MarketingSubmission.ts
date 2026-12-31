import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { EncryptedSecret } from "@/lib/crypto/secretBox"
import { queueMarkerSchema, type QueueMarker } from "@/features/marketing/conversions/marker"
import {
    ATTRIBUTION_STATES,
    PENDING_REASONS,
    SUBMISSION_CHANNELS,
    SUBMISSION_STATES,
    SUBMISSION_STEPS,
    type AttributionState,
    type PendingReason,
    type SubmissionChannel,
    type SubmissionState,
    type SubmissionStep,
} from "@/features/marketing/sites/constants"

/**
 * Envio de formulário recebido (`marketing_submissions`, ZC-94): identidade única por site e progresso retomável. Os
 * campos e a origem ficam cifrados e só enquanto o processamento precisa deles; depois sobra o registro mínimo que
 * impede duplicar, até `expiraEm`.
 */
export interface IMarketingSubmission {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    siteId: Types.ObjectId
    formId: Types.ObjectId
    identificador: string
    canal: SubmissionChannel
    conteudoHash: string
    /** Impressão do celular, para a eliminação alcançar o envio ainda sem contato. */
    telefoneHash: string | null
    estado: SubmissionState
    etapa: SubmissionStep
    pendencia: PendingReason | null
    dados: EncryptedSecret | null
    atribuicao: { estado: AttributionState; dados: EncryptedSecret | null; manifestacaoId: string | null }
    /** Contato escolhido por uma pessoa ao resolver a pendência. */
    contatoEscolhidoId: Types.ObjectId | null
    contactId: Types.ObjectId | null
    filialId: Types.ObjectId | null
    leadId: Types.ObjectId | null
    criado: boolean
    tentativas: number
    proximaEm: Date
    token: string | null
    reservadaAte: Date | null
    recebidaEm: Date
    /** Quando o site aceitou o formulário; `null` = vale o recebimento (ZC-99). */
    ocorridaEm?: Date | null
    /** Fila do fato "Formulário enviado" (ZC-99), gravada ao concluir. Envios anteriores não a têm. */
    marketing?: QueueMarker | null
    /** Primeiro resultado comercial gravado (base da telemetria). */
    resultadoEm: Date | null
    concluidaEm: Date | null
    dadosVencemEm: Date
    expiraEm: Date
}

const submissionSchema = new Schema<IMarketingSubmission>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        siteId: { type: Schema.Types.ObjectId, ref: "MarketingSite", required: true },
        formId: { type: Schema.Types.ObjectId, ref: "MarketingForm", required: true },
        identificador: { type: String, required: true },
        canal: { type: String, enum: SUBMISSION_CHANNELS, required: true },
        conteudoHash: { type: String, required: true },
        telefoneHash: { type: String, default: null },
        estado: { type: String, enum: SUBMISSION_STATES, required: true },
        etapa: { type: String, enum: SUBMISSION_STEPS, required: true },
        pendencia: { type: String, enum: [...PENDING_REASONS, null], default: null },
        dados: { type: Schema.Types.Mixed, default: null },
        atribuicao: {
            type: new Schema({ estado: { type: String, enum: ATTRIBUTION_STATES, required: true }, dados: { type: Schema.Types.Mixed, default: null }, manifestacaoId: { type: String, default: null } }, { _id: false }),
            required: true,
        },
        contatoEscolhidoId: { type: Schema.Types.ObjectId, ref: "Contact", default: null },
        contactId: { type: Schema.Types.ObjectId, ref: "Contact", default: null },
        filialId: { type: Schema.Types.ObjectId, ref: "Branch", default: null },
        leadId: { type: Schema.Types.ObjectId, ref: "Lead", default: null },
        criado: { type: Boolean, default: false },
        tentativas: { type: Number, default: 0 },
        proximaEm: { type: Date, required: true },
        token: { type: String, default: null },
        reservadaAte: { type: Date, default: null },
        recebidaEm: { type: Date, required: true },
        ocorridaEm: { type: Date, default: null },
        marketing: { type: queueMarkerSchema, default: null },
        resultadoEm: { type: Date, default: null },
        concluidaEm: { type: Date, default: null },
        dadosVencemEm: { type: Date, required: true },
        expiraEm: { type: Date, required: true },
    },
    { collection: "marketing_submissions" },
)
submissionSchema.index({ companyId: 1, siteId: 1, identificador: 1 }, { unique: true })
submissionSchema.index({ companyId: 1, estado: 1, formId: 1, recebidaEm: -1 })
submissionSchema.index({ companyId: 1, contactId: 1 })
submissionSchema.index({ companyId: 1, telefoneHash: 1 })
// Rotina: retomadas e vencimentos de todas as empresas.
submissionSchema.index({ estado: 1, proximaEm: 1 })
submissionSchema.index({ dadosVencemEm: 1 }, { partialFilterExpression: { estado: "pendente" } })
submissionSchema.index({ "marketing.proximaEm": 1 }, { partialFilterExpression: { "marketing.estado": "pendente" } })
submissionSchema.index({ expiraEm: 1 }, { expireAfterSeconds: 0 })

export const MarketingSubmission: Model<IMarketingSubmission> =
    (mongoose.models.MarketingSubmission as Model<IMarketingSubmission>) || mongoose.model<IMarketingSubmission>("MarketingSubmission", submissionSchema)
