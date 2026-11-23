import { fail, ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { getGuideVersion } from "@/features/guides/services/guide-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/integrations/guides/guias/{id}/versoes/{versao} — versão publicada (somente leitura). */
export const GET = withAuthRoute<{ id: string; versao: string }>(
    async ({ params }) => {
        const versao = Number(params.versao)
        if (!Number.isInteger(versao) || versao < 1) return fail(400, "Versão inválida", "VALIDATION_ERROR")
        const found = await getGuideVersion(params.id, versao)
        return found ? ok(found) : fail(404, "Versão não encontrada", "NOT_FOUND")
    },
    { permission: "integrations.guides.view" },
)
