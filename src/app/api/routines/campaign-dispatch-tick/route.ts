/**
 * GET/POST /api/routines/campaign-dispatch-tick
 *
 * Um ciclo do motor de disparo de campanhas (`features/campaigns/dispatch/engine.ts`) disparado de
 * fora do processo. Na Vercel, o Vercel Cron (`vercel.json`, `* * * * *`) chama esta rota a cada
 * minuto, substituindo o `setInterval` de 5 s do `instrumentation.ts` (Docker). Mesmo motor nos dois
 * modos; o lease por campanha garante uma instância por campanha. Não é rotina do agendador.
 *
 * Autenticação: `Authorization: Bearer <CRON_SECRET do ambiente OU cron secret da integração>`.
 */

import { NextResponse, type NextRequest } from "next/server"
import { runCampaignDispatchTick } from "@/features/campaigns/dispatch/engine"
import { verifySchedulerTickToken } from "@/features/routines/utils/cron-auth"
import { logger } from "@/lib/logger"

export const dynamic = "force-dynamic"
export const maxDuration = 60

/** Folga antes do corte da função (o ciclo termina o envio em curso e solta o lease). */
const TICK_BUDGET_MS = 50_000

async function handleTick(req: NextRequest) {
    if (!(await verifySchedulerTickToken(req))) {
        return NextResponse.json({ success: false, error: "Não autorizado" }, { status: 401 })
    }
    try {
        const tick = await runCampaignDispatchTick({ budgetMs: TICK_BUDGET_MS })
        return NextResponse.json({ success: true, ...tick })
    } catch (error) {
        logger.error({ err: error }, "[campaign-dispatch-tick] Falha no ciclo de disparo")
        return NextResponse.json({ success: false, error: "Erro ao executar o ciclo de disparo" }, { status: 500 })
    }
}

export async function GET(req: NextRequest) {
    return handleTick(req)
}

export async function POST(req: NextRequest) {
    return handleTick(req)
}
