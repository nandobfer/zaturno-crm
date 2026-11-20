/**
 * Detecção do ambiente de execução do agendador de crons.
 *
 * - VPS (Docker): processo persistente → tick interno por `setInterval` (`instrumentation.ts`).
 * - Vercel: funções suspensas entre requisições → o Vercel Cron (`vercel.json`, a cada minuto)
 *   chama `/api/routines/scheduler-tick`, e o tick em processo NÃO é iniciado.
 */

/** `true` quando o processo roda na Vercel (a plataforma define `VERCEL=1`). */
export function isVercelRuntime(): boolean {
    return Boolean(process.env.VERCEL?.trim())
}

export type SchedulerMode = "internal" | "vercel-cron"

export const SCHEDULER_MODE_LABELS: Record<SchedulerMode, string> = {
    internal: "Tick interno (processo persistente, Docker)",
    "vercel-cron": "Vercel Cron a cada minuto (/api/routines/scheduler-tick)",
}

export function schedulerMode(): SchedulerMode {
    return isVercelRuntime() ? "vercel-cron" : "internal"
}

/** URL pública de produção da Vercel (`https://...`), ou `null` fora dela. */
export function vercelProductionUrl(): string | null {
    if (!isVercelRuntime()) return null
    const host = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || process.env.VERCEL_URL?.trim()
    if (!host) return null
    return /^https?:\/\//.test(host) ? host : `https://${host}`
}
