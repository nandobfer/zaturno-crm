import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import { COLOR_TOKENS } from "@/lib/constants/color-palette"
import { catalog, WILDCARD } from "@/lib/permissions/catalog"
import { missingScopeDependencies, scopes } from "@/lib/permissions/scopes"
import { stripCompanyForbiddenKeys } from "@/lib/permissions/company-role-tree"

/**
 * Cargo. Nome + cor + permissões + escopos que restringe. No lugar do
 * `restricaoPorFilial` do Smart Desk, `escopos: string[]` (dimensões de `scopes.ts`).
 *
 * - GLOBAL (`companyId` ausente/`null`): a hierarquia é a lista do singleton `role_hierarchy`.
 * - DA EMPRESA (ZC-26, `companyId`): vale só dentro da empresa; a ordem da empresa É a hierarquia dela
 *   (`posicaoHierarquia`, comparada com as posições globais). Sempre restringe `empresa`, nunca tem `*` nem
 *   chaves de Administração/Integrações. Clone de um global: `origemRoleId` + `sincronizado` (segue o global até
 *   a primeira edição pela empresa).
 * - `slug` é único por `{ companyId, slug }` (globais caem no par `null`).
 */
const roleSchema = new Schema(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", default: null },
        posicaoHierarquia: { type: Number, default: null },
        origemRoleId: { type: Schema.Types.ObjectId, ref: "Role", default: null },
        sincronizado: { type: Boolean, default: false },
        slug: {
            type: String,
            required: [true, "Slug é obrigatório"],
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
roleSchema.index({ companyId: 1, slug: 1 }, { unique: true })
roleSchema.index({ companyId: 1, origemRoleId: 1 }, { unique: true, partialFilterExpression: { origemRoleId: { $type: "objectId" } } })
roleSchema.index({ companyId: 1, posicaoHierarquia: 1 })

roleSchema.pre("validate", function normalize() {
    const daEmpresa = Boolean(this.companyId)
    const permissoes = daEmpresa ? stripCompanyForbiddenKeys(this.permissoes ?? []) : (this.permissoes ?? [])
    this.permissoes = catalog.normalizePermissionDependencies(permissoes)
    // Perfil da empresa sempre restringe `empresa` (nunca abre outra empresa).
    this.escopos = scopes.sanitize(daEmpresa ? [...new Set(["empresa", ...(this.escopos ?? [])])] : (this.escopos ?? []))
})

export type IRole = InferSchemaType<typeof roleSchema> & { _id: Types.ObjectId }

export const Role: Model<IRole> = (mongoose.models.Role as Model<IRole>) || mongoose.model<IRole>("Role", roleSchema)
