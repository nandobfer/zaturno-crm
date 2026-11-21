import { cache } from "react"
import { dbConnect } from "@/lib/db"
import { PlatformTheme, PLATFORM_THEME_ID, type IPlatformTheme } from "@/lib/db/models/PlatformTheme"
import {
    PLATFORM_ASSET_INFO,
    PLATFORM_ASSET_MAX_BYTES,
    PLATFORM_ASSET_TYPES,
    PLATFORM_ASSETS,
    platformAssetUrl,
    type PlatformAsset,
    type PlatformAssetVersions,
} from "@/lib/platform-theme/assets"
import { DomainError } from "@/lib/auth/company-route"
import type { AuthContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { PLATFORM_THEME_CHANNEL } from "@/lib/pusher/channel-names"
import { publishToChannels } from "@/lib/pusher/channels"
import { deleteFile, uploadFile } from "@/lib/storage/s3"
import { PLATFORM_THEME_UPDATED_EVENT } from "../constants"
import type { PlatformThemeColorValues } from "../schemas"
import type { PlatformThemeSettingsDto } from "../types"

/**
 * Tema da plataforma (integração "Tema", ZC-3): cor primária e arquivos de marca. Recurso GLOBAL (sem
 * empresa). Toda gravação é auditada (`TemaPlataforma`) e avisa todas as telas abertas pelo canal
 * `private-platform-theme`, que recarregam o layout.
 */

type Actor = Pick<AuthContext, "userId" | "authId">

const log = () => loggerFor({ module: "platform-theme" })

const CONFLICT_MESSAGE = "O tema foi alterado por outra pessoa. Recarregue e revise antes de salvar."

/** O que o layout raiz precisa: a cor (ou `null`) e a versão de cada arquivo enviado. */
export interface PlatformThemeState {
    primaria: string | null
    versions: PlatformAssetVersions
}

const EMPTY_STATE: PlatformThemeState = { primaria: null, versions: {} }

function versionsOf(doc: Pick<IPlatformTheme, "assets"> | null): PlatformAssetVersions {
    const versions: PlatformAssetVersions = {}
    for (const asset of PLATFORM_ASSETS) {
        const stored = doc?.assets?.[asset]
        if (stored?.key) versions[asset] = new Date(stored.atualizadoEm).toISOString()
    }
    return versions
}

async function loadDoc(): Promise<IPlatformTheme | null> {
    await dbConnect()
    return PlatformTheme.findById(PLATFORM_THEME_ID).lean<IPlatformTheme>()
}

/**
 * Tema salvo, lido uma vez por requisição (sem o cache de 30 s das integrações, para o aviso em tempo real
 * já trazer o novo). Nunca lança: banco fora do ar = tema de fábrica.
 */
export const getPlatformThemeState = cache(async (): Promise<PlatformThemeState> => {
    try {
        const doc = await loadDoc()
        return { primaria: doc?.primaria ?? null, versions: versionsOf(doc) }
    } catch (error) {
        log().warn({ err: error instanceof Error ? error.message : error }, "[platform-theme] Tema indisponível; usando o de fábrica")
        return EMPTY_STATE
    }
})

export async function getPlatformThemeSettings(): Promise<PlatformThemeSettingsDto> {
    const doc = await loadDoc()
    const versions = versionsOf(doc)
    const assets = Object.fromEntries(
        PLATFORM_ASSETS.map((asset) => [asset, { url: platformAssetUrl(asset, versions), personalizado: Boolean(versions[asset]), atualizadoEm: versions[asset] ?? null }]),
    ) as PlatformThemeSettingsDto["assets"]
    return { primaria: doc?.primaria ?? null, version: doc?.version ?? 0, assets }
}

/** Arquivo enviado para a rota pública (`null` = vale o padrão de fábrica). */
export async function getPlatformAssetFile(asset: PlatformAsset): Promise<{ key: string; contentType: string } | null> {
    const doc = await loadDoc()
    const stored = doc?.assets?.[asset]
    return stored?.key ? { key: stored.key, contentType: stored.contentType } : null
}

async function publishPlatformThemeUpdated(version: number): Promise<void> {
    try {
        await publishToChannels([PLATFORM_THEME_CHANNEL], PLATFORM_THEME_UPDATED_EVENT, { version })
    } catch (error) {
        log().warn({ err: error }, "[platform-theme] Falha ao avisar a mudança do tema em tempo real")
    }
}

/** Troca a cor primária (`null` = cor de fábrica). Versão otimista: 409 quando outra pessoa salvou antes. */
export async function updatePlatformThemeColor(input: PlatformThemeColorValues, actor: Actor): Promise<{ primaria: string | null; version: number }> {
    const before = await loadDoc()
    const currentVersion = before?.version ?? 0
    if (currentVersion !== input.version) throw new DomainError(409, CONFLICT_MESSAGE, "VERSION_CONFLICT")
    const $set = { primaria: input.primaria, updatedBy: actor.userId, updatedAt: new Date() }
    const result = before
        ? await PlatformTheme.updateOne({ _id: PLATFORM_THEME_ID, version: input.version }, { $set, $inc: { version: 1 } })
        : await PlatformTheme.updateOne({ _id: PLATFORM_THEME_ID }, { $setOnInsert: { ...$set, assets: {}, version: 1 } }, { upsert: true })
    const applied = before ? result.matchedCount > 0 : result.upsertedCount > 0
    if (!applied) throw new DomainError(409, CONFLICT_MESSAGE, "VERSION_CONFLICT")

    const version = currentVersion + 1
    await recordAudit({
        userId: actor.userId,
        authId: actor.authId,
        entidade: "TemaPlataforma",
        entidadeId: PLATFORM_THEME_ID,
        acao: "ATUALIZAR",
        antes: { primaria: before?.primaria ?? null },
        depois: { primaria: input.primaria },
    })
    log().info({ by: actor.userId, primaria: input.primaria }, "[platform-theme] Cor primária alterada")
    await publishPlatformThemeUpdated(version)
    return { primaria: input.primaria, version }
}

async function removeStored(key: string | undefined): Promise<void> {
    if (!key) return
    try {
        await deleteFile(key)
    } catch (error) {
        log().warn({ err: error instanceof Error ? error.message : error, key }, "[platform-theme] Arquivo antigo não removido do storage")
    }
}

async function saveAsset(asset: PlatformAsset, value: IPlatformTheme["assets"][PlatformAsset], actor: Actor): Promise<PlatformThemeSettingsDto> {
    const before = await loadDoc()
    const previous = before?.assets?.[asset] ?? null
    await PlatformTheme.updateOne(
        { _id: PLATFORM_THEME_ID },
        // Sem `$inc` da versão: ela protege só a cor. Enviar um logo não pode descartar a cor que outra pessoa (ou a
        // mesma tela) ainda está editando, nem fazer o "Salvar" da cor dar 409.
        { $set: { [`assets.${asset}`]: value, updatedBy: actor.userId, updatedAt: new Date() } },
        { upsert: true },
    )
    if (previous?.key && previous.key !== value?.key) await removeStored(previous.key)
    await recordAudit({
        userId: actor.userId,
        authId: actor.authId,
        entidade: "TemaPlataforma",
        entidadeId: PLATFORM_THEME_ID,
        acao: "ATUALIZAR",
        antes: { [asset]: previous?.key ?? null },
        depois: { [asset]: value?.key ?? null },
    })
    log().info({ by: actor.userId, asset, key: value?.key ?? null }, value ? "[platform-theme] Arquivo de marca enviado" : "[platform-theme] Arquivo de marca restaurado ao padrão")
    const settings = await getPlatformThemeSettings()
    await publishPlatformThemeUpdated(settings.version)
    return settings
}

/** Envia um arquivo de marca (PNG/JPG/SVG/WEBP até 1 MB) para `platform/brand/{arquivo}-{timestamp}.{ext}`. */
export async function uploadPlatformAsset(asset: PlatformAsset, file: File, actor: Actor): Promise<PlatformThemeSettingsDto> {
    const extension = PLATFORM_ASSET_TYPES[file.type]
    if (!extension) throw new DomainError(400, "Formato não suportado: envie PNG, JPG, SVG ou WEBP", "INVALID_ASSET")
    if (file.size > PLATFORM_ASSET_MAX_BYTES) throw new DomainError(400, `${PLATFORM_ASSET_INFO[asset].label}: o arquivo deve ter no máximo 1 MB`, "INVALID_ASSET")
    const key = `platform/brand/${asset}-${Date.now()}.${extension}`
    await uploadFile(key, Buffer.from(await file.arrayBuffer()), file.type)
    return saveAsset(asset, { key, contentType: file.type, atualizadoEm: new Date() }, actor)
}

/** Volta o arquivo ao padrão de fábrica (apaga o enviado do storage). */
export async function resetPlatformAsset(asset: PlatformAsset, actor: Actor): Promise<PlatformThemeSettingsDto> {
    return saveAsset(asset, null, actor)
}
