import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { EncryptedSecret } from "@/lib/crypto/secretBox"
import { CONNECTION_STATUSES, type ConnectionStatus } from "@/features/marketing/google-ads/constants"

/**
 * Conexão da empresa com o Google Ads (`marketing_google_connections`, ZC-98). Os tokens ficam cifrados e nunca saem em
 * resposta, log, auditoria ou ferramenta. Contas e ações são citadas fora do servidor só pelo `_id` interno.
 */
export interface IGoogleAccount {
    _id: Types.ObjectId
    /** Conta anunciante ou gerenciadora, só dígitos. */
    contaId: string
    nome: string
    gerenciadora: boolean
    teste: boolean
    /** Conta pela qual a credencial chega até aqui. */
    loginId: string
    /** Dona das ações de conversão: a própria conta ou a gerenciadora que as administra. */
    conversaoContaId: string | null
    autoTagging: boolean
    termosAceitos: boolean
    eclAtivo: boolean
    selecionada: boolean
}

export interface IGoogleAction {
    _id: Types.ObjectId
    acaoId: string
    /** Conta proprietária da ação. */
    contaId: string
    loginId: string
    nome: string
    janelaDias: number
    umaPorClique: boolean
    primaria: boolean
}

export interface IMarketingGoogleConnection {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    rotulo: string
    situacao: ConnectionStatus
    /** Impressão da conta Google: a concessão é uma só por conta e aplicativo, mesmo em empresas diferentes. */
    titularHash: string | null
    refreshToken: EncryptedSecret | null
    accessToken: EncryptedSecret | null
    accessVenceEm: Date | null
    /** Uma renovação por vez. */
    renovandoAte: Date | null
    contas: IGoogleAccount[]
    acoes: IGoogleAction[]
    atualizadaEm: Date | null
    versao: number
    /** Sobe quando uma ativação confirma os dados desta conexão: disputa com a leitura das contas. */
    usos: number
    createdBy: string
    createdAt: Date
    updatedBy: string
    updatedAt: Date
}

const accountSchema = new Schema<IGoogleAccount>({
    contaId: { type: String, required: true },
    nome: { type: String, default: "" },
    gerenciadora: { type: Boolean, default: false },
    teste: { type: Boolean, default: false },
    loginId: { type: String, required: true },
    conversaoContaId: { type: String, default: null },
    autoTagging: { type: Boolean, default: false },
    termosAceitos: { type: Boolean, default: false },
    eclAtivo: { type: Boolean, default: false },
    selecionada: { type: Boolean, default: false },
})

const actionSchema = new Schema<IGoogleAction>({
    acaoId: { type: String, required: true },
    contaId: { type: String, required: true },
    loginId: { type: String, required: true },
    nome: { type: String, default: "" },
    janelaDias: { type: Number, required: true },
    umaPorClique: { type: Boolean, default: false },
    primaria: { type: Boolean, default: false },
})

const connectionSchema = new Schema<IMarketingGoogleConnection>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        rotulo: { type: String, required: true },
        situacao: { type: String, enum: CONNECTION_STATUSES, required: true },
        titularHash: { type: String, default: null },
        refreshToken: { type: Schema.Types.Mixed, default: null },
        accessToken: { type: Schema.Types.Mixed, default: null },
        accessVenceEm: { type: Date, default: null },
        renovandoAte: { type: Date, default: null },
        contas: { type: [accountSchema], default: [] },
        acoes: { type: [actionSchema], default: [] },
        atualizadaEm: { type: Date, default: null },
        versao: { type: Number, required: true },
        usos: { type: Number, default: 0 },
        createdBy: { type: String, required: true },
        createdAt: { type: Date, required: true },
        updatedBy: { type: String, required: true },
        updatedAt: { type: Date, required: true },
    },
    { collection: "marketing_google_connections" },
)
connectionSchema.index({ companyId: 1, titularHash: 1 }, { unique: true, partialFilterExpression: { titularHash: { $type: "string" } } })

export const MarketingGoogleConnection: Model<IMarketingGoogleConnection> =
    (mongoose.models.MarketingGoogleConnection as Model<IMarketingGoogleConnection>) || mongoose.model<IMarketingGoogleConnection>("MarketingGoogleConnection", connectionSchema)
