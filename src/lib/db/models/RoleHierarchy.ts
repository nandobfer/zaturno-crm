import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import { aplicarPosicoes, type RoleRowLike } from "@nandobfer/perfix"

/** Hierarquia de cargos: LISTA de ids do topo para o pé (documento único). */
const roleHierarchySchema = new Schema(
    {
        ordem: [{ type: Schema.Types.ObjectId, ref: "Role" }],
    },
    { collection: "role_hierarchy" },
)

roleHierarchySchema.plugin(auditPlugin)

export type IRoleHierarchy = InferSchemaType<typeof roleHierarchySchema> & { _id: Types.ObjectId }

export const RoleHierarchy: Model<IRoleHierarchy> =
    (mongoose.models.RoleHierarchy as Model<IRoleHierarchy>) ||
    mongoose.model<IRoleHierarchy>("RoleHierarchy", roleHierarchySchema)

/** Lista de ids na ordem (topo → pé). Base sem o documento devolve `[]`. */
export async function carregarOrdem(): Promise<string[]> {
    const doc = await RoleHierarchy.findOne({}).lean()
    return (doc?.ordem ?? []).map(String)
}

/** Injeta `posicao` em cada linha de cargo a partir da hierarquia. */
export async function comPosicao<T extends RoleRowLike>(rows: readonly T[]): Promise<(T & { posicao: number })[]> {
    if (rows.length === 0) return []
    return aplicarPosicoes(rows, await carregarOrdem())
}
