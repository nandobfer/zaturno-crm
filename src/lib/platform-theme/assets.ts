/**
 * Arquivos de marca da plataforma (integração "Tema", ZC-3): o que pode ser enviado, o padrão de fábrica de
 * cada um (em `public/brand/`) e a URL que a interface usa. Módulo puro (cliente e servidor).
 */

import { pwaIconRoute } from "./pwa"

export const PLATFORM_ASSETS = ["logoNome", "logoNomeClaro", "icone", "iconeTransparente", "iconeTransparenteClaro"] as const
export type PlatformAsset = (typeof PLATFORM_ASSETS)[number]

export const isPlatformAsset = (value: unknown): value is PlatformAsset => typeof value === "string" && (PLATFORM_ASSETS as readonly string[]).includes(value)

export interface PlatformAssetInfo {
    label: string
    description: string
    /** Padrão de fábrica (arquivo em `public/`). */
    fallback: string
    /** Versão para fundo claro de outro arquivo: sem envio próprio, vale o padrão só se o outro também não foi enviado. */
    lightOf?: PlatformAsset
}

export const PLATFORM_ASSET_INFO: Record<PlatformAsset, PlatformAssetInfo> = {
    logoNome: {
        label: "Logo com nome",
        description: "Versão clara (branca), para fundos escuros: entrada, barra e menu.",
        fallback: "/brand/zaturno-logo-nome.webp",
    },
    logoNomeClaro: {
        label: "Logo com nome para fundo claro",
        description: "Opcional. Sem ela, o tema Claro escurece o logo com nome.",
        fallback: "/brand/zaturno-logo-nome-escuro.webp",
        lightOf: "logoNome",
    },
    icone: {
        label: "Ícone com fundo (favicon)",
        description: "Ícone do app na aba do navegador e na tela inicial do celular. Prefira PNG quadrado.",
        fallback: "/brand/zaturno-favicon-512.png",
    },
    iconeTransparente: {
        label: "Ícone transparente",
        description: "Versão clara, sem fundo, para os usos compactos (barra no celular, dentro de um CRM).",
        fallback: "/brand/zaturno-icone-transparente.webp",
    },
    iconeTransparenteClaro: {
        label: "Ícone transparente para fundo claro",
        description: "Opcional. Sem ela, o tema Claro escurece o ícone transparente.",
        fallback: "/brand/zaturno-icone-transparente-escuro.webp",
        lightOf: "iconeTransparente",
    },
}

/** Favicon de fábrica para o iOS (180 × 180). */
export const DEFAULT_APPLE_ICON = "/brand/zaturno-apple-icon-180.png"

/** Tipos aceitos no envio (como o logo das empresas) e o limite de tamanho. */
export const PLATFORM_ASSET_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/svg+xml": "svg", "image/webp": "webp" }
export const PLATFORM_ASSET_MAX_BYTES = 1024 * 1024

/** Quando cada arquivo foi enviado (ISO) — `null`/ausente = padrão de fábrica. */
export type PlatformAssetVersions = Partial<Record<PlatformAsset, string | null>>

/** URL servida pela rota pública, com a versão para o navegador e o CDN não segurarem o arquivo antigo. */
export const platformAssetRoute = (asset: PlatformAsset, version: string) => `/api/platform-theme/assets/${asset}?v=${encodeURIComponent(version)}`

/**
 * URL de cada arquivo para a interface. Versão para fundo claro: a enviada; senão, `null` se o arquivo
 * principal foi enviado (a interface escurece o principal); senão, o padrão de fábrica.
 */
export function platformAssetUrl(asset: PlatformAsset, versions: PlatformAssetVersions): string | null {
    const version = versions[asset]
    if (version) return platformAssetRoute(asset, version)
    const lightOf = PLATFORM_ASSET_INFO[asset].lightOf
    if (lightOf && versions[lightOf]) return null
    return PLATFORM_ASSET_INFO[asset].fallback
}

/** O que o `ZaturnoLogo` precisa: as URLs já resolvidas. */
export interface PlatformBrandUrls {
    logoNome: string
    logoNomeClaro: string | null
    iconeTransparente: string
    iconeTransparenteClaro: string | null
}

export function platformBrandUrls(versions: PlatformAssetVersions): PlatformBrandUrls {
    return {
        logoNome: platformAssetUrl("logoNome", versions)!,
        logoNomeClaro: platformAssetUrl("logoNomeClaro", versions),
        iconeTransparente: platformAssetUrl("iconeTransparente", versions)!,
        iconeTransparenteClaro: platformAssetUrl("iconeTransparenteClaro", versions),
    }
}

/**
 * Favicon e ícone do iOS: o enviado vale para os dois (no iOS, convertido para PNG 180 × 180 pela rota dos ícones
 * do app instalado, porque o iOS não aceita SVG nem WEBP); sem envio, os PNGs de fábrica.
 */
export function platformIcons(versions: PlatformAssetVersions, primaria: string | null = null): { icon: string; apple: string } {
    const version = versions.icone
    if (version) return { icon: platformAssetRoute("icone", version), apple: pwaIconRoute("apple-180", { primaria, versions }) }
    return { icon: PLATFORM_ASSET_INFO.icone.fallback, apple: DEFAULT_APPLE_ICON }
}

export const DEFAULT_PLATFORM_BRAND_URLS: PlatformBrandUrls = platformBrandUrls({})
