import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { getRuntimeGuide } from "@/features/guides/services/guide-runtime-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/guides/{id} — versão ativa do guia, para reabrir pela lista de sessões (inativo ou arquivado → 404). */
export const GET = withAuthRoute<{ id: string }>(async ({ params }) => ok(await getRuntimeGuide(params.id)))
