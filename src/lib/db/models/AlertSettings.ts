import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Configuração dos alertas da empresa (`alert_settings`, uma por empresa; #166): tipo → ligado e
 * prazo. Sem documento (ou tipo ausente), vale o padrão (`ALERT_TYPE_DEFS`: ligado, prazo padrão).
 */
export interface IAlertTypeSetting {
    ligado: boolean
    prazo: number
}

export interface IAlertSettings {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    tipos: Record<string, IAlertTypeSetting>
    updatedBy?: string | null
    updatedAt?: Date
    /** Última avaliação da rotina (a rotina começa pelas empresas avaliadas há mais tempo). */
    avaliadoEm?: Date | null
}

const alertSettingsSchema = new Schema<IAlertSettings>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        tipos: { type: Schema.Types.Mixed, default: () => ({}) },
        updatedBy: { type: String, default: null },
        updatedAt: { type: Date, default: () => new Date() },
        avaliadoEm: { type: Date, default: null },
    },
    { collection: "alert_settings", minimize: false },
)

alertSettingsSchema.index({ companyId: 1 }, { unique: true })

export const AlertSettings: Model<IAlertSettings> =
    (mongoose.models.AlertSettings as Model<IAlertSettings>) || mongoose.model<IAlertSettings>("AlertSettings", alertSettingsSchema)
