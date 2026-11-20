import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { retryKnowledgeDocument } from "@/features/sales-agent/knowledge/document-service"

export const runtime = "nodejs"
export const maxDuration = 300

/** POST /api/{slug}/settings/sales-agent/knowledge/{id}/retry — "Tentar novamente" depois de um erro na leitura. */
export const POST = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await retryKnowledgeDocument(ctx, params.id)), { permission: "sales_agent.configure" })
