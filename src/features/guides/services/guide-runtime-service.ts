import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Guide, GuideVersion, GuideView, type IGuide } from "@/lib/db/models/Guide"
import { AssistantSession, type IAssistantSession } from "@/lib/db/models/Assistant"
import { DomainError } from "@/lib/auth/company-route"
import { publishSessionUpdated } from "@/features/assistant/server/sessions"
import { GUIDE_MESSAGES } from "../constants"
import { matchGuideRoute } from "../utils/route-match"
import { guideRouteChain } from "../catalog/tab-routes"
import type { GuideCurrentDto, GuideRuntimeDto } from "../types"
import { guideLog, normalizeContent } from "./guide-mappers"
import { ensureFactoryGuides } from "./guide-factory"

/**
 * Guias na tela da pessoa (ZC-24). Vale para todo usuário logado; a marca "já viu" é por pessoa e por guia (qualquer
 * dispositivo ou empresa) e guarda a maior versão vista. Exibição automática: nunca viu, ou a versão ativa foi
 * publicada com "Mostrar de novo" e é posterior à vista (reativar uma versão antiga nunca reexibe).
 */

const MISSING_TARGETS_MAX = 50

async function activeRuntime(guide: IGuide): Promise<{ runtime: GuideRuntimeDto; reexibir: boolean } | null> {
    if (!guide.ativo || guide.arquivado || guide.versaoAtiva == null) return null
    const record = await GuideVersion.findOne({ guideId: guide._id, versao: guide.versaoAtiva }).lean()
    const conteudo = record ? normalizeContent(record.conteudo, { guideId: String(guide._id), versao: record.versao }) : null
    if (!record || !conteudo) return null
    return { runtime: { id: String(guide._id), rota: guide.rota, versao: record.versao, conteudo }, reexibir: Boolean(record.reexibir) }
}

export function shouldAutoShow(view: { versaoVista: number } | null, active: { versao: number; reexibir: boolean }): boolean {
    if (!view) return true
    return active.reexibir && active.versao > view.versaoVista
}

/**
 * Guia ativo da tela (pelo caminho real) e se ele abre sozinho. Numa aba com caminho próprio (ZC-27) vale o guia da
 * aba; sem ele, o da tela (reserva). Nunca lança: erro vira "sem guia" e vai para o log.
 */
export async function getCurrentGuide(caminho: string, userId: string): Promise<GuideCurrentDto> {
    const match = matchGuideRoute(caminho)
    if (!match) return { guia: null, exibirAgora: false }
    try {
        await ensureFactoryGuides()
        await dbConnect()
        let guide: IGuide | null = null
        let active: Awaited<ReturnType<typeof activeRuntime>> = null
        for (const rota of guideRouteChain(match.padrao)) {
            guide = await Guide.findOne({ rota, ativo: true, arquivado: false }).lean<IGuide>()
            active = guide ? await activeRuntime(guide) : null
            if (active) break
        }
        if (!guide || !active) return { guia: null, exibirAgora: false }
        const view = await GuideView.findOne({ userId, guideId: guide._id }).lean()
        return { guia: active.runtime, exibirAgora: shouldAutoShow(view, { versao: active.runtime.versao, reexibir: active.reexibir }) }
    } catch (error) {
        guideLog().warn({ err: error, caminho }, "[guides] Falha ao ler o guia da tela; seguindo sem guia")
        return { guia: null, exibirAgora: false }
    }
}

/** Versão ativa para reabrir pela lista de sessões (inativo, arquivado ou inexistente → 404). */
export async function getRuntimeGuide(id: string): Promise<GuideRuntimeDto> {
    await dbConnect()
    if (!Types.ObjectId.isValid(id)) throw new DomainError(404, GUIDE_MESSAGES.notFound, "NOT_FOUND")
    const guide = await Guide.findById(id).lean<IGuide>()
    const active = guide ? await activeRuntime(guide) : null
    if (!active) throw new DomainError(404, GUIDE_MESSAGES.notFound, "NOT_FOUND")
    return active.runtime
}

/**
 * Guia aberto de fato na tela (nunca no prefetch): grava "já viu" com a maior versão e garante a sessão do guia no
 * assistente (uma por pessoa e guia). Devolve o id da sessão.
 */
export async function markGuideOpened(id: string, versao: number, userId: string, companyId: string | null): Promise<{ sessaoId: string }> {
    const runtime = await getRuntimeGuide(id)
    const guideId = new Types.ObjectId(runtime.id)
    const now = new Date()
    await GuideView.updateOne({ userId, guideId }, { $max: { versaoVista: Math.min(versao, runtime.versao) }, $set: { ultimaVez: now }, $setOnInsert: { primeiraVez: now } }, { upsert: true })
    const filter = { userId: new Types.ObjectId(userId), tipo: "guia" as const, guiaId: guideId }
    const update = {
        $set: { title: runtime.conteudo.titulo, titleSource: "manual" as const, archived: false, lastMessageAt: now },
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

/** Elementos do guia não encontrados na tela da pessoa: só os da versão ativa contam (aviso do editor). */
export async function reportMissingTargets(id: string, versao: number, alvos: readonly string[]): Promise<{ registrados: number }> {
    const runtime = await getRuntimeGuide(id)
    if (runtime.versao !== versao) return { registrados: 0 }
    const known = new Set(runtime.conteudo.passos.flatMap((step) => step.alvos))
    const valid = [...new Set(alvos)].filter((alvo) => known.has(alvo))
    const guideId = new Types.ObjectId(runtime.id)
    const now = new Date()
    const bump = (alvo: string) =>
        Guide.updateOne({ _id: guideId, alvosAusentes: { $elemMatch: { alvo, versao } } }, { $set: { "alvosAusentes.$.ultimaVez": now }, $inc: { "alvosAusentes.$.vezes": 1 } })
    for (const alvo of valid) {
        if ((await bump(alvo)).matchedCount > 0) continue
        // Entrada nova só se ninguém a criou entre as duas operações (relatos concorrentes): senão, soma na existente.
        const pushed = await Guide.updateOne(
            { _id: guideId, alvosAusentes: { $not: { $elemMatch: { alvo, versao } } } },
            { $push: { alvosAusentes: { $each: [{ alvo, versao, ultimaVez: now, vezes: 1 }], $slice: -MISSING_TARGETS_MAX } } },
        )
        if (pushed.matchedCount === 0) await bump(alvo)
    }
    if (valid.length) guideLog().warn({ guideId: runtime.id, versao, alvos: valid }, "[guides] Elemento do guia não encontrado na tela")
    return { registrados: valid.length }
}
