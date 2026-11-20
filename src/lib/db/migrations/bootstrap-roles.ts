import { Role } from "@/lib/db/models/Role"
import { RoleHierarchy } from "@/lib/db/models/RoleHierarchy"
import { BOOTSTRAP_ROLES, getBootstrapRolePermissions } from "@/lib/permissions/bootstrap-roles"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Cria os cargos iniciais SOMENTE com a coleção `roles` vazia, e a hierarquia na ordem de
 * `BOOTSTRAP_ROLES`. Cargos já persistidos nunca são reescritos.
 */
export const bootstrapRolesMigration: Migration = {
    name: "bootstrap-roles",
    async run() {
        const count = await Role.estimatedDocumentCount()
        if (count > 0) return

        const created = await Role.insertMany(
            BOOTSTRAP_ROLES.map((role) => ({
                slug: role.slug,
                nome: role.nome,
                descricao: role.descricao,
                cor: role.cor,
                escopos: [...role.escopos],
                permissoes: getBootstrapRolePermissions(role.slug),
                ativo: true,
            })),
        )

        const bySlug = new Map(created.map((doc) => [doc.slug, doc._id]))
        await RoleHierarchy.findOneAndUpdate(
            {},
            { $set: { ordem: BOOTSTRAP_ROLES.map((role) => bySlug.get(role.slug)) } },
            { upsert: true },
        )
        logger.info({ roles: created.length }, "Cargos iniciais criados")
    },
}
