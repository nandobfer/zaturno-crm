import { createAccessControl, toRoleLike, type AccessControl, type RoleLike } from "@nandobfer/perfix"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Role } from "@/lib/db/models/Role"
import { comPosicao } from "@/lib/db/models/RoleHierarchy"
import type { CrmAssignmentExtra } from "./assignment"
import { createMongoAssignmentStore } from "./assignment-store"

/**
 * Controle de acesso do CRM = padrão do `@nandobfer/perfix`:
 * - DEFINIÇÕES de cargos no Mongo (`roles` + `role_hierarchy`);
 * - ATRIBUIÇÕES (cargos + vínculos empresa/filial) no perfil (`users.atribuicao`).
 */

/** Cargos pelos ids, com a posição da hierarquia aplicada. */
export async function getRolesByIds(ids: readonly string[]): Promise<RoleLike[]> {
    const valid = ids.filter((id) => Types.ObjectId.isValid(id))
    if (valid.length === 0) return []
    await dbConnect()
    const rows = await Role.find({ _id: { $in: valid } }).lean()
    return (await comPosicao(rows as unknown as Array<Record<string, unknown>>)).map(toRoleLike)
}

let instance: AccessControl<CrmAssignmentExtra> | null = null

export function getAccessControl(): AccessControl<CrmAssignmentExtra> {
    instance ??= createAccessControl<CrmAssignmentExtra>({
        roles: { getRoles: getRolesByIds },
        assignments: createMongoAssignmentStore(),
    })
    return instance
}
