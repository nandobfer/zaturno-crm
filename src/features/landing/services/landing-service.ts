import { dbConnect } from "@/lib/db"
import { LandingVersion, type ILandingVersion } from "@/lib/db/models/LandingVersion"
import { User } from "@/lib/db/models/User"
import { DomainError } from "@/lib/auth/company-route"
import type { AuthContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { integrationChannel } from "@/lib/pusher/channel-names"
import { publishToChannels } from "@/lib/pusher/channels"
import { LANDING_CONFLICT_MESSAGE, LANDING_PUBLISHED_EVENT, LANDING_UNCHANGED_MESSAGE } from "../constants"
import { DEFAULT_LANDING_CONTENT } from "../content"
import { storedLandingContentSchema, type LandingContent } from "../schemas"
import { sameLandingContent } from "../utils/landing-content"
import type { LandingOverviewDto, LandingVersionDto, LandingVersionSummary } from "../types"

/**
 * Página de apresentação (integração "Landing Page", ZC-14; mesmas regras de versão de Termos e privacidade). Recurso
 * GLOBAL da plataforma, sem empresa. Cada publicação gera uma versão imutável com o conteúdo inteiro; restaurar uma
 * versão antiga é publicá-la de novo como versão nova, sem apagar nada do histórico.
 */

type Actor = Pick<AuthContext, "userId" | "authId">

const log = () => loggerFor({ module: "landing" })

/** Conteúdo gravado passa pelo schema; inválido (ex.: schema mudou depois) vira o de fábrica, com aviso no log. */
function normalize(record: Pick<ILandingVersion, "versao" | "conteudo">): LandingContent {
    const parsed = storedLandingContentSchema.safeParse(record.conteudo)
    if (parsed.success) return parsed.data
    log().warn({ versao: record.versao, issues: parsed.error.issues.length }, "[landing] Conteúdo da versão inválido; usando o de fábrica")
    return DEFAULT_LANDING_CONTENT
}

async function publisherNames(ids: string[]): Promise<Map<string, string>> {
    const valid = [...new Set(ids)].filter((id) => /^[a-f\d]{24}$/i.test(id))
    if (!valid.length) return new Map()
    const users = await User.find({ _id: { $in: valid } }).select({ nome: 1 }).lean()
    return new Map(users.map((user) => [String(user._id), user.nome]))
}

function summary(record: ILandingVersion, names: Map<string, string>): LandingVersionSummary {
    return {
        versao: record.versao,
        publicadoEm: new Date(record.publicadoEm).toISOString(),
        publicadoPor: record.publicadoPor,
        publicadoPorNome: names.get(record.publicadoPor) ?? null,
        notas: record.notas ?? "",
    }
}

function full(record: ILandingVersion, names: Map<string, string>): LandingVersionDto {
    return { ...summary(record, names), conteudo: normalize(record) }
}

/**
 * Conteúdo da página pública: o da versão vigente ou, sem publicação, o de fábrica. NUNCA lança: com o banco fora do
 * ar a página continua no ar, com o conteúdo de fábrica.
 */
export async function getPublicLandingContent(): Promise<LandingContent> {
    try {
        await dbConnect()
        const record = await LandingVersion.findOne().sort({ versao: -1 }).lean()
        return record ? normalize(record) : DEFAULT_LANDING_CONTENT
    } catch (error) {
        log().warn({ err: error }, "[landing] Falha ao ler a versão vigente; usando o conteúdo de fábrica")
        return DEFAULT_LANDING_CONTENT
    }
}

export async function getLandingVersion(versao: number): Promise<LandingVersionDto | null> {
    await dbConnect()
    const record = await LandingVersion.findOne({ versao }).lean()
    if (!record) return null
    return full(record, await publisherNames([record.publicadoPor]))
}

/** Vigente + histórico (as 200 últimas), para o card da integração. */
export async function getLandingOverview(): Promise<LandingOverviewDto> {
    await dbConnect()
    const records = await LandingVersion.find().sort({ versao: -1 }).limit(200).lean()
    const names = await publisherNames(records.map((record) => record.publicadoPor))
    const current = records[0]
    return { vigente: current ? full(current, names) : null, historico: records.map((record) => summary(record, names)) }
}

const isDuplicateKey = (error: unknown) => (error as { code?: unknown } | null)?.code === 11000

/**
 * Publica uma nova versão (imutável). 400 com o conteúdo igual ao da vigente (ou, sem publicação, ao de fábrica); 409
 * quando outra publicação ganhou a corrida (índice único de `versao`). Audita e avisa o card em tempo real só depois
 * de gravar. A página pública passa a usar a nova versão no próximo carregamento.
 */
export async function publishLandingVersion(input: { conteudo: LandingContent; notas: string }, actor: Actor): Promise<{ versao: number }> {
    await dbConnect()
    const previous = await LandingVersion.findOne().sort({ versao: -1 }).lean()
    const current = previous ? normalize(previous) : DEFAULT_LANDING_CONTENT
    if (sameLandingContent(current, input.conteudo)) throw new DomainError(400, LANDING_UNCHANGED_MESSAGE, "LANDING_UNCHANGED")
    const versao = (previous?.versao ?? 0) + 1
    try {
        await LandingVersion.create({ versao, conteudo: input.conteudo, notas: input.notas, publicadoPor: actor.userId, publicadoEm: new Date() })
    } catch (error) {
        if (isDuplicateKey(error)) throw new DomainError(409, LANDING_CONFLICT_MESSAGE, "VERSION_CONFLICT")
        throw error
    }
    await recordAudit({
        userId: actor.userId,
        authId: actor.authId,
        entidade: "LandingPagePlataforma",
        entidadeId: String(versao),
        acao: "PUBLICAR",
        antes: { versao: previous?.versao ?? 0 },
        depois: {
            versao,
            notas: input.notas,
            secoes: input.conteudo.secoes.map((section) => `${section.id}${section.visivel ? "" : " (escondida)"}`),
            redeNoInicio: input.conteudo.particulas.redeNoInicio,
            destaqueAgentes: { ativo: input.conteudo.destaqueAgentes.ativo, efeito: input.conteudo.destaqueAgentes.efeito },
        },
    })
    log().info({ by: actor.userId, versao }, "[landing] Nova versão da página de apresentação publicada")
    try {
        await publishToChannels([integrationChannel("landing")], LANDING_PUBLISHED_EVENT, { versao })
    } catch (error) {
        log().warn({ err: error }, "[landing] Falha ao avisar a publicação em tempo real")
    }
    return { versao }
}
