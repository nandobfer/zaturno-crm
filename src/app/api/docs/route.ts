import { renderPublicApiDocsHtml } from "@/features/public-api/openapi/docs-page"

/**
 * GET /api/docs — página Swagger UI da API do CRM, para terceiros explorarem
 * a especificação `/api/openapi.json`. Pública: nenhum dado é exposto.
 */
export const dynamic = "force-static"

export function GET() {
    return new Response(renderPublicApiDocsHtml(), {
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" },
    })
}
