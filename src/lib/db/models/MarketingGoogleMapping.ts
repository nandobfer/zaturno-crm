import mongoose, { Schema, type Model, type Types } from "mongoose"
import { MAPPING_MODES, MAPPING_PROBLEMS, ORIGIN_KINDS, type MappingMode, type MappingProblem, type OriginKind } from "@/features/marketing/google-ads/constants"

/**
 * Vínculo de um evento comercial com uma ação do Google Ads (`marketing_google_mappings`, ZC-98). `vigencias` guarda a
 * configuração de cada período: vale a do instante do acontecimento. `configuracao` só sobe quando o destino muda, e é
 * ela que a validação externa e a ativação confirmam.
 */
export interface IGoogleOrigin {
    tipo: OriginKind
    siteId: Types.ObjectId | null
    formId: Types.ObjectId | null
}

export interface IGoogleTarget {
    eventoId: Types.ObjectId
    origem: IGoogleOrigin
    conexaoId: Types.ObjectId
    contaId: string
    loginId: string
    acaoId: string
    ecl: boolean
}

export interface IGoogleMappingPeriod extends IGoogleTarget {
    configuracao: number
    modo: MappingMode
    ativo: boolean
    inicio: Date
    fim: Date | null
}

export interface IMarketingGoogleMapping extends IGoogleTarget {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    contaNome: string
    acaoNome: string
    janelaDias: number
    umaPorClique: boolean
    primaria: boolean
    modo: MappingMode
    pausado: boolean
    configuracao: number
    /** Última configuração que o Google validou sem erro. */
    validada: { configuracao: number; em: Date } | null
    /** Quem responde pelo envio automático: a permissão dela é conferida em cada execução. */
    ativadoPor: string | null
    ativadoEm: Date | null
    problema: MappingProblem | null
    vigencias: IGoogleMappingPeriod[]
    versao: number
    createdBy: string
    createdAt: Date
    updatedBy: string
    updatedAt: Date
}

const targetFields = {
    eventoId: { type: Schema.Types.ObjectId, ref: "MarketingEventDefinition", required: true },
    origem: {
        type: new Schema<IGoogleOrigin>({ tipo: { type: String, enum: ORIGIN_KINDS, required: true }, siteId: { type: Schema.Types.ObjectId, ref: "MarketingSite", default: null }, formId: { type: Schema.Types.ObjectId, ref: "MarketingForm", default: null } }, { _id: false }),
        required: true,
    },
    conexaoId: { type: Schema.Types.ObjectId, ref: "MarketingGoogleConnection", required: true },
    contaId: { type: String, required: true },
    loginId: { type: String, required: true },
    acaoId: { type: String, required: true },
    ecl: { type: Boolean, default: false },
} as const

const periodSchema = new Schema<IGoogleMappingPeriod>(
    { ...targetFields, configuracao: { type: Number, required: true }, modo: { type: String, enum: MAPPING_MODES, required: true }, ativo: { type: Boolean, required: true }, inicio: { type: Date, required: true }, fim: { type: Date, default: null } },
    { _id: false },
)

const mappingSchema = new Schema<IMarketingGoogleMapping>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        ...targetFields,
        contaNome: { type: String, default: "" },
        acaoNome: { type: String, default: "" },
        janelaDias: { type: Number, required: true },
        umaPorClique: { type: Boolean, default: false },
        primaria: { type: Boolean, default: false },
        modo: { type: String, enum: MAPPING_MODES, required: true },
        pausado: { type: Boolean, default: false },
        configuracao: { type: Number, required: true },
        validada: { type: new Schema({ configuracao: { type: Number, required: true }, em: { type: Date, required: true } }, { _id: false }), default: null },
        ativadoPor: { type: String, default: null },
        ativadoEm: { type: Date, default: null },
        problema: { type: String, enum: [...MAPPING_PROBLEMS, null], default: null },
        vigencias: { type: [periodSchema], default: [] },
        versao: { type: Number, required: true },
        createdBy: { type: String, required: true },
        createdAt: { type: Date, required: true },
        updatedBy: { type: String, required: true },
        updatedAt: { type: Date, required: true },
    },
    { collection: "marketing_google_mappings" },
)
// Dois cadastros simultâneos do mesmo evento, origem e ação: só um entra.
mappingSchema.index({ companyId: 1, eventoId: 1, contaId: 1, acaoId: 1, "origem.tipo": 1, "origem.siteId": 1, "origem.formId": 1 }, { unique: true })
mappingSchema.index({ companyId: 1, conexaoId: 1 })

export const MarketingGoogleMapping: Model<IMarketingGoogleMapping> =
    (mongoose.models.MarketingGoogleMapping as Model<IMarketingGoogleMapping>) || mongoose.model<IMarketingGoogleMapping>("MarketingGoogleMapping", mappingSchema)
