import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import { COLOR_TOKENS } from "@/lib/constants/color-palette"
import { catalog, WILDCARD } from "@/lib/permissions/catalog"
import { missingScopeDependencies, scopes } from "@/lib/permissions/scopes"

/**
 * Cargo (global). Nome + cor + permissões + escopos que restringe. No lugar do
 * `restricaoPorFilial` do Smart Desk, `escopos: string[]` (dimensões de `scopes.ts`).
 * A hierarquia é a lista do singleton `role_hierarchy`.
 */
const roleSchema = new Schema(
    {
        slug: {
            type: String,
            required: [true, "Slug é obrigatório"],
            unique: true,
            immutable: true,
            trim: true,
            lowercase: true,
            maxlength: [60, "Slug não pode exceder 60 caracteres"],
        },
        nome: {
            type: String,
            required: [true, "Nome é obrigatório"],
            trim: true,
            maxlength: [60, "Nome não pode exceder 60 caracteres"],
        },
        descricao: { type: String, trim: true, maxlength: [500, "Descrição não pode exceder 500 caracteres"], default: "" },
        cor: {
            type: String,
            enum: { values: COLOR_TOKENS, message: "Cor inválida" },
            default: "cinza",
        },
        permissoes: {
            type: [String],
            default: [],
            validate: {
                validator: (values: string[]) => values.every((key) => key === WILDCARD || catalog.isKnownKey(key)),
                message: "Uma ou mais permissões são desconhecidas",
            },
        },
        escopos: {
            type: [String],
            default: [],
            validate: [
                {
                    validator: (values: string[]) => values.every((name) => scopes.isKnownScope(name)),
                    message: "Um ou mais escopos são desconhecidos",
                },
                {
                    validator: (values: string[]) => missingScopeDependencies(values).length === 0,
                    message: "A restrição por filial exige a restrição por empresa",
                },
            ],
        },
        ativo: { type: Boolean, default: true },
    },
    { collection: "roles" },
)

roleSchema.plugin(auditPlugin)

roleSchema.pre("validate", function normalize() {
    this.permissoes = catalog.normalizePermissionDependencies(this.permissoes ?? [])
    this.escopos = scopes.sanitize(this.escopos ?? [])
})

export type IRole = InferSchemaType<typeof roleSchema> & { _id: Types.ObjectId }

export const Role: Model<IRole> = (mongoose.models.Role as Model<IRole>) || mongoose.model<IRole>("Role", roleSchema)
