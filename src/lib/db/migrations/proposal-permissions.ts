import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Propostas e modelos de proposta (v0.41): cinco folhas novas no catálogo. Os perfis já salvos
 * ganham, uma vez:
 *
 * - `proposals.view`: quem vê cotações (`quotes.view`) — Diretoria, Gerente e Vendedor;
 * - `proposals.create` e `proposals.send`: quem cria cotações (`quotes.edit`) — Gerente e Vendedor;
 * - `settings.sales.view`: os perfis Diretoria e Gerente (o Vendedor só usa os modelos ao gerar);
 * - `settings.sales.edit`: o perfil Gerente (responsável pelas filiais).
 *
 * O coringa `*` já cobre tudo. Cada perfil alterado é auditado. Roda UMA vez (marcador em
 * `schema_migrations`).
 */

const AUDIT_USER = "system-migration"

type Grant = { grant: string } & ({ requires: readonly string[] } | { slug: string })

export const PROPOSAL_GRANTS: readonly Grant[] = [
    { requires: ["quotes.view"], grant: "proposals.view" },
    { requires: ["quotes.edit"], grant: "proposals.create" },
    { requires: ["quotes.edit"], grant: "proposals.send" },
    { slug: "diretoria", grant: "settings.sales.view" },
    { slug: "gerente", grant: "settings.sales.view" },
    { slug: "gerente", grant: "settings.sales.edit" },
]

const MARKER = "proposal-permissions:grants"

export async function grantProposalPermissions(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    // Uma vez só: se o administrador retirar a permissão depois, o próximo boot não a devolve.
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0
    let updated = 0
    for (const item of PROPOSAL_GRANTS) {
        const target = "slug" in item ? { slug: item.slug } : { permissoes: { $all: item.requires } }
        const roles = await Role.find({ ...target, $nor: [{ permissoes: item.grant }, { permissoes: "*" }] })
            .select({ _id: 1 })
            .lean()
        for (const role of roles) {
            const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: item.grant } })
            if (!result.modifiedCount) continue
            updated += 1
            await recordAudit({
                userId: AUDIT_USER,
                entidade: "Perfil",
                entidadeId: String(role._id),
                acao: "ATUALIZAR",
                antes: { permissoes: [] },
                depois: { permissoes: [item.grant] },
            })
        }
    }
    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissões de propostas concedidas aos perfis")
    return updated
}

export const proposalPermissionsMigration: Migration = {
    name: "proposal-permissions",
    async run() {
        try {
            await grantProposalPermissions()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao conceder as permissões de propostas")
        }
    },
}
