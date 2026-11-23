import { User } from "@/lib/db/models/User"
import type { IGuide, IGuideVersion } from "@/lib/db/models/Guide"
import { loggerFor } from "@/lib/logger"
import { guideRouteByPattern } from "../catalog/routes"
import { guideTargetById } from "../catalog/targets"
import { guideContentSchema, type GuideContent } from "../schemas"
import type { GuideDetailDto, GuideMissingTargetDto, GuideSummaryDto, GuideVersionDto, GuideVersionSummaryDto } from "../types"

export const guideLog = () => loggerFor({ module: "guides" })

/** Conteúdo gravado passa pelo schema; inválido (schema mudou, elemento saiu do catálogo) vira `null`, com aviso no log. */
export function normalizeContent(raw: unknown, context: Record<string, unknown>): GuideContent | null {
    if (raw == null) return null
    const parsed = guideContentSchema.safeParse(raw)
    if (parsed.success) return parsed.data
    guideLog().warn({ ...context, issues: parsed.error.issues.length }, "[guides] Conteúdo do guia inválido")
    return null
}

/** Mesmo conteúdo depois do schema (texto com trim e chaves em ordem estável). */
export function sameContent(a: unknown, b: unknown): boolean {
    const left = guideContentSchema.safeParse(a)
    const right = guideContentSchema.safeParse(b)
    return left.success && right.success && JSON.stringify(left.data) === JSON.stringify(right.data)
}

export async function publisherNames(ids: readonly string[]): Promise<Map<string, string>> {
    const valid = [...new Set(ids)].filter((id) => /^[a-f\d]{24}$/i.test(id))
    const names = new Map<string, string>([["sistema", "Sistema"]])
    if (!valid.length) return names
    const users = await User.find({ _id: { $in: valid } }).select({ nome: 1 }).lean()
    for (const user of users) names.set(String(user._id), user.nome)
    return names
}

export function versionSummary(record: IGuideVersion, names: Map<string, string>): GuideVersionSummaryDto {
    return {
        versao: record.versao,
        publicadoEm: new Date(record.publicadoEm).toISOString(),
        publicadoPor: record.publicadoPor,
        publicadoPorNome: names.get(record.publicadoPor) ?? null,
        notas: record.notas ?? "",
        reexibir: Boolean(record.reexibir),
    }
}

export function versionFull(record: IGuideVersion, names: Map<string, string>): GuideVersionDto | null {
    const conteudo = normalizeContent(record.conteudo, { guideId: String(record.guideId), versao: record.versao })
    return conteudo ? { ...versionSummary(record, names), conteudo } : null
}

export const routeTitle = (rota: string) => guideRouteByPattern(rota)?.titulo ?? rota

export function guideSummary(guide: IGuide, active: IGuideVersion | null, names: Map<string, string>): GuideSummaryDto {
    const draft = normalizeContent(guide.rascunho, { guideId: String(guide._id) })
    const activeContent = active ? normalizeContent(active.conteudo, { guideId: String(guide._id), versao: active.versao }) : null
    return {
        id: String(guide._id),
        rota: guide.rota,
        rotaTitulo: routeTitle(guide.rota),
        titulo: activeContent?.titulo ?? draft?.titulo ?? routeTitle(guide.rota),
        ativo: guide.ativo,
        arquivado: guide.arquivado,
        versaoAtiva: guide.versaoAtiva,
        publicadoEm: active ? new Date(active.publicadoEm).toISOString() : null,
        publicadoPorNome: active ? (names.get(active.publicadoPor) ?? null) : null,
        temRascunho: guide.rascunho != null,
        alvosAusentes: (guide.alvosAusentes ?? []).filter((item) => item.versao === guide.versaoAtiva).length,
        rev: guide.rev,
    }
}

function missingTargets(guide: IGuide, vigente: GuideVersionDto | null): GuideMissingTargetDto[] {
    return (guide.alvosAusentes ?? [])
        .filter((item) => item.versao === guide.versaoAtiva)
        .map((item) => ({
            alvo: item.alvo,
            caminho: guideTargetById(item.alvo)?.caminho ?? item.alvo,
            versao: item.versao,
            ultimaVez: new Date(item.ultimaVez).toISOString(),
            vezes: item.vezes,
            passos: (vigente?.conteudo.passos ?? []).filter((step) => step.alvos.includes(item.alvo)).map((step) => step.titulo),
        }))
}

export function guideDetail(guide: IGuide, versions: IGuideVersion[], names: Map<string, string>): GuideDetailDto {
    const activeRecord = versions.find((version) => version.versao === guide.versaoAtiva) ?? null
    const vigente = activeRecord ? versionFull(activeRecord, names) : null
    return {
        id: String(guide._id),
        rota: guide.rota,
        rotaTitulo: routeTitle(guide.rota),
        escopo: guideRouteByPattern(guide.rota)?.escopo ?? "global",
        ativo: guide.ativo,
        arquivado: guide.arquivado,
        versaoAtiva: guide.versaoAtiva,
        rev: guide.rev,
        rascunho: normalizeContent(guide.rascunho, { guideId: String(guide._id) }),
        rascunhoEm: guide.rascunhoEm ? new Date(guide.rascunhoEm).toISOString() : null,
        vigente,
        historico: versions.map((version) => versionSummary(version, names)),
        alvosAusentes: missingTargets(guide, vigente),
    }
}

/** Resumo do conteúdo para a auditoria (nunca o JSON inteiro). */
export function contentDigest(content: GuideContent | null): Record<string, unknown> {
    if (!content) return { titulo: null, passos: 0 }
    return {
        titulo: content.titulo,
        passos: content.passos.length,
        alvos: [...new Set(content.passos.flatMap((step) => step.alvos))],
        acoes: content.passos.flatMap((step) => step.acoes.map((action) => action.destino + action.complemento)),
    }
}
