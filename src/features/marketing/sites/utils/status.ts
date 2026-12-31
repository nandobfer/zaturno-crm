import type { SiteProblem, SiteStatus } from "../constants"

export interface SiteState {
    ativo: boolean
    detectadoEm: Date | null
    ultimaSubmissaoEm: Date | null
    problema: { categoria: SiteProblem; em: Date } | null
    pendencias: number
    formularios: Array<{ ativo: boolean; problema: string | null }>
    /** Botões de WhatsApp (ZC-97); `motivo` = o destino não pode receber. */
    botoes?: Array<{ ativo: boolean; motivo: string | null }>
}

const PROBLEM_MAX_AGE_MS = 7 * 86_400_000

/** Problema relatado há mais de uma semana, sem repetir, deixa de contar. */
export const currentProblem = (problema: SiteState["problema"], now: Date) => (problema && now.getTime() - problema.em.getTime() < PROBLEM_MAX_AGE_MS ? problema : null)

/** Um envio recebido depois do problema mostra que ele foi resolvido. */
export const openProblem = (problema: SiteState["problema"] | undefined, ultimaSubmissaoEm: Date | null, now: Date) => {
    const current = currentProblem(problema ?? null, now)
    return current && ultimaSubmissaoEm && ultimaSubmissaoEm >= current.em ? null : current
}

/** Situação do site: a instalação técnica é separada do recebimento comercial. */
export function siteStatus(site: SiteState, now = new Date()): SiteStatus {
    if (!site.ativo) return site.detectadoEm || site.ultimaSubmissaoEm ? "pausado" : "aguardando_instalacao"
    const active = site.formularios.filter((form) => form.ativo)
    const buttons = (site.botoes ?? []).filter((button) => button.ativo)
    if (currentProblem(site.problema, now) || site.pendencias > 0 || active.some((form) => form.problema) || buttons.some((button) => button.motivo)) return "atencao"
    if (site.ultimaSubmissaoEm) return "recebendo"
    if (!site.detectadoEm) return "aguardando_instalacao"
    if (active.length > 0) return "aguardando_formulario"
    return buttons.length > 0 ? "whatsapp" : "script_detectado"
}
