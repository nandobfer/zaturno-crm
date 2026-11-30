import type { TemaClientOptions } from "@nandobfer/integracoes/tema/react"
import { DEFAULT_PLATFORM_PRIMARY, PLATFORM_HUE_SHIFT } from "@/lib/platform-theme/derive"
import { PLATFORM_ASSET_INFO, PLATFORM_ASSETS } from "@/lib/platform-theme/assets"
import { ThemePreview } from "@/features/platform-theme/components/ThemePreview"

/**
 * Peças do Zaturno no editor do módulo `/tema` da biblioteca: a cor de fábrica, o desvio de matiz (o mesmo do layout,
 * ZC-79), os arquivos de marca e a prévia própria com as telas do CRM. O aviso "Cor ajustada para leitura" é o padrão da
 * lib, `deriveTheme(...).adjusted` com o mesmo `hueShift`, igual ao `derivePlatformTheme`.
 */
export function temaClientOptions(onSaved?: () => void): TemaClientOptions {
    return {
        defaultPrimary: DEFAULT_PLATFORM_PRIMARY,
        assets: PLATFORM_ASSETS.map((id) => ({ id, ...PLATFORM_ASSET_INFO[id] })),
        hueShift: PLATFORM_HUE_SHIFT,
        preview: ThemePreview,
        onSaved,
    }
}
