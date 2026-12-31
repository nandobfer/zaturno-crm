import mongoose, { Schema, type Model, type Types } from "mongoose"
import { CONSENT_PURPOSES, type ConsentPurpose } from "@/features/marketing/constants"
import { DISTRIBUTIONS, FALLBACK_DISTRIBUTIONS, type Distribution, type FallbackDistribution } from "@/features/marketing/meta-lead-ads/constants"
import { auditPlugin } from "../plugins/audit.plugin"

/**
 * Formulário instantâneo autorizado pela empresa (`marketing_meta_forms`, ZC-96): a estrutura lida da Meta e a
 * configuração. A configuração guarda o tipo de cada pergunta e o texto de cada caixa quando foi salva: se a Meta mudar
 * um deles, o processamento para até alguém revisar.
 */
export interface IMetaFormQuestion {
    chave: string
    rotulo: string
    tipo: string
    opcoes: Array<{ chave: string; valor: string }>
}

/** Caixa de autorização do formulário (`custom_disclaimer`), com o texto que a pessoa leu na Meta. */
export interface IMetaFormDisclaimer {
    chave: string
    texto: string
    /** Caixa que já vem marcada não prova manifestação. */
    premarcada: boolean
}

export interface IMetaFormConfig {
    versao: number
    campos: Array<{ pergunta: string; tipo: string; destino: string }>
    autorizacoes: Array<{ aviso: string; texto: string; finalidade: ConsentPurpose; textoVersao: number }>
    coluna: string
    filialId: Types.ObjectId | null
    distribuicao: Distribution
    /** Só com `carteira`: quando o cliente não tem vendedor disponível. */
    alternativa: FallbackDistribution | null
    vendedorId: Types.ObjectId | null
    rodizio: Types.ObjectId[]
}

export interface IMarketingMetaForm {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    pageId: string
    formId: string
    nome: string
    /** Situação do formulário na Meta (ex.: ACTIVE, ARCHIVED). */
    situacaoMeta: string
    perguntas: IMetaFormQuestion[]
    avisos: IMetaFormDisclaimer[]
    sincronizadoEm: Date
    configuracao: IMetaFormConfig | null
    ativo: boolean
    /** Submissões anteriores a esta data não são importadas. */
    ativadoEm: Date | null
    /** Próxima posição do rodízio; só avança com uma distribuição efetiva. */
    posicaoRodizio: number
    /** Sobe a cada alteração feita por alguém (protege a edição concorrente). */
    versao: number
    createdAt?: Date
    updatedAt?: Date
}

const configSchema = new Schema<IMetaFormConfig>(
    {
        versao: { type: Number, required: true },
        campos: { type: [new Schema({ pergunta: { type: String, required: true }, tipo: { type: String, default: "" }, destino: { type: String, required: true } }, { _id: false })], default: [] },
        autorizacoes: {
            type: [new Schema({ aviso: { type: String, required: true }, texto: { type: String, default: "" }, finalidade: { type: String, enum: CONSENT_PURPOSES, required: true }, textoVersao: { type: Number, required: true } }, { _id: false })],
            default: [],
        },
        coluna: { type: String, required: true },
        filialId: { type: Schema.Types.ObjectId, ref: "Branch", default: null },
        distribuicao: { type: String, enum: DISTRIBUTIONS, required: true },
        alternativa: { type: String, enum: [...FALLBACK_DISTRIBUTIONS, null], default: null },
        vendedorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
        rodizio: { type: [{ type: Schema.Types.ObjectId, ref: "User" }], default: [] },
    },
    { _id: false },
)

const formSchema = new Schema<IMarketingMetaForm>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        pageId: { type: String, required: true },
        formId: { type: String, required: true },
        nome: { type: String, required: true },
        situacaoMeta: { type: String, default: "" },
        perguntas: {
            type: [
                new Schema(
                    {
                        chave: { type: String, required: true },
                        rotulo: { type: String, default: "" },
                        tipo: { type: String, default: "" },
                        opcoes: { type: [new Schema({ chave: { type: String, default: "" }, valor: { type: String, default: "" } }, { _id: false })], default: [] },
                    },
                    { _id: false },
                ),
            ],
            default: [],
        },
        avisos: { type: [new Schema({ chave: { type: String, required: true }, texto: { type: String, default: "" }, premarcada: { type: Boolean, default: false } }, { _id: false })], default: [] },
        sincronizadoEm: { type: Date, required: true },
        configuracao: { type: configSchema, default: null },
        ativo: { type: Boolean, default: false },
        ativadoEm: { type: Date, default: null },
        posicaoRodizio: { type: Number, default: 0 },
        versao: { type: Number, default: 0 },
    },
    { collection: "marketing_meta_forms" },
)
formSchema.plugin(auditPlugin)
formSchema.index({ companyId: 1, pageId: 1, formId: 1 }, { unique: true })

export const MarketingMetaForm: Model<IMarketingMetaForm> =
    (mongoose.models.MarketingMetaForm as Model<IMarketingMetaForm>) || mongoose.model<IMarketingMetaForm>("MarketingMetaForm", formSchema)
