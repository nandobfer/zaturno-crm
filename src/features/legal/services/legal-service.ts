import { dbConnect } from "@/lib/db"
import { LegalVersion, type ILegalVersion } from "@/lib/db/models/LegalVersion"
import { User } from "@/lib/db/models/User"
import { DomainError } from "@/lib/auth/company-route"
import type { AuthContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { integrationChannel } from "@/lib/pusher/channel-names"
import { publishToChannels } from "@/lib/pusher/channels"
import { currentLegalVersion, resetLegalVersionCache } from "@/lib/auth/terms"
import { LEGAL_CONFLICT_MESSAGE, LEGAL_PUBLISHED_EVENT, LEGAL_VERSION_OUTDATED_CODE, LEGAL_VERSION_OUTDATED_MESSAGE } from "../constants"
import type { LegalPublishInput } from "../schemas"
import type { LegalOverviewDto, LegalVersionDto, LegalVersionSummary, MyLegalDto } from "../types"

/**
 * Termos de uso e política de privacidade (integração "Termos e privacidade", ZC-9; cópia das regras do Ciliar).
 * Recurso GLOBAL da plataforma, sem empresa. Cada publicação gera uma versão imutável; a partir dela todo usuário
 * (inclusive quem publicou) precisa aceitar a nova versão para usar o app. O aceite é sempre do usuário REAL.
 */

type Actor = Pick<AuthContext, "userId" | "authId">

const log = () => loggerFor({ module: "legal" })

async function publisherNames(ids: string[]): Promise<Map<string, string>> {
    const valid = [...new Set(ids)].filter((id) => /^[a-f\d]{24}$/i.test(id))
    if (!valid.length) return new Map()
    const users = await User.find({ _id: { $in: valid } }).select({ nome: 1 }).lean()
    return new Map(users.map((user) => [String(user._id), user.nome]))
}

function summary(record: ILegalVersion, names: Map<string, string>): LegalVersionSummary {
    return {
        versao: record.versao,
        publicadoEm: new Date(record.publicadoEm).toISOString(),
        publicadoPor: record.publicadoPor,
        publicadoPorNome: names.get(record.publicadoPor) ?? null,
        notas: record.notas ?? "",
    }
}

function full(record: ILegalVersion, names: Map<string, string>): LegalVersionDto {
    return { ...summary(record, names), termosDeUso: record.termosDeUso, politicaPrivacidade: record.politicaPrivacidade }
}

export async function getLegalVersion(versao: number): Promise<LegalVersionDto | null> {
    await dbConnect()
    const record = await LegalVersion.findOne({ versao }).lean()
    if (!record) return null
    return full(record, await publisherNames([record.publicadoPor]))
}

/** Versão vigente (texto completo) ou `null` sem publicação. Pública: `/termos` e `/privacidade`. */
export async function getCurrentLegal(): Promise<LegalVersionDto | null> {
    await dbConnect()
    const record = await LegalVersion.findOne().sort({ versao: -1 }).lean()
    if (!record) return null
    return full(record, await publisherNames([record.publicadoPor]))
}

/** Vigente + histórico (as 200 últimas), para o card da integração. */
export async function getLegalOverview(): Promise<LegalOverviewDto> {
    await dbConnect()
    const records = await LegalVersion.find().sort({ versao: -1 }).limit(200).lean()
    const names = await publisherNames(records.map((record) => record.publicadoPor))
    const current = records[0]
    return { vigente: current ? full(current, names) : null, historico: records.map((record) => summary(record, names)) }
}

const isDuplicateKey = (error: unknown) => (error as { code?: unknown } | null)?.code === 11000

/**
 * Publica uma nova versão (imutável). 400 com textos iguais aos da vigente; 409 quando outra publicação ganhou a
 * corrida (índice único de `versao`). Audita e avisa o card em tempo real só depois de gravar.
 */
export async function publishLegalVersion(input: Required<LegalPublishInput>, actor: Actor): Promise<{ versao: number }> {
    await dbConnect()
    const previous = await LegalVersion.findOne().sort({ versao: -1 }).lean()
    if (previous && previous.termosDeUso === input.termosDeUso && previous.politicaPrivacidade === input.politicaPrivacidade) {
        throw new DomainError(400, "Os textos são iguais aos da versão vigente", "LEGAL_UNCHANGED")
    }
    const versao = (previous?.versao ?? 0) + 1
    try {
        await LegalVersion.create({ versao, termosDeUso: input.termosDeUso, politicaPrivacidade: input.politicaPrivacidade, notas: input.notas, publicadoPor: actor.userId, publicadoEm: new Date() })
    } catch (error) {
        if (isDuplicateKey(error)) throw new DomainError(409, LEGAL_CONFLICT_MESSAGE, "VERSION_CONFLICT")
        throw error
    }
    resetLegalVersionCache()
    await recordAudit({
        userId: actor.userId,
        authId: actor.authId,
        entidade: "TermosPlataforma",
        entidadeId: String(versao),
        acao: "PUBLICAR",
        antes: { versao: previous?.versao ?? 0 },
        depois: { versao, notas: input.notas, tamanhoTermos: input.termosDeUso.length, tamanhoPrivacidade: input.politicaPrivacidade.length },
    })
    log().info({ by: actor.userId, versao }, "[legal] Nova versão dos termos publicada")
    try {
        await publishToChannels([integrationChannel("termos")], LEGAL_PUBLISHED_EVENT, { versao })
    } catch (error) {
        log().warn({ err: error }, "[legal] Falha ao avisar a publicação em tempo real")
    }
    return { versao }
}

/** Situação do usuário REAL diante da versão vigente. */
export async function getMyLegal(auth: Pick<AuthContext, "userId">): Promise<MyLegalDto> {
    await dbConnect()
    const [user, vigente] = await Promise.all([User.findById(auth.userId).select({ aceiteTermos: 1 }).lean(), getCurrentLegal()])
    const aceite = user?.aceiteTermos ?? null
    return {
        vigente,
        versaoAceita: aceite?.versao ?? null,
        aceitoEm: aceite?.aceitoEm ? new Date(aceite.aceitoEm).toISOString() : null,
        aceiteNecessario: Boolean(vigente) && aceite?.versao !== vigente!.versao,
    }
}

/** Registra o aceite da versão vigente pelo usuário REAL (nunca o alvo de uma simulação). 409 se não for a vigente. */
export async function acceptLegal(versao: number, auth: Actor): Promise<{ versao: number; aceitoEm: string }> {
    const current = await currentLegalVersion({ fresh: true })
    if (current < 1 || versao !== current) throw new DomainError(409, LEGAL_VERSION_OUTDATED_MESSAGE, LEGAL_VERSION_OUTDATED_CODE)
    const aceitoEm = new Date()
    const before = await User.findById(auth.userId).select({ aceiteTermos: 1 }).lean()
    const result = await User.updateOne({ _id: auth.userId, ativo: { $ne: false } }, { $set: { aceiteTermos: { versao, aceitoEm } } })
    if (!result.matchedCount) throw new DomainError(401, "Sessão expirada", "UNAUTHENTICATED")
    await recordAudit({
        userId: auth.userId,
        authId: auth.authId,
        entidade: "Usuario",
        entidadeId: auth.userId,
        acao: "ACEITAR",
        antes: { aceiteTermos: before?.aceiteTermos ? { versao: before.aceiteTermos.versao } : null },
        depois: { aceiteTermos: { versao, aceitoEm: aceitoEm.toISOString() } },
    })
    log().info({ userId: auth.userId, versao }, "[legal] Termos aceitos")
    return { versao, aceitoEm: aceitoEm.toISOString() }
}
