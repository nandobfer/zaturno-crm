import type { MetadataRoute } from "next"
import { publicSiteOrigin } from "@/features/landing/services/site-origin"
import { PUBLIC_SITEMAP_PATHS, isLegalPath } from "@/features/landing/utils/public-paths"

export const dynamic = "force-dynamic"

/** Páginas públicas indexáveis (ZC-58): a landing, as páginas dos agentes e os documentos legais. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const origin = await publicSiteOrigin()
    return PUBLIC_SITEMAP_PATHS.map((path) => ({
        url: `${origin}${path}`,
        changeFrequency: isLegalPath(path) ? "yearly" : "weekly",
        priority: path === "/" ? 1 : isLegalPath(path) ? 0.3 : 0.8,
    }))
}
