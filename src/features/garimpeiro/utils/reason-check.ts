import type { JevVerdict } from "./scoring"

/**
 * Conferência dos motivos de desqualificação de uma candidata do Agente Garimpeiro (ZC-66). Módulo PURO: o agente
 * responde por TODOS os motivos ativos; barra se o agente disse "sim" OU se o JEV respondeu "sim" com segurança. O
 * "não" do JEV nunca desfaz o "sim" do agente; JEV incerto, falho ou fora do ar mantém a resposta do agente. Qualquer
 * "indeterminado" (sem barrar) deixa a candidata sem liberação.
 */
export const REASON_FITS = ["sim", "nao", "indeterminado"] as const
export type ReasonFit = (typeof REASON_FITS)[number]

export interface ReasonRef {
    id: string
    texto: string
}

export interface ReasonEvaluation {
    motivoId: string
    encaixa: ReasonFit
    justificativa: string
}

export type ReasonDecision =
    | { tipo: "incompleta"; faltando: string[]; desconhecidos: string[] }
    | { tipo: "barrada"; motivoId: string; texto: string; fonte: "modelo" | "jev"; justificativa: string }
    | { tipo: "indeterminada"; motivos: ReasonRef[] }
    | { tipo: "liberada" }

export function decideReasons(motivos: readonly ReasonRef[], avaliacoes: readonly ReasonEvaluation[], jev: ReadonlyMap<string, JevVerdict> | null): ReasonDecision {
    const ids = new Set(motivos.map((item) => item.id))
    const byId = new Map(avaliacoes.map((item) => [item.motivoId, item]))
    const faltando = motivos.filter((item) => !byId.has(item.id)).map((item) => item.id)
    const desconhecidos = [...new Set(avaliacoes.map((item) => item.motivoId).filter((id) => !ids.has(id)))]
    if (faltando.length || desconhecidos.length) return { tipo: "incompleta", faltando, desconhecidos }

    const byModel = motivos.find((item) => byId.get(item.id)!.encaixa === "sim")
    if (byModel) return { tipo: "barrada", motivoId: byModel.id, texto: byModel.texto, fonte: "modelo", justificativa: byId.get(byModel.id)!.justificativa }
    const byJev = motivos.find((item) => jev?.get(item.id) === "sim")
    if (byJev) {
        const said = byId.get(byJev.id)!.justificativa.trim()
        return { tipo: "barrada", motivoId: byJev.id, texto: byJev.texto, fonte: "jev", justificativa: `Avaliador independente: a candidata se encaixa no motivo${said ? ` (o agente disse: ${said})` : ""}`.slice(0, 300) }
    }
    const open = motivos.filter((item) => byId.get(item.id)!.encaixa === "indeterminado")
    if (open.length) return { tipo: "indeterminada", motivos: open }
    return { tipo: "liberada" }
}

/** Motivo barrado pelo JEV numa conferência sem respostas do agente (a checagem final do cadastro). */
export function firstJevHit(motivos: readonly ReasonRef[], jev: ReadonlyMap<string, JevVerdict> | null): ReasonRef | null {
    return motivos.find((item) => jev?.get(item.id) === "sim") ?? null
}

/** Limiar do JEV em porcentagem inteira (tela) → fração (classificação). */
export const bandThresholds = (band: { nao: number; sim: number }) => ({ nao: band.nao / 100, sim: band.sim / 100 })
