import { Types } from "mongoose"
import { configureGuiasServer, type GuideServerCatalog, type GuidesStore, type GuiasServerOptions, type StoredGuide, type StoredGuideVersion } from "@nandobfer/integracoes/guias/server"
import { dbConnect } from "@/lib/db"
import { Guide, GuideVersion, GuideView, type IGuide, type IGuideVersion } from "@/lib/db/models/Guide"
import { AssistantSession, type IAssistantSession } from "@/lib/db/models/Assistant"
import { User } from "@/lib/db/models/User"
import { DomainError } from "@/lib/auth/company-route"
import { moduleFallbackLogger } from "@/lib/integrations/module-logger"
import { publishSessionUpdated } from "@/features/assistant/server/sessions"
import { GUIDE_ROUTES, guideRouteByPattern, isGuideRoutePattern } from "../catalog/routes"
import { guideTargetById, targetAppliesTo, targetsForRoute } from "../catalog/targets"
import { guideRouteChain } from "../catalog/tab-routes"
import { GUIDE_SCHEMAS } from "../schemas"
import { matchGuideRoute } from "../utils/route-match"
import { ensureFactoryGuides } from "./guide-factory"

/**
 * Injeções do CRM no módulo `@nandobfer/integracoes/guias` (ZC-76): `guides`, `guide_versions` e `guide_views` (índices
 * únicos de `rota` não arquivada e de `{ guideId, versao }`), o catálogo de telas e elementos do Zaturno (com as abas por
 * caminho), os guias de fábrica e a conversa do guia no agente assistente, aberta quando a pessoa abre o guia.
 */

const isDuplicateKey = (error: unknown) => (error as { code?: unknown } | null)?.code === 11000
const objectId = (id: string) => (Types.ObjectId.isValid(id) ? new Types.ObjectId(id) : null)

function toStored(guide: IGuide): StoredGuide {
    return {
        id: String(guide._id),
        rota: guide.rota,
        ativo: guide.ativo,
        arquivado: guide.arquivado,
        versaoAtiva: guide.versaoAtiva ?? null,
        ultimaVersao: guide.ultimaVersao ?? 0,
        rev: guide.rev ?? 0,
        rascunho: guide.rascunho ?? null,
        rascunhoPor: guide.rascunhoPor ?? null,
        rascunhoEm: guide.rascunhoEm ?? null,
        alvosAusentes: guide.alvosAusentes ?? [],
    }
}

const toStoredVersion = (record: IGuideVersion): StoredGuideVersion => ({ ...record, guideId: String(record.guideId) })

export const guidesStore: GuidesStore = {
    async list(situacao) {
        await dbConnect()
        const filter = situacao === "arquivados" ? { arquivado: true } : situacao === "ativos" ? { arquivado: false, ativo: true } : situacao === "inativos" ? { arquivado: false, ativo: false } : {}
        return (await Guide.find(filter).sort({ rota: 1 }).limit(500).lean<IGuide[]>()).map(toStored)
    },
    async find(id) {
        const _id = objectId(id)
        if (!_id) return null
        await dbConnect()
        const guide = await Guide.findById(_id).lean<IGuide>()
        return guide ? toStored(guide) : null
    },
    async findActiveByRoute(rota) {
        await dbConnect()
        const guide = await Guide.findOne({ rota, ativo: true, arquivado: false }).lean<IGuide>()
        return guide ? toStored(guide) : null
    },
    async routesInUse() {
        await dbConnect()
        const guides = await Guide.find({ arquivado: false }).select({ rota: 1 }).lean<Pick<IGuide, "_id" | "rota">[]>()
        return guides.map((guide) => ({ rota: guide.rota, id: String(guide._id) }))
    },
    async create(record) {
        await dbConnect()
        try {
            const doc = await Guide.create({ rota: record.rota, rascunho: record.rascunho, rascunhoPor: record.rascunhoPor, rascunhoEm: new Date(), criadoPor: record.criadoPor })
            return toStored(doc.toObject() as IGuide)
        } catch (error) {
            if (isDuplicateKey(error)) return null
            throw error
        }
    },
    async update(id, rev, set) {
        const _id = objectId(id)
        if (!_id) return null
        await dbConnect()
        try {
            const updated = await Guide.findOneAndUpdate({ _id, rev }, { $set: set, $inc: { rev: 1 } }, { new: true }).lean<IGuide>()
            return updated ? toStored(updated) : null
        } catch (error) {
            if (isDuplicateKey(error)) return "duplicate"
            throw error
        }
    },
    async versions(guideId, limit) {
        await dbConnect()
        return (await GuideVersion.find({ guideId: objectId(guideId) }).sort({ versao: -1 }).limit(limit).lean<IGuideVersion[]>()).map(toStoredVersion)
    },
    async versionsByPairs(pairs) {
        await dbConnect()
        return (await GuideVersion.find({ $or: pairs.map((pair) => ({ guideId: objectId(pair.guideId), versao: pair.versao })) }).lean<IGuideVersion[]>()).map(toStoredVersion)
    },
    async findVersion(guideId, versao) {
        await dbConnect()
        const record = await GuideVersion.findOne({ guideId: objectId(guideId), versao }).lean<IGuideVersion>()
        return record ? toStoredVersion(record) : null
    },
    async createVersion(record) {
        await dbConnect()
        try {
            await GuideVersion.create({ ...record, guideId: new Types.ObjectId(record.guideId), notas: record.notas ?? "", reexibir: Boolean(record.reexibir) })
            return true
        } catch (error) {
            if (isDuplicateKey(error)) return false
            throw error
        }
    },
    async findView(userId, guideId) {
        const _id = objectId(guideId)
        if (!_id) return null
        await dbConnect()
        return GuideView.findOne({ userId, guideId: _id }).lean()
    },
    async markViewed(userId, guideId, versao, at) {
        await dbConnect()
        await GuideView.updateOne({ userId, guideId: objectId(guideId) }, { $max: { versaoVista: versao }, $set: { ultimaVez: at }, $setOnInsert: { primeiraVez: at } }, { upsert: true })
    },
    async recordMissingTarget(guideId, alvo, versao, at, max) {
        await dbConnect()
        const _id = objectId(guideId)
        const bump = () => Guide.updateOne({ _id, alvosAusentes: { $elemMatch: { alvo, versao } } }, { $set: { "alvosAusentes.$.ultimaVez": at }, $inc: { "alvosAusentes.$.vezes": 1 } })
        if ((await bump()).matchedCount > 0) return
        // Entrada nova só se ninguém a criou entre as duas operações (relatos concorrentes): senão, soma na existente.
        const pushed = await Guide.updateOne({ _id, alvosAusentes: { $not: { $elemMatch: { alvo, versao } } } }, { $push: { alvosAusentes: { $each: [{ alvo, versao, ultimaVez: at, vezes: 1 }], $slice: -max } } })
        if (pushed.matchedCount === 0) await bump()
    },
    async publisherNames(ids) {
        const valid = [...new Set(ids)].filter((id) => /^[a-f\d]{24}$/i.test(id))
        if (!valid.length) return new Map()
        const users = await User.find({ _id: { $in: valid } }).select({ nome: 1 }).lean()
        return new Map(users.map((user) => [String(user._id), user.nome]))
    },
}

