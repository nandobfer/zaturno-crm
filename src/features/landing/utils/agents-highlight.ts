import type { AgentsHighlightAfterOpen, AgentsHighlightColor, AgentsHighlightConfig, AgentsHighlightIntensity, AgentsHighlightRhythm } from "../agents-highlight-schema"

/**
 * Regras do destaque do botão "Agentes" (ZC-61) num ponto só, usadas na página pública e na prévia do editor: a
 * configuração publicada vira parâmetros prontos de animação (só `opacity` e `transform`) e a regra do "já vi".
 */

/** Cor de cada opção: sempre um token do DS (o neon é o tom de destaque da página). */
export const AGENTS_HIGHLIGHT_COLOR_VAR: Record<AgentsHighlightColor, string> = {
    neon: "var(--zaturno-destaque)",
    marca: "var(--sp-background-brand-bold)",
    descoberta: "var(--sp-background-discovery-bold)",
    informacao: "var(--sp-background-information-bold)",
    sucesso: "var(--sp-background-success-bold)",
}

/** Opacidade parada (movimento reduzido), opacidade e escala no pico de cada pulso. */
export const AGENTS_HIGHLIGHT_INTENSITY: Record<AgentsHighlightIntensity, { rest: number; peak: number; scale: number }> = {
    sutil: { rest: 0.25, peak: 0.45, scale: 1.06 },
    media: { rest: 0.35, peak: 0.7, scale: 1.12 },
    forte: { rest: 0.5, peak: 0.95, scale: 1.2 },
}

/** Duração de um ciclo, em segundos. */
export const AGENTS_HIGHLIGHT_CYCLE_SECONDS: Record<AgentsHighlightRhythm, number> = { lento: 3.2, normal: 2.2, rapido: 1.4 }

export interface AgentsHighlightParams {
    color: string
    rest: number
    peak: number
    scale: number
    duration: number
    delay: number
    /** Repetições depois do primeiro ciclo (`Infinity` sem parar). */
    repeat: number
    /** Pausa entre um ciclo e o próximo, em segundos. */
    repeatDelay: number
}

export function agentsHighlightParams(config: AgentsHighlightConfig): AgentsHighlightParams {
    const intensity = AGENTS_HIGHLIGHT_INTENSITY[config.intensidade]
    const duration = AGENTS_HIGHLIGHT_CYCLE_SECONDS[config.ritmo]
    return {
        color: AGENTS_HIGHLIGHT_COLOR_VAR[config.cor],
        ...intensity,
        duration,
        delay: config.atrasoSegundos,
        repeat: config.repeticao === "continua" ? Infinity : config.pulsos - 1,
        repeatDelay: Math.round(duration * 0.5 * 10) / 10,
    }
}

/**
 * Ciclos já começados `elapsedSeconds` depois de a camada aparecer (o atraso vem antes do primeiro). Um ciclo
 * interrompido no meio conta como feito: assim `pulsos` é um teto mesmo com hover ou aba escondida no caminho.
 */
export function startedCycles(elapsedSeconds: number, { delay, duration, repeatDelay }: Pick<AgentsHighlightParams, "delay" | "duration" | "repeatDelay">): number {
    const sinceFirst = elapsedSeconds - delay
    if (sinceFirst < 0) return 0
    return Math.floor(sinceFirst / (duration + repeatDelay)) + 1
}

/**
 * Parâmetros para retomar depois de `consumed` ciclos interrompidos (hover, foco, menu aberto ou aba escondida): só os
 * pulsos que faltam, sem repetir o atraso de início. `null` quando a chamada já acabou.
 */
export function resumedParams(params: AgentsHighlightParams, consumed: number): AgentsHighlightParams | null {
    if (consumed <= 0) return params
    if (!Number.isFinite(params.repeat)) return { ...params, delay: params.repeatDelay }
    const remaining = params.repeat + 1 - consumed
    if (remaining <= 0) return null
    return { ...params, delay: params.repeatDelay, repeat: remaining - 1 }
}

/** Mesma chave em todas as páginas públicas: abrir o menu numa página vale para as outras. */
export const AGENTS_HIGHLIGHT_SEEN_KEY = "zaturno:landing:agentes-destaque-visto"

export interface SeenStorages {
    session?: Pick<Storage, "getItem" | "setItem"> | null
    local?: Pick<Storage, "getItem" | "setItem"> | null
}

/** Onde o "já vi" fica guardado (nada em "continua" e "pagina": a página esquece ao recarregar). */
function storageOf(mode: AgentsHighlightAfterOpen, storages: SeenStorages) {
    if (mode === "sessao") return storages.session ?? null
    if (mode === "sempre") return storages.local ?? null
    return null
}

/** O visitante já abriu o menu antes (no modo escolhido)? Armazenamento bloqueado conta como "não viu". */
export function readAgentsHighlightSeen(mode: AgentsHighlightAfterOpen, storages: SeenStorages): boolean {
    try {
        return storageOf(mode, storages)?.getItem(AGENTS_HIGHLIGHT_SEEN_KEY) === "1"
    } catch {
        return false
    }
}

export function markAgentsHighlightSeen(mode: AgentsHighlightAfterOpen, storages: SeenStorages): void {
    try {
        storageOf(mode, storages)?.setItem(AGENTS_HIGHLIGHT_SEEN_KEY, "1")
    } catch {
        // Armazenamento bloqueado (navegação privada): o destaque só para nesta página.
    }
}

/** Os armazenamentos do navegador, sem quebrar quando o acesso é negado. */
export function browserSeenStorages(): SeenStorages {
    const pick = (read: () => Storage) => {
        try {
            return read()
        } catch {
            return null
        }
    }
    return { session: pick(() => window.sessionStorage), local: pick(() => window.localStorage) }
}

/** Resumo de uma linha para o histórico de versões. */
export function agentsHighlightSummary(config: AgentsHighlightConfig, labels: { efeito: Record<string, string>; intensidade: Record<string, string>; cor: Record<string, string> }): string {
    if (!config.ativo) return "desligado"
    const times = config.repeticao === "continua" ? "sem parar" : `${config.pulsos} ${config.pulsos === 1 ? "vez" : "vezes"}`
    return [labels.efeito[config.efeito], labels.intensidade[config.intensidade].toLowerCase(), labels.cor[config.cor].toLowerCase(), times, config.celular ? "também no celular" : "só no computador"].join(", ")
}
