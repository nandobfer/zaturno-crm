import mongoose, { Schema, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"

/**
 * Importação de produtos — `product_imports` (ADR 0004, fase 4). Histórico visível na tela (a
 * `audit_logs` é capped e continua recebendo a auditoria). A situação não é gravada: cancelada se
 * `canceladaEm`, agendada enquanto `vigenteDesde` não chegou, senão aplicada. Cancelar uma
 * agendada tira dos produtos os preços com o `importacaoId` dela.
 */

export const PRODUCT_IMPORT_TYPES = ["precos"] as const

export interface IProductImportUser {
    authId: string
    nome: string
}

export interface IProductImport {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    tipo: (typeof PRODUCT_IMPORT_TYPES)[number]
    arquivoNome: string
    vigenteDesde: Date
    ufs: string[]
    totais: { novas: number; atualizadas: number; semAlteracao: number; erros: number }
    usuario: IProductImportUser
    canceladaEm: Date | null
    canceladaPor: IProductImportUser | null
    createdBy?: string
    updatedBy?: string
    createdAt?: Date
    updatedAt?: Date
}

const userSchema = new Schema<IProductImportUser>({ authId: { type: String, required: true }, nome: { type: String, default: "" } }, { _id: false })

const productImportSchema = new Schema<IProductImport>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        tipo: { type: String, enum: PRODUCT_IMPORT_TYPES, required: true },
        arquivoNome: { type: String, trim: true, default: "" },
        vigenteDesde: { type: Date, required: true },
        ufs: { type: [String], default: [] },
        totais: {
            novas: { type: Number, default: 0 },
            atualizadas: { type: Number, default: 0 },
            semAlteracao: { type: Number, default: 0 },
            erros: { type: Number, default: 0 },
        },
        usuario: { type: userSchema, required: true },
        canceladaEm: { type: Date, default: null },
        canceladaPor: { type: userSchema, default: null },
    },
    { collection: "product_imports" },
)

productImportSchema.plugin(auditPlugin)
productImportSchema.index({ companyId: 1, createdAt: -1 })

export const ProductImport: Model<IProductImport> = (mongoose.models.ProductImport as Model<IProductImport>) || mongoose.model<IProductImport>("ProductImport", productImportSchema)
