import { NextResponse } from "next/server"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { headerMediaUrl } from "@/features/campaigns/services/campaign-template-service"

/** GET /api/{slug}/campaigns/header-media?key= — redireciona para a URL assinada do arquivo do cabeçalho. */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => NextResponse.redirect(await headerMediaUrl(ctx, req.nextUrl.searchParams.get("key") ?? ""), 302),
    { permission: "campaigns.view" },
)
