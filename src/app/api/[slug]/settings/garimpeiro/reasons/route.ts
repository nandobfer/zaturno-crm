import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { reasonInputSchema } from "@/features/garimpeiro/schemas"
import { createReasonManually, listReasons } from "@/features/garimpeiro/services/reason-service"

/** GET /api/{slug}/settings/garimpeiro/reasons — motivos de desqualificação (ZC-50). `?arquivados=1` inclui os arquivados. */
export const GET = withCompanyRoute(async ({ req, ctx }) => ok(await listReasons(ctx, { incluirArquivados: req.nextUrl.searchParams.get("arquivados") === "1" })), { permission: "garimpeiro.view" })

/** POST /api/{slug}/settings/garimpeiro/reasons — cadastra um motivo à mão (ZC-52); texto repetido → 409 `REASON_ALREADY_EXISTS`. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, reasonInputSchema)
        if (!body.ok) return body.response
        return ok(await createReasonManually(ctx, body.data))
    },
    { permission: "garimpeiro.configure" },
)
