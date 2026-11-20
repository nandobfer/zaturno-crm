import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import { purchaseWindowSchema } from "./purchase-window"

/** Filial de uma empresa (`branches`, dado de negócio: sempre com `companyId`). */
const branchSchema = new Schema(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        codigo: {
            type: String,
            required: [true, "Código é obrigatório"],
            trim: true,
            uppercase: true,
            maxlength: [20, "Código não pode exceder 20 caracteres"],
        },
        nome: {
            type: String,
            required: [true, "Nome é obrigatório"],
            trim: true,
            maxlength: [120, "Nome não pode exceder 120 caracteres"],
        },
        cidade: { type: String, trim: true, default: "" },
        uf: {
            type: String,
            trim: true,
            uppercase: true,
            match: [/^[A-Z]{2}$/, "UF inválida"],
            required: [true, "UF é obrigatória"],
        },
        /** Regional da mesma empresa (`regions`); vínculo por regional dá acesso a esta filial. */
        regionalId: { type: Schema.Types.ObjectId, ref: "Region", default: null },
        /** Endereço e coordenadas (opcionais): localização enviada pelo atendimento no WhatsApp. */
        endereco: { type: String, trim: true, default: "", maxlength: 300 },
        latitude: { type: Number, default: null, min: -90, max: 90 },
        longitude: { type: Number, default: null, min: -180, max: 180 },
        ativa: { type: Boolean, default: true },
        /** Situação de compra dos clientes desta filial; `null` = usa a da empresa. */
        situacaoCompra: { type: purchaseWindowSchema, default: null },
    },
    { collection: "branches" },
)

branchSchema.plugin(auditPlugin)
branchSchema.index({ companyId: 1, codigo: 1 }, { unique: true })
branchSchema.index({ companyId: 1, ativa: 1, uf: 1 })
branchSchema.index({ companyId: 1, regionalId: 1 })

export type IBranch = InferSchemaType<typeof branchSchema> & { _id: Types.ObjectId }

export const Branch: Model<IBranch> =
    (mongoose.models.Branch as Model<IBranch>) || mongoose.model<IBranch>("Branch", branchSchema)
