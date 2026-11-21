import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { TemplateButtonDto, TemplateHeaderDto, TemplateStatusDto } from "@/features/settings/types"

/**
 * Cópia local dos templates de uma WABA (`whatsapp_templates`), sincronizada da Meta
 * (`GET /{waba}/message_templates`) e atualizada pelos eventos de template do webhook.
 * `ownerCompanyId` = empresa que criou o template pelo CRM (`null` = criado fora do CRM): decide
 * `canEdit`/`canDelete`/`lockReason`. Templates que sumiram da Meta ficam `DELETED`.
 * `whatsapp_template_syncs` guarda a última sincronização e o erro por WABA.
 */

export interface IWhatsAppTemplate {
    _id: Types.ObjectId
    wabaId: string
    templateId: string
    name: string
    language: string
    category: "MARKETING" | "UTILITY" | "AUTHENTICATION"
    status: TemplateStatusDto
    rejectedReason: string | null
    qualityScore: "GREEN" | "YELLOW" | "RED" | "UNKNOWN" | null
    header: TemplateHeaderDto | null
    body: { text: string; examples?: Record<string, string> }
    footer: string | null
    buttons: TemplateButtonDto[]
    ownerCompanyId: Types.ObjectId | null
    lastSyncedAt: Date
    deletedAt: Date | null
    createdAt: Date
    updatedAt: Date
}

const templateSchema = new Schema<IWhatsAppTemplate>(
    {
        wabaId: { type: String, required: true },
        templateId: { type: String, required: true },
        name: { type: String, required: true },
        language: { type: String, required: true },
        category: { type: String, required: true },
        status: { type: String, required: true },
        rejectedReason: { type: String, default: null },
        qualityScore: { type: String, default: null },
        header: { type: Schema.Types.Mixed, default: null },
        body: { type: Schema.Types.Mixed, required: true },
        footer: { type: String, default: null },
        buttons: { type: Schema.Types.Mixed, default: [] },
        ownerCompanyId: { type: Schema.Types.ObjectId, ref: "Company", default: null },
        lastSyncedAt: { type: Date, required: true },
        deletedAt: { type: Date, default: null },
    },
    { collection: "whatsapp_templates", timestamps: true, minimize: false },
)

templateSchema.index({ templateId: 1 }, { unique: true })
templateSchema.index({ wabaId: 1, name: 1, language: 1 })
templateSchema.index({ ownerCompanyId: 1 })

export const WhatsAppTemplate: Model<IWhatsAppTemplate> =
    (mongoose.models.WhatsAppTemplate as Model<IWhatsAppTemplate>) || mongoose.model<IWhatsAppTemplate>("WhatsAppTemplate", templateSchema)

export interface IWhatsAppTemplateSync {
    _id: Types.ObjectId
    wabaId: string
    lastSyncedAt: Date | null
    syncError: string | null
    updatedAt: Date
}

const syncSchema = new Schema<IWhatsAppTemplateSync>(
    {
        wabaId: { type: String, required: true },
        lastSyncedAt: { type: Date, default: null },
        syncError: { type: String, default: null },
        updatedAt: { type: Date, default: () => new Date() },
    },
    { collection: "whatsapp_template_syncs" },
)

syncSchema.index({ wabaId: 1 }, { unique: true })

export const WhatsAppTemplateSync: Model<IWhatsAppTemplateSync> =
    (mongoose.models.WhatsAppTemplateSync as Model<IWhatsAppTemplateSync>) || mongoose.model<IWhatsAppTemplateSync>("WhatsAppTemplateSync", syncSchema)
