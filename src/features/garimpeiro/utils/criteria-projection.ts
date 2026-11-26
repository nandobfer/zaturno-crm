/**
 * Total possível projetado enquanto um critério é criado ou editado (ZC-52): tira o peso atual do critério editado
 * (se ativo) e soma o peso digitado. Critério arquivado não soma, então o total não muda e não há fatia do total.
 * Peso inválido (vazio, não inteiro, ≤ 0) conta como 0.
 */
export interface CriterionProjection {
    projetado: number
    /** Fatia do critério no total projetado, em % inteiro; null quando não soma ou o total é 0. */
    percentual: number | null
}

export function projectTotal({ total, original, peso }: { total: number; original: { peso: number; arquivado: boolean } | null; peso: number | undefined }): CriterionProjection {
    if (original?.arquivado) return { projetado: total, percentual: null }
    const typed = typeof peso === "number" && Number.isInteger(peso) && peso > 0 ? peso : 0
    const projetado = total - (original?.peso ?? 0) + typed
    return { projetado, percentual: projetado > 0 && typed > 0 ? Math.round((typed / projetado) * 100) : null }
}
