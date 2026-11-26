import type { MetadataRoute } from "next"
import { APP_HOME_PATH } from "@/lib/auth/paths"
import { PWA_APP_ID, PWA_DESCRIPTION, PWA_NAME, pwaIconRoute, pwaManifestColor } from "@/lib/platform-theme/pwa"
import { getPlatformThemeState } from "@/features/platform-theme/services/platform-theme-service"

// Lido a cada pedido: trocar o ícone ou a cor na integração Tema muda o app instalado sem deploy (ZC-49).
export const dynamic = "force-dynamic"

/**
 * `/manifest.webmanifest` — o Zaturno instalável no celular (PWA da plataforma, não de cada empresa). Abre no início do
 * app (`/inicio`): com sessão, o hub; sem sessão, o middleware leva ao login.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
    const { primaria, versions } = await getPlatformThemeState()
    const color = pwaManifestColor(primaria)
    return {
        id: PWA_APP_ID,
        name: PWA_NAME,
        short_name: PWA_NAME,
        description: PWA_DESCRIPTION,
        lang: "pt-BR",
        dir: "ltr",
        start_url: APP_HOME_PATH,
        scope: "/",
        display: "standalone",
        categories: ["business", "productivity"],
        theme_color: color,
        background_color: color,
        icons: [
            { src: pwaIconRoute("192", versions), sizes: "192x192", type: "image/png", purpose: "any" },
            { src: pwaIconRoute("512", versions), sizes: "512x512", type: "image/png", purpose: "any" },
            { src: pwaIconRoute("maskable-512", versions), sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
    }
}