export const guidesCatalog: GuideServerCatalog = {
    routes: () => GUIDE_ROUTES,
    isRoutePattern: isGuideRoutePattern,
    routeTitle: (rota) => guideRouteByPattern(rota)?.titulo ?? rota,
    routeScope: (rota) => guideRouteByPattern(rota)?.escopo ?? "global",
    matchRoute: (caminho) => matchGuideRoute(caminho)?.padrao ?? null,
    routeChain: guideRouteChain,
    targetsForRoute: (rota) => targetsForRoute(rota).map((target) => ({ id: target.id, caminho: target.caminho, rota: target.rota, abridor: target.abridor ?? null })),
    targetPath: (id) => guideTargetById(id)?.caminho,
    targetAppliesTo: (id, rota) => {
        const target = guideTargetById(id)
        return Boolean(target && targetAppliesTo(target, rota))
    },
}

/** Garante a sessão do guia no assistente (uma por pessoa e guia) e avisa a lista de conversas. Devolve o id da sessão. */
async function openGuideSession({ guide, userId, companyId }: { guide: { id: string; conteudo: { titulo: string } }; userId: string; companyId: string | null }): Promise<{ sessaoId: string }> {
    const now = new Date()
    const filter = { userId: new Types.ObjectId(userId), tipo: "guia" as const, guiaId: new Types.ObjectId(guide.id) }
    const update = {
        $set: { title: guide.conteudo.titulo, titleSource: "manual" as const, archived: false, lastMessageAt: now },
        $setOnInsert: { companyId: companyId ? new Types.ObjectId(companyId) : null, summary: "", status: "idle" as const, messageCount: 0, nextSeq: 0 },
    }
    let session: IAssistantSession | null
    try {
        session = await AssistantSession.findOneAndUpdate(filter, update, { upsert: true, new: true }).lean<IAssistantSession>()
    } catch (error) {
        // Duas abas abrindo ao mesmo tempo: o índice único deixa uma só; a outra relê.
        if ((error as { code?: unknown })?.code !== 11000) throw error
        session = await AssistantSession.findOne(filter).lean<IAssistantSession>()
    }
    if (!session) throw new DomainError(500, "Não foi possível abrir o guia agora.", "INTERNAL")
    await publishSessionUpdated(userId, String(session._id)).catch(() => undefined)
    return { sessaoId: String(session._id) }
}

export const GUIAS_MODULE_OPTIONS: GuiasServerOptions<{ sessaoId: string }> = {
    store: guidesStore,
    catalog: guidesCatalog,
    schemas: GUIDE_SCHEMAS,
    ensureFactory: ensureFactoryGuides,
    onOpened: openGuideSession,
    logger: moduleFallbackLogger,
}

// A exibição do guia na tela (`/api/guides/*`) usa o módulo sem criar a central de integrações.
configureGuiasServer(GUIAS_MODULE_OPTIONS)
