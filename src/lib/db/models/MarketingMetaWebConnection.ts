import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { EncryptedSecret } from "@/lib/crypto/secretBox"
import { ATTENTION_CODES, CHECK_RESULTS, PIXEL_MODES, WEB_CONNECTION_MODES, type AttentionCode, type CheckResult, type PixelMode, type WebConnectionMode } from "@/features/marketing/conversions/destinations/meta-web/constants"

/**
 * Vínculo da empresa com um conjunto de dados da Meta para sites e eventos do CRM (`marketing_meta_web_connections`,
 * ZC-99). A credencial é própria, cifrada e nunca sai do servidor; revogar a apaga. Nasce em simulação; só a ativação
 * explícita passa a transmitir, e só fatos posteriores a ela.
 */
export interface IWebEventMapping {
    /** Nome padrão ou personalizado do evento na Meta. */
    eventoMeta: string
    definitionId: Types.ObjectId
    /** Vigência `[desde, ate)`: o fato usa o mapeamento do instante dele. */
    desde: Date
    ate: Date | null
}

export interface IMarketingMetaWebConnection {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    nome: string
    contaAnuncios: string
    /** Empresa dona do conjunto de dados na Meta. */
    empresaMetaId: string
    datasetId: string
    /** `null` = revogado. */
    credencial: EncryptedSecret | null
    credencialEm: Date
    siteIds: Types.ObjectId[]
    /** Recebe também os fatos do CRM de leads sem site de origem. Sem sites, sempre recebe. */
    semSite: boolean
    /** Quando atendeu cada origem de lead, `[desde, ate)` (`mapping.ts`): o fato segue o alcance do instante dele. */
    alcance: Array<{ chave: string; desde: Date; ate: Date | null }>
    pixel: { modo: PixelMode; pixelId: string | null }
    modo: WebConnectionMode
    ativadaEm: Date | null
    atencao: { codigo: AttentionCode; em: Date } | null
    verificacao: { em: Date; itens: Array<{ chave: string; resultado: CheckResult }>; aprovada: boolean } | null
    ultimoTeste: { em: Date; resultado: "recebido" | "recusado" | "sem_confirmacao" } | null
    mapeamentos: IWebEventMapping[]
    /** Última intenção de envio: põe o envio em disputa com a pausa e a edição na transação. */
    usadaEm: Date | null
    /** Confirmação de ativar pedida na tela e ainda não usada: só o resumo dela. */
    confirmacaoAtivacao: { hash: string; revisao: number; expiraEm: Date } | null
    revisao: number
    createdBy: string
    updatedBy: string
    createdAt: Date
    updatedAt: Date
}

const embedded = (fields: Record<string, unknown>) => new Schema(fields as never, { _id: false })

const connectionSchema = new Schema<IMarketingMetaWebConnection>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        nome: { type: String, required: true },
        contaAnuncios: { type: String, required: true },
        empresaMetaId: { type: String, required: true },
        datasetId: { type: String, required: true },
        credencial: { type: Schema.Types.Mixed, default: null },
        credencialEm: { type: Date, required: true },
        siteIds: { type: [{ type: Schema.Types.ObjectId, ref: "MarketingSite" }], default: [] },
        semSite: { type: Boolean, default: false },
        alcance: { type: [embedded({ chave: { type: String, required: true }, desde: { type: Date, required: true }, ate: { type: Date, default: null } })], default: [] },
        pixel: { type: embedded({ modo: { type: String, enum: PIXEL_MODES, required: true }, pixelId: { type: String, default: null } }), required: true },
        modo: { type: String, enum: WEB_CONNECTION_MODES, required: true },
        ativadaEm: { type: Date, default: null },
        atencao: { type: embedded({ codigo: { type: String, enum: ATTENTION_CODES, required: true }, em: { type: Date, required: true } }), default: null },
        verificacao: {
            type: embedded({ em: { type: Date, required: true }, itens: { type: [embedded({ chave: { type: String, required: true }, resultado: { type: String, enum: CHECK_RESULTS, required: true } })], required: true }, aprovada: { type: Boolean, required: true } }),
            default: null,
        },
        ultimoTeste: { type: embedded({ em: { type: Date, required: true }, resultado: { type: String, enum: ["recebido", "recusado", "sem_confirmacao"], required: true } }), default: null },
        mapeamentos: {
            type: [embedded({ eventoMeta: { type: String, required: true }, definitionId: { type: Schema.Types.ObjectId, ref: "MarketingEventDefinition", required: true }, desde: { type: Date, required: true }, ate: { type: Date, default: null } })],
            default: [],
        },
        usadaEm: { type: Date, default: null },
        confirmacaoAtivacao: { type: embedded({ hash: { type: String, required: true }, revisao: { type: Number, required: true }, expiraEm: { type: Date, required: true } }), default: null },
        revisao: { type: Number, required: true },
        createdBy: { type: String, required: true },
        updatedBy: { type: String, required: true },
        createdAt: { type: Date, required: true },
        updatedAt: { type: Date, required: true },
    },
    { collection: "marketing_meta_web_connections" },
)
// Um vínculo revogado não impede cadastrar os mesmos ativos de novo.
connectionSchema.index({ companyId: 1, datasetId: 1, contaAnuncios: 1 }, { unique: true, partialFilterExpression: { modo: { $in: ["simulacao", "transmissao", "pausado"] } } })
connectionSchema.index({ companyId: 1, modo: 1 })

export const MarketingMetaWebConnection: Model<IMarketingMetaWebConnection> =
    (mongoose.models.MarketingMetaWebConnection as Model<IMarketingMetaWebConnection>) || mongoose.model<IMarketingMetaWebConnection>("MarketingMetaWebConnection", connectionSchema)
