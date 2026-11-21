import type { PlatformAsset } from "@/lib/platform-theme/assets"

export interface PlatformAssetDto {
    /** URL para mostrar na tela (a enviada ou o padrão de fábrica; `null` = escurece a versão principal). */
    url: string | null
    /** Foi enviado (senão, vale o padrão de fábrica). */
    personalizado: boolean
    atualizadoEm: string | null
}

export interface PlatformThemeSettingsDto {
    /** Cor salva, ou `null` (cor de fábrica). */
    primaria: string | null
    version: number
    assets: Record<PlatformAsset, PlatformAssetDto>
}
