import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { platformThemeColorSchema } from "@/features/platform-theme/schemas"
import { getPlatformThemeSettings, updatePlatformThemeColor } from "@/features/platform-theme/services/platform-theme-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/integrations/tema/settings — cor primária da plataforma e os arquivos de marca. */
export const GET = withAuthRoute(async () => ok(await getPlatformThemeSettings()), { permission: "integrations.tema.view" })

/** PATCH /api/integrations/tema/settings — troca a cor primária (`null` = cor de fábrica). 409 em conflito de versão. */
export const PATCH = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, platformThemeColorSchema)
        if (!body.ok) return body.response
        return ok(await updatePlatformThemeColor(body.data, auth))
    },
    { permission: "integrations.tema.edit" },
)
