import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { EncryptedSecret } from "@/lib/crypto/secretBox"

/**
 * Números de WhatsApp da empresa (`whatsapp_numbers`, vários por empresa, ZC-37) — canal próprio na
 * Meta (WhatsApp Cloud API). Cada número tem o interruptor `ativo`: desativado não envia nem recebe.
 * O mesmo `phoneNumberId` pode estar em várias empresas (único por empresa), cada uma com o próprio
 * cadastro (mensagem recebida entra em todas). Segredos (token, App Secret, PIN de duas etapas) ficam
 * cifrados com a chave das integrações e nunca saem do servidor.
 */

import {
    READ_RECEIPT_MODES,
    WHATSAPP_NUMBER_ORIGINS,
    WHATSAPP_NUMBER_STATUSES,
    type CloudApiRegistrationOutcome,
    type CoexistenceSyncStatus,
    type ReadReceiptMode,
    type WhatsAppNumberOrigin,
    type WhatsAppNumberStatus,
} from "@/features/whatsapp/numbers/constants"

export { READ_RECEIPT_MODES, WHATSAPP_NUMBER_ORIGINS, WHATSAPP_NUMBER_STATUSES }
export type { CloudApiRegistrationOutcome, ReadReceiptMode, WhatsAppNumberOrigin, WhatsAppNumberStatus }

export interface ICloudApiRegistration {
    outcome: CloudApiRegistrationOutcome
    checkedAt: Date
    registeredAt?: Date | null
    warning?: string | null
}

export interface ICoexistenceSync {
    situacao: CoexistenceSyncStatus
    /** `request_id` devolvido pela Meta no pedido (`smb_app_data`); nunca vai para a tela. */
    requestId?: string | null
    motivo?: string | null
    /** Histórico: percentual informado pela Meta (0–100). */
    progresso?: number | null
    atualizadoEm: Date
}

/** Número conectado em coexistência com o app WhatsApp Business (Cadastro incorporado, ZC-81). */
export interface ICoexistence {
    conectadoEm: Date
    contatos: ICoexistenceSync | null
    historico: ICoexistenceSync | null
}

export interface IWhatsAppNumber {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    wabaId: string
    phoneNumberId: string
    /** Interruptor "Ativo": desativado não envia nem recebe. */
    ativo: boolean
    /** Nome dado pela empresa ("Comercial"); vazio usa o nome verificado. */
    rotulo: string | null
    appId: string
    accessToken: EncryptedSecret
    appSecret: EncryptedSecret
    twoStepPin?: EncryptedSecret | null
    displayPhoneNumber: string | null
    verifiedName: string | null
    situacao: WhatsAppNumberStatus
    situacaoMotivo?: string | null
    qualidade?: string | null
    /** Limite de mensagens da Meta (`TIER_1K`…), lido na validação e na atualização. */
    limiteTier?: string | null
    limiteFonte?: "numero" | "numero_legado" | "conta" | null
    /** O número pode enviar (saúde da Meta); `false` pausa campanhas. */
    podeEnviar?: boolean | null
    cloudApiRegistration?: ICloudApiRegistration | null
    origem: WhatsAppNumberOrigin
    coexistencia?: ICoexistence | null
    confirmacaoLeitura: ReadReceiptMode
    digitando: boolean
    verificadoEm: Date | null
    createdBy: Types.ObjectId | null
    updatedBy: Types.ObjectId | null
    createdAt: Date
    updatedAt: Date
}

const secret = { type: Schema.Types.Mixed, required: true }

const whatsAppNumberSchema = new Schema<IWhatsAppNumber>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        wabaId: { type: String, required: true, trim: true },
        phoneNumberId: { type: String, required: true, trim: true },
        ativo: { type: Boolean, default: true },
        rotulo: { type: String, default: null, trim: true },
        appId: { type: String, required: true, trim: true },
        accessToken: secret,
        appSecret: secret,
        twoStepPin: { type: Schema.Types.Mixed, default: null },
        displayPhoneNumber: { type: String, default: null },
        verifiedName: { type: String, default: null },
        situacao: { type: String, enum: WHATSAPP_NUMBER_STATUSES, default: "conectada" },
        situacaoMotivo: { type: String, default: null },
        qualidade: { type: String, default: null },
        limiteTier: { type: String, default: null },
        limiteFonte: { type: String, default: null },
        podeEnviar: { type: Boolean, default: null },
        cloudApiRegistration: { type: Schema.Types.Mixed, default: null },
        origem: { type: String, enum: WHATSAPP_NUMBER_ORIGINS, default: "manual" },
        coexistencia: { type: Schema.Types.Mixed, default: null },
        confirmacaoLeitura: { type: String, enum: READ_RECEIPT_MODES, default: "nao_enviar" },
        digitando: { type: Boolean, default: false },
        verificadoEm: { type: Date, default: null },
        createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
        updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    },
    { collection: "whatsapp_numbers", timestamps: true, minimize: false },
)

whatsAppNumberSchema.index({ companyId: 1, phoneNumberId: 1 }, { unique: true })
whatsAppNumberSchema.index({ companyId: 1, ativo: 1 })
whatsAppNumberSchema.index({ phoneNumberId: 1 })
whatsAppNumberSchema.index({ wabaId: 1 })

export const WhatsAppNumber: Model<IWhatsAppNumber> =
    (mongoose.models.WhatsAppNumber as Model<IWhatsAppNumber>) || mongoose.model<IWhatsAppNumber>("WhatsAppNumber", whatsAppNumberSchema)
