/**
 * Rodapé do card de plano (ZC-23, tabela do §5 da especificação). Módulo PURO: a landing e a página de planos do app
 * decidem o rodapé pela mesma função.
 */

export type SubscribeFooterKind =
    /** Sem controle e sem selo (pagamento indisponível, plano grátis ou sem preço em nenhum ciclo). */
    | "nenhum"
    /** Selo "Plano atual", sem botão. */
    | "plano_atual"
    /** "Plano atual" + link "Gerenciar vagas". */
    | "plano_atual_vagas"
    /** Botão de assinar → ciclo → (entrada/cadastro) → checkout. */
    | "assinar"
    /** Card só informativo (logado sem permissão). */
    | "informativo"

export interface SubscribeFooterInput {
    /** Gateway configurado e webhook registrado. */
    disponivel: boolean
    /** Ciclos com preço > 0. */
    ciclosComPreco: readonly ("mensal" | "anual")[]
    /** Sem sessão (landing). */
    visitante: boolean
    /** `company_plan.manage` ou quem criou a empresa (D24). Ignorado para visitante. */
    podeGerenciar: boolean
    /** É o plano em vigor da empresa (inclusive o padrão pago sem assinatura, D18). */
    emVigor: boolean
    /** A empresa tem vagas adicionais ativas. */
    vagasCompradas: boolean
}

export function subscribeFooterState(input: SubscribeFooterInput): SubscribeFooterKind {
    if (!input.visitante && input.emVigor) return input.vagasCompradas ? "plano_atual_vagas" : "plano_atual"
    if (!input.disponivel || input.ciclosComPreco.length === 0) return "nenhum"
    if (input.visitante) return "assinar"
    return input.podeGerenciar ? "assinar" : "informativo"
}

export type SubscribeIntent = "checkout" | "trocar_mesmo_ciclo" | "trocar_ciclo"

/**
 * O que o clique em um ciclo faz: assinatura nova (checkout), troca no mesmo ciclo (`change-plan`, §8.3) ou troca de
 * ciclo (checkout novo + a assinatura atual agendada, §8.4).
 */
export function subscribeIntentFor(assinatura: { ciclo: "mensal" | "anual" } | null, ciclo: "mensal" | "anual"): SubscribeIntent {
    if (!assinatura) return "checkout"
    return assinatura.ciclo === ciclo ? "trocar_mesmo_ciclo" : "trocar_ciclo"
}

/** Ciclos com preço do plano (mensal e/ou anual). */
export function pricedCycles(plan: { precoMensal: number; precoAnualTotal: number }): ("mensal" | "anual")[] {
    const ciclos: ("mensal" | "anual")[] = []
    if (Math.round(plan.precoMensal * 100) > 0) ciclos.push("mensal")
    if (Math.round(plan.precoAnualTotal * 100) > 0) ciclos.push("anual")
    return ciclos
}

/** Caminho de `/assinar` com o plano e o ciclo. */
export function subscribePath(planoId: string, ciclo: "mensal" | "anual"): string {
    return `/assinar?plano=${encodeURIComponent(planoId)}&ciclo=${ciclo}`
}
