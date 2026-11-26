/**
 * Pontuação de uma empresa candidata pelos critérios ativos (ZC-50). Módulo PURO: com o JEV ligado, a resposta SEGURA
 * dele vale por critério (sim/não); resposta incerta, falha ou JEV fora do ar → vale a avaliação do modelo de texto
 * naquele critério. A pontuação é a soma dos pesos dos critérios atendidos.
 */
export type JevVerdict = "sim" | "nao" | "incerto" | "falha"

export interface CriterionRef {
    id: string
    nome: string
    peso: number
}

export interface ModelEvaluation {
    criterioId: string
    atende: boolean
    justificativa: string
}

export interface ScoredCriterion {
    criterioId: string
    nome: string
    peso: number
    atende: boolean
    fonte: "jev" | "modelo"
    justificativa: string
}

export function scoreCandidate(
    criterios: readonly CriterionRef[],
    avaliacoes: readonly ModelEvaluation[],
    jev: ReadonlyMap<string, JevVerdict> | null,
): { pontuacao: ScoredCriterion[]; total: number } {
    const byId = new Map(avaliacoes.map((item) => [item.criterioId, item]))
    const pontuacao = criterios.map((criterio): ScoredCriterion => {
        const model = byId.get(criterio.id)
        const verdict = jev?.get(criterio.id)
        if (verdict === "sim" || verdict === "nao") {
            return { criterioId: criterio.id, nome: criterio.nome, peso: criterio.peso, atende: verdict === "sim", fonte: "jev", justificativa: model?.justificativa ?? "" }
        }
        return { criterioId: criterio.id, nome: criterio.nome, peso: criterio.peso, atende: model?.atende === true, fonte: "modelo", justificativa: model?.justificativa ?? "" }
    })
    return { pontuacao, total: pontuacao.filter((item) => item.atende).reduce((sum, item) => sum + item.peso, 0) }
}

/** Chave estável da candidata (domínio do site, senão o nome normalizado) — base de "já processadas". */
export function prospectKey(nome: string, site?: string | null): string {
    if (site) {
        try {
            const host = new URL(/^https?:\/\//i.test(site) ? site : `https://${site}`).hostname.toLowerCase().replace(/^www\./, "")
            if (host) return `site:${host}`
        } catch {
            // site inválido: cai no nome
        }
    }
    return `nome:${nome
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim()}`
}

/** Celular brasileiro em dígitos com o 55 (ou `null`): o WhatsApp exige DDD + 8/9 dígitos. */
export function normalizeWhatsapp(value: string): string | null {
    let digits = value.replace(/\D/g, "")
    if (digits.startsWith("00")) digits = digits.slice(2)
    if (digits.length === 10 || digits.length === 11) digits = `55${digits}`
    if (!/^55\d{10,11}$/.test(digits)) return null
    return digits
}

/** Número com cara de exemplo (sequências e repetições): não é cadastrado. */
export function looksLikePlaceholder(digits: string): boolean {
    const local = digits.slice(4)
    const last8 = local.slice(-8).split("").map(Number)
    const step = (delta: number) => last8.every((digit, index) => index === 0 || digit === last8[index - 1]! + delta)
    return /^(\d)\1+$/.test(local) || /0000$/.test(local) || step(1) || step(-1)
}
