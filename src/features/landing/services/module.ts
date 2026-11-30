import { configureLandingServer, type LandingServerOptions, type LandingStore } from "@nandobfer/integracoes/landing/server"
import { dbConnect } from "@/lib/db"
import { LandingVersion } from "@/lib/db/models/LandingVersion"
import { User } from "@/lib/db/models/User"
import { moduleFallbackLogger } from "@/lib/integrations/module-logger"
import { DEFAULT_LANDING_CONTENT } from "../content"
import { landingContentSchema, storedLandingContentSchema, type LandingContent } from "../schemas"
import { sameLandingContent } from "../utils/landing-content"

/**
 * Injeções do CRM no módulo `@nandobfer/integracoes/landing` (ZC-76): as versões em `landing_versions` (índice único de
 * `versao`), o conteúdo da página de apresentação e das páginas dos agentes (schema e conteúdo de fábrica do Zaturno),
 * os nomes de quem publicou e o resumo da auditoria `LandingPagePlataforma`.
 */

const isDuplicateKey = (error: unknown) => (error as { code?: unknown } | null)?.code === 11000

export const landingStore: LandingStore = {
    async list(limit) {
        await dbConnect()
        return LandingVersion.find().sort({ versao: -1 }).limit(limit).lean()
    },
    async find(versao) {
        await dbConnect()
        return LandingVersion.findOne({ versao }).lean()
    },
    async create(record) {
        await dbConnect()
        try {
            await LandingVersion.create({ ...record, notas: record.notas ?? "" })
            return true
        } catch (error) {
            if (isDuplicateKey(error)) return false
            throw error
        }
    },
}

async function publisherNames(ids: string[]): Promise<Map<string, string>> {
    const valid = [...new Set(ids)].filter((id) => /^[a-f\d]{24}$/i.test(id))
    if (!valid.length) return new Map()
    const users = await User.find({ _id: { $in: valid } }).select({ nome: 1 }).lean()
    return new Map(users.map((user) => [String(user._id), user.nome]))
}

export const LANDING_MODULE_OPTIONS: LandingServerOptions<LandingContent> = {
    store: landingStore,
    contentSchema: landingContentSchema,
    storedContentSchema: storedLandingContentSchema,
    defaultContent: DEFAULT_LANDING_CONTENT,
    same: sameLandingContent,
    auditDetails: (conteudo) => ({
        secoes: conteudo.secoes.map((section) => `${section.id}${section.visivel ? "" : " (escondida)"}`),
        redeNoInicio: conteudo.particulas.redeNoInicio,
        destaqueAgentes: { ativo: conteudo.destaqueAgentes.ativo, efeito: conteudo.destaqueAgentes.efeito },
    }),
    publisherNames,
    auditEntity: "LandingPagePlataforma",
    logger: moduleFallbackLogger,
}

// A página pública e as páginas dos agentes leem o conteúdo sem criar a central de integrações.
configureLandingServer(LANDING_MODULE_OPTIONS)
