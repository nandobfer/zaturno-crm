import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getPending } from "@/features/marketing/sites/services/pending-service"

/** GET /api/{slug}/marketing/submissions/{submissionId} — dados do recebimento; exige também clientes e funil (ZC-94). */
export const GET = withCompanyRoute<{ submissionId: string }>(async ({ ctx, params }) => ok(await getPending(ctx, params.submissionId)), { permission: "marketing.configure" })
