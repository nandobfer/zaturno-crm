import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { reprocessPending } from "@/features/marketing/sites/services/pending-service"

/** POST /api/{slug}/marketing/submissions/{submissionId}/reprocess — tenta de novo depois da correção (ZC-94). */
export const POST = withCompanyRoute<{ submissionId: string }>(async ({ ctx, params }) => ok(await reprocessPending(ctx, params.submissionId)), { permission: "marketing.configure" })
