import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Guias de primeiros passos (ZC-24), recurso GLOBAL da plataforma (integração "Guias"): um guia por padrão de rota
 * (`/{empresa}/dashboard`), com o rascunho no servidor (a IA e o MCP editam o rascunho e publicam) e as versões
 * imutáveis em `guide_versions`. `versaoAtiva` é a exibida (selo "Vigente"); "Tornar ativa" reativa uma versão do
 * histórico sem criar outra. `rev` é a revisão otimista: toda mutação manda a `rev` que leu e a corrida recebe 409.
 *
 * O índice único parcial de `rota` (só os não arquivados) garante um guia por rota — e, portanto, nunca dois ativos.
 */
export interface IGuideMissingTarget {
    alvo: string
    versao: number
    ultimaVez: Date
    vezes: number
}

export interface IGuide {
    _id: Types.ObjectId
    rota: string
    ativo: boolean
    arquivado: boolean
    versaoAtiva: number | null
    ultimaVersao: number
    rascunho: unknown | null
    rascunhoPor: string | null
    rascunhoEm: Date | null
    rev: number
    alvosAusentes: IGuideMissingTarget[]
    fabrica?: string
    criadoPor: string
    createdAt: Date
    updatedAt: Date
}

const missingSchema = new Schema<IGuideMissingTarget>(
    { alvo: { type: String, required: true }, versao: { type: Number, required: true }, ultimaVez: { type: Date, required: true }, vezes: { type: Number, default: 1 } },
    { _id: false },
)

const guideSchema = new Schema<IGuide>(
    {
        rota: { type: String, required: true, immutable: true },
        ativo: { type: Boolean, default: false },
        arquivado: { type: Boolean, default: false },
        versaoAtiva: { type: Number, default: null },
        ultimaVersao: { type: Number, default: 0 },
        rascunho: { type: Schema.Types.Mixed, default: null },
        rascunhoPor: { type: String, default: null },
        rascunhoEm: { type: Date, default: null },
        rev: { type: Number, default: 0 },
        alvosAusentes: { type: [missingSchema], default: [] },
        fabrica: { type: String },
        criadoPor: { type: String, required: true },
    },
    { collection: "guides", timestamps: true, minimize: false },
)
guideSchema.index({ rota: 1 }, { unique: true, partialFilterExpression: { arquivado: false } })
guideSchema.index({ fabrica: 1 }, { unique: true, sparse: true })

export const Guide: Model<IGuide> = (mongoose.models.Guide as Model<IGuide>) || mongoose.model<IGuide>("Guide", guideSchema)

/** Versão publicada de um guia: imutável; o índice único `{ guideId, versao }` resolve a publicação concorrente. */
export interface IGuideVersion {
    guideId: Types.ObjectId
    versao: number
    conteudo: unknown
    notas: string
    reexibir: boolean
    publicadoPor: string
    publicadoEm: Date
}

const guideVersionSchema = new Schema<IGuideVersion>(
    {
        guideId: { type: Schema.Types.ObjectId, ref: "Guide", required: true, immutable: true },
        versao: { type: Number, required: true, immutable: true },
        conteudo: { type: Schema.Types.Mixed, required: true, immutable: true },
        notas: { type: String, default: "", immutable: true },
        reexibir: { type: Boolean, default: false, immutable: true },
        publicadoPor: { type: String, required: true, immutable: true },
        publicadoEm: { type: Date, required: true, immutable: true },
    },
    { collection: "guide_versions", versionKey: false, minimize: false },
)
guideVersionSchema.index({ guideId: 1, versao: 1 }, { unique: true })

export const GuideVersion: Model<IGuideVersion> = (mongoose.models.GuideVersion as Model<IGuideVersion>) || mongoose.model<IGuideVersion>("GuideVersion", guideVersionSchema)

/** "Já viu" por pessoa e por guia (vale em qualquer navegador, dispositivo e empresa), com a maior versão vista. */
export interface IGuideView {
    userId: string
    guideId: Types.ObjectId
    versaoVista: number
    primeiraVez: Date
    ultimaVez: Date
}

const guideViewSchema = new Schema<IGuideView>(
    {
        userId: { type: String, required: true },
        guideId: { type: Schema.Types.ObjectId, ref: "Guide", required: true },
        versaoVista: { type: Number, required: true },
        primeiraVez: { type: Date, required: true },
        ultimaVez: { type: Date, required: true },
    },
    { collection: "guide_views", versionKey: false },
)
guideViewSchema.index({ userId: 1, guideId: 1 }, { unique: true })

export const GuideView: Model<IGuideView> = (mongoose.models.GuideView as Model<IGuideView>) || mongoose.model<IGuideView>("GuideView", guideViewSchema)
