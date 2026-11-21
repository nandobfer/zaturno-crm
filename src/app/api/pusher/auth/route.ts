import { NextResponse, type NextRequest } from "next/server"
import { getPusherServer } from "@/lib/pusher/server"
import { authErrorResponse, getAuthResolution, isAuthorizationError, assertViewAsAccepted } from "@/lib/auth/server"
import { assertTermsAccepted } from "@/lib/auth/terms"
import { assertCompanySetupDone } from "@/lib/auth/company-setup"
import { isChannelAuthorized } from "@/lib/pusher/channel-auth"
import { pusherChannelDeps } from "@/lib/pusher/channel-deps"
import { logger } from "@/lib/logger"

/**
 * POST /api/pusher/auth — autoriza assinaturas de canais privados.
 * O Pusher envia `socket_id` e `channel_name` como `application/x-www-form-urlencoded`.
 * Regras em `src/lib/pusher/channel-auth.ts`. Durante "visualizar como" (cabeçalho
 * `x-perfix-view-as` enviado pelo `pusher-js`), a autorização usa o contexto simulado.
 */
export async function POST(request: NextRequest) {
    const { ctx: auth, viewAs } = await getAuthResolution()
    if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 })
    try {
        assertViewAsAccepted(viewAs)
        // Aceite dos termos vigentes pendente (ZC-9): nenhum canal até aceitar, como as demais APIs.
        await assertTermsAccepted(auth)
        // Empresa do primeiro login com Google ainda não criada (ZC-11): nenhum canal até criar.
        assertCompanySetupDone(auth)
    } catch (error) {
        if (isAuthorizationError(error)) return authErrorResponse(error)
        throw error
    }

    const params = new URLSearchParams(await request.text())
    const socketId = params.get("socket_id")
    const channel = params.get("channel_name")
    if (!socketId || !channel) return NextResponse.json({ error: "Parâmetros inválidos" }, { status: 400 })

    let pusher: Awaited<ReturnType<typeof getPusherServer>>
    try {
        pusher = await getPusherServer()
    } catch {
        return NextResponse.json({ error: "Pusher não configurado" }, { status: 503 })
    }

    try {
        if (!(await isChannelAuthorized(auth, channel, pusherChannelDeps))) {
            return NextResponse.json({ error: "Acesso negado" }, { status: 403 })
        }
        return NextResponse.json(pusher.authorizeChannel(socketId, channel))
    } catch (error) {
        logger.error({ err: error, channel, userId: auth.userId }, "[pusher] Erro ao autorizar canal")
        return NextResponse.json({ error: "Erro ao verificar acesso" }, { status: 500 })
    }
}
