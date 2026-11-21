import { logger } from "@/lib/logger"
import { DISPATCH_TICK_MS, runCampaignDispatchTick } from "./engine"

/**
 * Relógio do motor de disparo no Docker (processo Node persistente): um ciclo a cada 5 s, sem
 * sobreposição (o ciclo seguinte só começa depois que o anterior termina). Na Vercel o relógio é o
 * Vercel Cron em `/api/routines/campaign-dispatch-tick`.
 */

let started = false

export function startCampaignDispatchClock(): void {
    if (started) return
    started = true
    let running = false
    const timer = setInterval(() => {
        if (running) return
        running = true
        runCampaignDispatchTick({ budgetMs: DISPATCH_TICK_MS * 6 })
            .catch((error: unknown) => logger.error({ err: error }, "[campaigns] Falha no relógio do disparo"))
            .finally(() => {
                running = false
            })
    }, DISPATCH_TICK_MS)
    timer.unref?.()
    logger.info("[campaigns] Motor de disparo iniciado (ciclo de 5 s)")
}
