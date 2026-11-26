import type { MetadataRoute } from "next"
import { APP_HOME_PATH } from "@/lib/auth/paths"
import { publicSiteOrigin } from "@/features/landing/services/site-origin"

export const dynamic = "force-dynamic"

/** Robôs de busca (ZC-58): o público liberado, a API e as áreas do app fora, e o endereço do sitemap. */
export default async function robots(): Promise<MetadataRoute.Robots> {
    const origin = await publicSiteOrigin()
    return {
        rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/administracao", APP_HOME_PATH] },
        sitemap: `${origin}/sitemap.xml`,
    }
}
