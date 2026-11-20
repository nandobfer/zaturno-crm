import mongoose, { Schema, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import { COLOR_TOKENS, type ColorToken } from "@/lib/constants/color-palette"

/**
 * Tipo de compromisso criado pela empresa (`appointment_types`, Configurações › Carteira). Os fixos
 * (Visita, Reunião, Ligação) não ficam aqui. Nome único por empresa (`chave`); desativado não aparece
 * em compromissos novos, e os antigos continuam com ele.
 */
export interface IAppointmentType {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    nome: string
    chave: string
    cor: ColorToken
    ativo: boolean
    ordem: number
    createdAt?: Date
    updatedAt?: Date
}

const appointmentTypeSchema = new Schema<IAppointmentType>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        nome: { type: String, required: true, trim: true, maxlength: 40 },
        chave: { type: String, required: true },
        cor: { type: String, enum: COLOR_TOKENS, required: true },
        ativo: { type: Boolean, default: true },
        ordem: { type: Number, default: 0 },
    },
    { collection: "appointment_types" },
)

appointmentTypeSchema.plugin(auditPlugin)
appointmentTypeSchema.index({ companyId: 1, chave: 1 }, { unique: true })

export const AppointmentType: Model<IAppointmentType> =
    (mongoose.models.AppointmentType as Model<IAppointmentType>) || mongoose.model<IAppointmentType>("AppointmentType", appointmentTypeSchema)
