import type { LegalStore, TermosServerOptions } from "@nandobfer/integracoes/termos/server"
import { dbConnect } from "@/lib/db"
import { LegalVersion } from "@/lib/db/models/LegalVersion"
import { User } from "@/lib/db/models/User"
import { resetLegalVersionCache } from "@/lib/auth/terms"

/**
 * Injeções do CRM no módulo `@nandobfer/integracoes/termos` (ZC-71): as versões em `legal_versions` (índice único de
 * `versao`), o aceite em `users.aceiteTermos` (só usuário ativo), os nomes de quem publicou e a limpeza do cache da
 * versão vigente usado pela guarda de aceite. Auditoria: `TermosPlataforma` (publicação) e `Usuario` (aceite).
 */

const isDuplicateKey = (error: unknown) => (error as { code?: unknown } | null)?.code === 11000

export const legalStore: LegalStore = {
    async list(limit) {
        await dbConnect()
        return LegalVersion.find().sort({ versao: -1 }).limit(limit).lean()
    },
    async find(versao) {
        await dbConnect()
        return LegalVersion.findOne({ versao }).lean()
    },
    async create(record) {
        await dbConnect()
        try {
            await LegalVersion.create({ ...record, notas: record.notas ?? "" })
            return true
        } catch (error) {
            if (isDuplicateKey(error)) return false
            throw error
        }
    },
    async readAcceptance(userId) {
        await dbConnect()
        const user = await User.findById(userId).select({ aceiteTermos: 1 }).lean()
        return user?.aceiteTermos?.versao ? { versao: user.aceiteTermos.versao, aceitoEm: user.aceiteTermos.aceitoEm } : null
    },
    async writeAcceptance(userId, versao, at) {
        await dbConnect()
        const result = await User.updateOne({ _id: userId, ativo: { $ne: false } }, { $set: { aceiteTermos: { versao, aceitoEm: at } } })
        return result.matchedCount > 0
    },
}

async function publisherNames(ids: string[]): Promise<Map<string, string>> {
    const valid = [...new Set(ids)].filter((id) => /^[a-f\d]{24}$/i.test(id))
    if (!valid.length) return new Map()
    await dbConnect()
    const users = await User.find({ _id: { $in: valid } }).select({ nome: 1 }).lean()
    return new Map(users.map((user) => [String(user._id), user.nome]))
}

export const TERMOS_MODULE_OPTIONS: TermosServerOptions = {
    store: legalStore,
    publisherNames,
    onPublished: () => resetLegalVersionCache(),
    auditEntity: "TermosPlataforma",
    acceptAuditEntity: "Usuario",
}
