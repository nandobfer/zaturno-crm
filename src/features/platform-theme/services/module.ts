import type { ThemeAssetInfo } from "@nandobfer/integracoes/tema"
import type { TemaServerOptions, ThemeStore } from "@nandobfer/integracoes/tema/server"
import { dbConnect } from "@/lib/db"
import { PlatformTheme, PLATFORM_THEME_ID, type IPlatformTheme } from "@/lib/db/models/PlatformTheme"
import { PLATFORM_ASSET_INFO, PLATFORM_ASSETS, platformAssetRoute, type PlatformAsset } from "@/lib/platform-theme/assets"
import { loggerFor } from "@/lib/logger"
import { PLATFORM_THEME_CHANNEL } from "@/lib/pusher/channel-names"
import { publishToChannels } from "@/lib/pusher/channels"
import { deleteFile, headFile, uploadFile } from "@/lib/storage/s3"
import { PLATFORM_THEME_UPDATED_EVENT } from "../constants"

/**
 * Injeções do CRM no módulo `@nandobfer/integracoes/tema` (ZC-71): o documento único `platform_theme` (versão
 * otimista só da cor), o storage S3 do projeto (`platform/brand/...`), os arquivos de marca da plataforma, a rota
 * pública dos arquivos e o aviso a todas as telas abertas pelo canal `private-platform-theme` (recarregam o layout).
 */

const log = () => loggerFor({ module: "platform-theme" })

/** Arquivos de marca no formato do módulo (id, textos, padrão de fábrica e a versão clara). */
export const PLATFORM_THEME_ASSETS: readonly ThemeAssetInfo[] = PLATFORM_ASSETS.map((id) => ({ id, ...PLATFORM_ASSET_INFO[id] }))

async function loadDoc(): Promise<IPlatformTheme | null> {
    await dbConnect()
    return PlatformTheme.findById(PLATFORM_THEME_ID).lean<IPlatformTheme>()
}

export const platformThemeStore: ThemeStore = {
    async read() {
        const doc = await loadDoc()
        if (!doc) return null
        return { primaria: doc.primaria ?? null, version: doc.version ?? 0, assets: (doc.assets ?? {}) as Partial<Record<string, IPlatformTheme["assets"][PlatformAsset]>> }
    },
    async writeColor(primaria, expectedVersion, actorId) {
        const before = await loadDoc()
        const $set = { primaria, updatedBy: actorId, updatedAt: new Date() }
        const result = before
            ? await PlatformTheme.updateOne({ _id: PLATFORM_THEME_ID, version: expectedVersion }, { $set, $inc: { version: 1 } })
            : await PlatformTheme.updateOne({ _id: PLATFORM_THEME_ID }, { $setOnInsert: { ...$set, assets: {}, version: 1 } }, { upsert: true })
        return before ? result.matchedCount > 0 : result.upsertedCount > 0
    },
    async writeAsset(asset, value, actorId) {
        await dbConnect()
        // Sem `$inc` da versão: ela protege só a cor. Enviar um logo não pode descartar a cor que outra pessoa (ou a
        // mesma tela) ainda está editando, nem fazer o "Salvar" da cor dar 409.
        await PlatformTheme.updateOne({ _id: PLATFORM_THEME_ID }, { $set: { [`assets.${asset}`]: value, updatedBy: actorId, updatedAt: new Date() } }, { upsert: true })
    },
}

export const TEMA_MODULE_OPTIONS: TemaServerOptions = {
    store: platformThemeStore,
    files: {
        async upload(key, body, contentType) {
            await uploadFile(key, body, contentType)
        },
        async remove(key) {
            await deleteFile(key)
        },
        async exists(key) {
            try {
                await headFile(key)
                return true
            } catch {
                return false
            }
        },
    },
    assets: PLATFORM_THEME_ASSETS,
    assetRoute: (asset, version) => platformAssetRoute(asset as PlatformAsset, version),
    keyPrefix: "platform/brand",
    auditEntity: "TemaPlataforma",
    auditEntityId: PLATFORM_THEME_ID,
    async onThemeChanged(version) {
        try {
            await publishToChannels([PLATFORM_THEME_CHANNEL], PLATFORM_THEME_UPDATED_EVENT, { version })
        } catch (error) {
            log().warn({ err: error }, "[platform-theme] Falha ao avisar a mudança do tema em tempo real")
        }
    },
}
