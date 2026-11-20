import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import { WILDCARD } from "@/lib/permissions/catalog"
import type { Migration } from "./index"

/**
 * Movimentação da carteira (issue #88): concede UMA vez, com auditoria por perfil, as chaves novas aos
 * perfis já salvos (perfis novos recebem pelo `bootstrap-roles`; o Administrador tem o coringa):
 * - tela Carteiras (`portfolios.*`): cargos `gerente` e `diretoria`;
 * - "Pedir mais clientes": quem vê a Minha carteira (`clients.portfolio`);
 * - "Pedir para minha carteira": quem vê a Minha carteira e o Bolsão (`conversations.bolsao`);
 * - "Alterar a Devolução ao Bolsão": quem já edita a aba Carteira (`settings.portfolio.edit`).
 * Se o Admin tirar depois, não volta (marcador em `schema_migrations`). Só operações diretas no modelo:
 * roda dentro do `dbConnect()`.
 */

const MARKER = "portfolio-movement:grants"
const AUDIT_USER = "system-migration"
const SCREEN_KEYS = ["portfolios.view", "portfolios.transfer", "portfolios.coverage", "portfolios.requests.decide"]
const SCREEN_ROLES = new Set(["gerente", "diretoria"])

/** Chaves que o perfil ganha (função pura, testada). */
export function portfolioMovementGrants(role: { slug?: string | null; permissoes: readonly string[] }): string[] {
    const current = new Set(role.permissoes)
    if (current.has(WILDCARD)) return []
    const grants = new Set<string>()
    if (role.slug && SCREEN_ROLES.has(role.slug)) for (const key of SCREEN_KEYS) grants.add(key)
    if (current.has("clients.portfolio")) grants.add("clients.portfolio.request_more")
    if (current.has("clients.portfolio") && current.has("conversations.bolsao")) grants.add("clients.portfolio.request")
    if (current.has("settings.portfolio.edit")) grants.add("settings.portfolio.return")
    return [...grants].filter((key) => !current.has(key))
}

export async function grantPortfolioMovementPermissions(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0

    const roles = await Role.find({}).select({ _id: 1, slug: 1, permissoes: 1 }).lean()
    let updated = 0
    for (const role of roles) {
        const grants = portfolioMovementGrants({ slug: (role as { slug?: string | null }).slug ?? null, permissoes: (role.permissoes ?? []).map(String) })
        if (!grants.length) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: { $each: grants } } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: grants } })
    }

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissões da movimentação da carteira concedidas")
    return updated
}

export const portfolioMovementMigration: Migration = {
    name: "portfolio-movement",
    async run() {
        try {
            await grantPortfolioMovementPermissions()
        } catch (err) {
            // Sem o marcador, o próximo boot tenta de novo.
            logger.error({ err }, "[migration] Falha ao conceder as permissões da movimentação da carteira")
        }
    },
}
