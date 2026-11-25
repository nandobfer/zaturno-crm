import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import { CUSTOM_FIELD_DECIMALS, CUSTOM_FIELD_ENTITIES, CUSTOM_FIELD_FILLERS, CUSTOM_FIELD_TONES, CUSTOM_FIELD_TYPES } from "@/features/custom-fields/constants"

/**
 * Definição de um campo personalizado da empresa (`custom_fields`). Os VALORES ficam no
 * próprio registro (`clients.campos.{chave}`). `chave` e `tipo` nunca mudam; arquivar
 * (`arquivadoEm`) tira o campo das telas e mantém os valores gravados.
 */
const customFieldSchema = new Schema(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        entidade: { type: String, enum: CUSTOM_FIELD_ENTITIES, required: true },
        chave: { type: String, required: true },
        rotulo: { type: String, trim: true, required: true },
        descricao: { type: String, trim: true, default: "" },
        tipo: { type: String, enum: CUSTOM_FIELD_TYPES, required: true },
        opcoes: { type: [String], default: [] },
        /** Só tipo `numero`: inteiro ou decimal (até 2 casas). Ausente em campo antigo = decimal. */
        casasDecimais: { type: String, enum: [...CUSTOM_FIELD_DECIMALS, null], default: null },
        preenchidoPor: { type: String, enum: CUSTOM_FIELD_FILLERS, default: "usuarios" },
        /** Coluna do conector da fonte dona que alimenta o campo (só em "fonte"). */
        colunaFonte: { type: String, default: null },
        /** Permissão para VER o valor (vem da coluna do conector: ex.: crédito exige `clients.credit.view`). */
        permissao: { type: String, default: null },
        apresentacao: {
            destaque: { type: Boolean, default: false },
            tom: { type: String, enum: CUSTOM_FIELD_TONES, default: "neutro" },
            tempoDecorrido: { type: Boolean, default: false },
        },
        obrigatorio: { type: Boolean, default: false },
        /** Atributo do produto INTERNO (ex.: custo): nunca vai ao Agente Vendedor nem a outro serviço de IA. */
        interno: { type: Boolean, default: false },
        grupo: { type: String, trim: true, default: "" },
        ordem: { type: Number, default: 0 },
        usos: {
            lista: { type: Boolean, default: false },
            filtro: { type: Boolean, default: false },
            /** Card do kanban do funil (só campo de cliente). */
            funil: { type: Boolean, default: false },
        },
        arquivadoEm: { type: Date, default: null },
    },
    { collection: "custom_fields" },
)

customFieldSchema.plugin(auditPlugin)
customFieldSchema.index({ companyId: 1, entidade: 1, chave: 1 }, { unique: true })
customFieldSchema.index({ companyId: 1, entidade: 1, ordem: 1 })

export type ICustomField = InferSchemaType<typeof customFieldSchema> & { _id: Types.ObjectId }

export const CustomField: Model<ICustomField> =
    (mongoose.models.CustomField as Model<ICustomField>) || mongoose.model<ICustomField>("CustomField", customFieldSchema)
