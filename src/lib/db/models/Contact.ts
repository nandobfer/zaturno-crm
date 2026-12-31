import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"

/**
 * Contato — `contacts`. `clientId: null` = contato NÃO IDENTIFICADO (número desconhecido que
 * falou com a empresa; nasce sem filial). Celular em E.164 só com dígitos, único por cliente; um único
 * contato não identificado por celular na empresa (o roteamento inbound usa upsert).
 * `telefone`: fixo, sem WhatsApp, como o número real (sem o 9 inserido no celular); só exibição.
 * Contato de cliente tem celular e/ou telefone. `origem: "fonte"` = veio da fonte de dados dona dos
 * clientes (`fonteId`; API de entrada). `formulario` = criado por um envio de formulário do site (ZC-94). `arquivadoEm`: contato da fonte "removido" no CRM —
 * some da ficha, das campanhas e do painel, e a sincronização não o traz de volta.
 */
const contactSchema = new Schema(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", default: null },
        nome: { type: String, trim: true, required: [true, "Nome é obrigatório"], maxlength: 120 },
        cargo: { type: String, trim: true, default: "", maxlength: 80 },
        filialId: { type: Schema.Types.ObjectId, ref: "Branch", default: null },
        origem: { type: String, enum: ["cadastro", "importacao", "inbound_desconhecido", "fonte", "formulario"], default: "cadastro" },
        fonteId: { type: Schema.Types.ObjectId, ref: "DataSource", default: null },
        arquivadoEm: { type: Date, default: null },
        celular: { type: String, default: null, match: [/^\d{8,15}$/, "Celular inválido"] },
        whatsappValido: { type: Boolean, default: false },
        telefone: { type: String, default: null, match: [/^\d{8,15}$/, "Telefone inválido"] },
        principal: { type: Boolean, default: false },
        /** Opt-out pedido por contato ainda NÃO identificado; propagado ao cliente no vínculo. */
        optOutEm: { type: Date, default: null },
        /** Última eliminação dos dados publicitários (ZC-96): nada anterior a ela volta por uma retomada. */
        marketingEliminadoEm: { type: Date },
        /** Só serializa as manifestações de Marketing do contato (`lockContactConsents`). */
        marketingRevisao: { type: Number },
    },
    { collection: "contacts" },
)

contactSchema.plugin(auditPlugin)
contactSchema.index(
    { companyId: 1, clientId: 1, celular: 1 },
    { unique: true, partialFilterExpression: { celular: { $type: "string" }, clientId: { $type: "objectId" } } },
)
contactSchema.index(
    { companyId: 1, celular: 1 },
    { unique: true, partialFilterExpression: { clientId: null, celular: { $type: "string" } }, name: "unidentified_celular_unique" },
)
contactSchema.index({ celular: 1, companyId: 1 })

export type IContact = InferSchemaType<typeof contactSchema> & { _id: Types.ObjectId }

export const Contact: Model<IContact> =
    (mongoose.models.Contact as Model<IContact>) || mongoose.model<IContact>("Contact", contactSchema)
