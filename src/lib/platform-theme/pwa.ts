/**
 * App instalável (PWA, ZC-49): identidade, ícones e cores do Zaturno instalado no celular, a partir da integração
 * Tema (ícone com fundo e cor primária). Módulo puro: usado pelo manifest, pelo layout raiz e pelos componentes de
 * cliente do PWA.
 */

import type { ThemeMode } from "@/lib/zaturno/theme-mode"
import { derivePlatformTheme } from "./derive"
import type { PlatformAssetVersions } from "./assets"

/** Identidade fixa do app instalado: trocar o início do app não pode virar "outro app" no celular. */
export const PWA_APP_ID = "/zaturno-crm"

export const PWA_NAME = "Zaturno"
export const PWA_DESCRIPTION = "CRM multiempresa: funil, atendimento WhatsApp, campanhas e ofertas"

export interface PwaIconVariant {
    size: number
    /** Ícone com área segura (o sistema recorta em círculo, gota ou quadrado arredondado). */
    maskable: boolean
}

export const PWA_ICON_VARIANTS = {
    "192": { size: 192, maskable: false },
    "512": { size: 512, maskable: false },
    "maskable-512": { size: 512, maskable: true },
    "apple-180": { size: 180, maskable: false },
} as const satisfies Record<string, PwaIconVariant>

export type PwaIconVariantName = keyof typeof PWA_ICON_VARIANTS

export const isPwaIconVariant = (value: unknown): value is PwaIconVariantName => typeof value === "string" && Object.hasOwn(PWA_ICON_VARIANTS, value)

/** Fração do lado ocupada pelo ícone no maskable: a área segura da especificação é o círculo de 80%. */
export const MASKABLE_SAFE_ZONE = 0.8

/** Versão do build (fixada no `next.config.ts`); fora do build, "dev". */
export const appBuildId = (): string => process.env.APP_BUILD_ID || "dev"

/** O que o ícone PWA usa do Tema: o ícone com fundo (versão do envio) e a primária (fundo da transparência e do maskable). */
export interface PwaIconTheme {
    primaria: string | null
    versions: PlatformAssetVersions
}

/**
 * URL do ícone PWA: com ícone enviado no Tema, a versão do envio; sem envio, a do build (o de fábrica só muda com
 * deploy); e sempre um carimbo da primária, que pinta o fundo do ícone. Trocar o ícone ou a cor muda a URL, então o
 * arquivo pode ficar em cache por um ano.
 */
export function pwaIconRoute(variant: PwaIconVariantName, theme: PwaIconTheme, buildId = appBuildId()): string {
    const icon = theme.versions.icone ? theme.versions.icone : `fabrica-${buildId}`
    const version = `${icon}.${shortHash(theme.primaria ?? "")}`
    return `/api/platform-theme/pwa-icon/${variant}?v=${encodeURIComponent(version)}`
}

/** Fundo da splash e barra do app no manifest: o verde muito escuro do painel, derivado da primária. */
export function pwaManifestColor(primaria: string | null): string {
    return derivePlatformTheme(primaria).panel.bg
}

/**
 * Cor da barra do sistema em cada tema da pessoa, igual à barra superior da moldura (`crm.css`): no Padrão, o
 * painel; no Claro e no Escuro, a superfície elevada (`--card`).
 */
export function pwaThemeColors(primaria: string | null): Record<ThemeMode, string> {
    const theme = derivePlatformTheme(primaria)
    return {
        default: theme.panel.bg,
        light: theme.neutrals["elevation-surface-raised"].light,
        dark: theme.neutrals["elevation-surface-raised"].dark,
    }
}

export const themeColorFor = (mode: ThemeMode, primaria: string | null): string => pwaThemeColors(primaria)[mode]

/** Hash curto e estável (djb2) para carimbar a versão do service worker. */
function shortHash(value: string): string {
    let hash = 5381
    for (let index = 0; index < value.length; index++) hash = ((hash << 5) + hash + value.charCodeAt(index)) >>> 0
    return hash.toString(36)
}

/**
 * Versão do service worker: build + carimbo do tema (primária e versões dos arquivos). Mudar qualquer um dos dois
 * muda a URL do service worker, que é reinstalado e refaz a página offline.
 */
export function pwaVersionStamp(state: { primaria: string | null; versions: PlatformAssetVersions }, buildId = appBuildId()): string {
    const versions = Object.entries(state.versions)
        .filter(([, value]) => Boolean(value))
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([asset, value]) => `${asset}=${value}`)
        .join("&")
    const safeBuild = buildId.replace(/[^\w-]/g, "").slice(0, 40) || "dev"
    return `${safeBuild}.${shortHash(`${state.primaria ?? ""}|${versions}`)}`
}

/** Versão aceita na URL do service worker (e no nome do cache). */
export const PWA_VERSION_PATTERN = /^[\w.-]{1,80}$/
