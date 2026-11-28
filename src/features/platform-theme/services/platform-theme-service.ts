import { cache } from "react"
import { dbConnect } from "@/lib/db"
import { PlatformTheme, PLATFORM_THEME_ID, type IPlatformTheme } from "@/lib/db/models/PlatformTheme"
import * as tema from "@nandobfer/integracoes/tema/server"
import { PLATFORM_ASSETS, type PlatformAsset, type PlatformAssetVersions } from "@/lib/platform-theme/assets"
import type { AuthContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import type { PlatformThemeColorValues } from "../schemas"
import type { PlatformThemeSettingsDto } from "../types"

/**
 * Tema da plataforma (integração "Tema", ZC-3): cor primária e arquivos de marca, pelo módulo
 * `@nandobfer/integracoes/tema` (ZC-71) com as injeções do CRM (`./module.ts`). Recurso GLOBAL (sem empresa). Toda
 * gravação é auditada (`TemaPlataforma`) e avisa todas as telas abertas pelo canal `private-platform-theme`, que
 * recarregam o layout. O estado lido pelo layout raiz (`getPlatformThemeState`) fica aqui: uma leitura por requisição.
 */

type Actor = Pick<AuthContext, "userId" | "authId">

const log = () => loggerFor({ module: "platform-theme" })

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

/** A central (e o módulo com as injeções do CRM) sobe no primeiro uso. */
const ready = () => import("@/lib/integrations/runtime")

export async function getPlatformThemeSettings(): Promise<PlatformThemeSettingsDto> {
    await ready()
    return (await tema.getThemeSettings()) as PlatformThemeSettingsDto
}

/** Arquivo enviado para a rota pública (`null` = vale o padrão de fábrica). */
export async function getPlatformAssetFile(asset: PlatformAsset): Promise<{ key: string; contentType: string } | null> {
    await ready()
    return tema.getThemeAssetFile(asset)
}

/** Troca a cor primária (`null` = cor de fábrica). Versão otimista: 409 quando outra pessoa salvou antes. */
export async function updatePlatformThemeColor(input: PlatformThemeColorValues, actor: Actor): Promise<{ primaria: string | null; version: number }> {
    await ready()
    return tema.updateThemeColor(input, actor.userId)
}

/** Envia um arquivo de marca (PNG/JPG/SVG/WEBP até 1 MB) para `platform/brand/{arquivo}-{timestamp}.{ext}`. */
export async function uploadPlatformAsset(asset: PlatformAsset, file: File, actor: Actor): Promise<PlatformThemeSettingsDto> {
    await ready()
    return (await tema.uploadThemeAsset(asset, file, actor.userId)) as PlatformThemeSettingsDto
}

/** Volta o arquivo ao padrão de fábrica (apaga o enviado do storage). */
export async function resetPlatformAsset(asset: PlatformAsset, actor: Actor): Promise<PlatformThemeSettingsDto> {
    await ready()
    return (await tema.resetThemeAsset(asset, actor.userId)) as PlatformThemeSettingsDto
}
