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

/** Cargo com a empresa dona (ZC-26): `null` = global. */
export type CrmRoleLike = RoleLike & { companyId: string | null }

type RoleRow = Record<string, unknown> & { _id: unknown; companyId?: unknown; posicaoHierarquia?: number | null }

/**
 * Posição de cada cargo: global pela lista `role_hierarchy`; da empresa (ZC-26) pela `posicaoHierarquia` dela — a
 * ordem da empresa é a hierarquia dela, comparada com as posições globais (os clones nascem na posição do global).
 */
export async function toCrmRoles(rows: readonly RoleRow[]): Promise<CrmRoleLike[]> {
    const globais = rows.filter((row) => !row.companyId)
    const posicionados = new Map((await comPosicao(globais as Array<Record<string, unknown>>)).map((row) => [String(row._id), row.posicao]))
    return rows.map((row) => {
        const companyId = row.companyId ? String(row.companyId) : null
        const posicao = companyId ? (row.posicaoHierarquia ?? Number.POSITIVE_INFINITY) : posicionados.get(String(row._id))
        return { ...toRoleLike({ ...row, posicao } as Parameters<typeof toRoleLike>[0]), companyId }
    })
}

/** Cargos pelos ids, com a posição da hierarquia aplicada. */
export async function getRolesByIds(ids: readonly string[]): Promise<CrmRoleLike[]> {
    const valid = ids.filter((id) => Types.ObjectId.isValid(id))
    if (valid.length === 0) return []
    await dbConnect()
    const rows = await Role.find({ _id: { $in: valid } }).lean()
    return toCrmRoles(rows as unknown as RoleRow[])
}

/** Só os cargos GLOBAIS: um perfil da empresa nunca vale como perfil global (D1, ZC-26). */
export async function getGlobalRolesByIds(ids: readonly string[]): Promise<CrmRoleLike[]> {
    return (await getRolesByIds(ids)).filter((role) => !role.companyId)
}

let instance: AccessControl<CrmAssignmentExtra> | null = null

export function getAccessControl(): AccessControl<CrmAssignmentExtra> {
    instance ??= createAccessControl<CrmAssignmentExtra>({
        // Perfis GLOBAIS da atribuição: um perfil da empresa nunca decide acesso fora dela (D1, ZC-26).
        roles: { getRoles: getGlobalRolesByIds },
        assignments: createMongoAssignmentStore(),
    })
    return instance
}
