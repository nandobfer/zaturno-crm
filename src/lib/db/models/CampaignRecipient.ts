import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"
import { EMPTY_RECIPIENT_SEND } from "@/features/campaigns/dispatch/send-state"

/**
 * Destinatário da campanha — gerado ao APROVAR, congelando o público (`campaign_recipients`). O
 * status só avança (enviado/falha pelo motor de disparo; entregue/lida/falha pelo webhook da Meta);
 * `cancelado` vem da conclusão antecipada ou do aborto e `excluido` do opt-out durante o disparo.
 */
export const RECIPIENT_STATUSES = ["pendente", "enviado", "entregue", "lida", "falha", "cancelado", "excluido"] as const
export type RecipientStatus = (typeof RECIPIENT_STATUSES)[number]

const campaignRecipientSchema = new Schema(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        campaignId: { type: Schema.Types.ObjectId, ref: "Campaign", required: true },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true },
        contactId: { type: Schema.Types.ObjectId, ref: "Contact", default: null },
        responsavelId: { type: Schema.Types.ObjectId, ref: "User", default: null },
        status: { type: String, enum: RECIPIENT_STATUSES, default: "pendente" },
        motivoExclusao: { type: String, default: null },
        outboundMessageId: { type: String, default: null },
        providerMessageId: { type: String, default: null },
        enviadoEm: { type: Date, default: null },
        /**
         * ZC-90: horários do canal na tentativa aceita, guardados com o resultado idempotente (`whatsapp_send_attempts`) e
         * preservados nas retomadas: imediatamente antes da chamada (`envioIniciadoEm`) e logo depois do aceite
         * (`envioAceitoEm`), antes das gravações seguintes. `enviadoEm` só é gravado depois delas. A atribuição da resposta
         * sem citação compara a chegada dela com estes horários.
         */
        envioIniciadoEm: { type: Date, default: null },
        envioAceitoEm: { type: Date, default: null },
        falha: { type: Schema.Types.Mixed, default: null },
        respondeuEm: { type: Date, default: null },
        leadId: { type: Schema.Types.ObjectId, ref: "Lead", default: null },
        messageId: { type: Schema.Types.ObjectId, ref: "Message", default: null },
        /**
         * Motor de disparo: tentativas, reserva por instância (`reservadoAte`, 5 min — uma queda no meio
         * reusa a mesma chave de idempotência) e próxima tentativa (espera exponencial nas falhas repetíveis).
         */
        envio: {
            type: new Schema(
                {
                    tentativas: { type: Number, default: 0 },
                    reservadoAte: { type: Date, default: null },
                    proximaTentativaEm: { type: Date, default: null },
                    chave: { type: String, default: null },
                    /** Sequência da chave: avança quando a chave anterior foi encerrada sem contar tentativa (pausa). */
                    seq: { type: Number, default: 0 },
                },
                { _id: false },
            ),
            // Sempre um objeto: `$set` em `envio.*` falha no Mongo quando `envio` é `null` (erro 28).
            default: () => ({ ...EMPTY_RECIPIENT_SEND }),
        },
        entregueEm: { type: Date, default: null },
        lidaEm: { type: Date, default: null },
        /**
         * Cobrança da Meta (ZC-37, custo real): o primeiro status do webhook com `pricing` (categoria e se é cobrável).
         * `null` em destinatário anterior à mudança: o custo conta entregue/lida na categoria do template.
         */
        cobranca: {
            type: new Schema({ categoria: { type: String, default: null }, cobravel: { type: Boolean, default: false }, tipo: { type: String, default: null } }, { _id: false }),
            default: null,
        },
        /**
         * Agente Classificador congelado na APROVAÇÃO (issue #45): classe (nome e cor do momento), nota, motivo
         * da indicação (`null` = não indicado) e filial do cliente. Reclassificar a base depois não muda a
         * campanha nem o Resultado das indicações. `null` com o Classificador desligado na aprovação.
         */
        classificador: {
            type: new Schema(
                {
                    classeId: { type: Schema.Types.ObjectId, default: null },
                    classeNome: { type: String, default: null },
                    classeCor: { type: String, default: null },
                    nota: { type: Number, default: null },
                    motivo: { type: String, default: null },
                    filialId: { type: Schema.Types.ObjectId, default: null },
                },
                { _id: false },
            ),
            default: null,
        },
    },
    { collection: "campaign_recipients" },
)

campaignRecipientSchema.index({ companyId: 1, campaignId: 1, status: 1 })
campaignRecipientSchema.index({ companyId: 1, clientId: 1 })
campaignRecipientSchema.index({ companyId: 1, "classificador.motivo": 1, campaignId: 1 })
campaignRecipientSchema.index({ companyId: 1, providerMessageId: 1 }, { partialFilterExpression: { providerMessageId: { $type: "string" } } })

export type ICampaignRecipient = InferSchemaType<typeof campaignRecipientSchema> & { _id: Types.ObjectId }

export const CampaignRecipient: Model<ICampaignRecipient> =
    (mongoose.models.CampaignRecipient as Model<ICampaignRecipient>) ||
    mongoose.model<ICampaignRecipient>("CampaignRecipient", campaignRecipientSchema)
