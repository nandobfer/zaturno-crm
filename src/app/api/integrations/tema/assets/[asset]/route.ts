import { fail, ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { isPlatformAsset } from "@/lib/platform-theme/assets"
import { resetPlatformAsset, uploadPlatformAsset } from "@/features/platform-theme/services/platform-theme-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/integrations/tema/assets/{arquivo} — multipart `file` (PNG/JPG/SVG/WEBP, até 1 MB), salvo no S3. */
export const POST = withAuthRoute<{ asset: string }>(
    async ({ req, auth, params }) => {
        if (!isPlatformAsset(params.asset)) return fail(404, "Arquivo de marca desconhecido", "UNKNOWN_ASSET")
        const form = await req.formData().catch(() => null)
        const file = form?.get("file")
        if (!(file instanceof File)) return fail(400, "Envie o arquivo no campo \"file\"", "MISSING_FILE")
        return ok(await uploadPlatformAsset(params.asset, file, auth))
    },
    { permission: "integrations.tema.edit" },
)

/** DELETE /api/integrations/tema/assets/{arquivo} — volta ao padrão de fábrica. */
export const DELETE = withAuthRoute<{ asset: string }>(
    async ({ auth, params }) => {
        if (!isPlatformAsset(params.asset)) return fail(404, "Arquivo de marca desconhecido", "UNKNOWN_ASSET")
        return ok(await resetPlatformAsset(params.asset, auth))
    },
    { permission: "integrations.tema.edit" },
)
