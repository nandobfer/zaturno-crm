import { NextResponse } from "next/server"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { viewAsEventSchema } from "@/features/view-as/schemas"
import { recordViewAsEvent } from "@/features/view-as/services/view-as-service"

/** POST /api/view-as/events — auditoria do início, da troca e do fim da simulação (coringa real). */
export const POST = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, viewAsEventSchema)
        if (!body.ok) return body.response
        await recordViewAsEvent(auth, body.data)
        return new NextResponse(null, { status: 204 })
    },
    { realAdministratorOnly: true },
)
