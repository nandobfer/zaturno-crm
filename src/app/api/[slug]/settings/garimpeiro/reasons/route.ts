import { withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { listReasons } from "@/features/garimpeiro/services/reason-service"

/** GET /api/{slug}/settings/garimpeiro/reasons — motivos de desqualificação (ZC-50). `?arquivados=1` inclui os arquivados. */
export const GET = withCompanyRoute(async ({ req, ctx }) => ok(await listReasons(ctx, { incluirArquivados: req.nextUrl.searchParams.get("arquivados") === "1" })), { permission: "garimpeiro.view" })
