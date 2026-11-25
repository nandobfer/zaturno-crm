import type { SpendAction } from "./constants"

/**
 * Consequência imediata de salvar um limite já ultrapassado no ciclo (ZC-45). Módulo PURO, usado pelo diálogo
 * "Definir limite mensal" e pelo resumo da confirmação da ferramenta do assistente. `null` quando nada para na hora
 * (sem limite, consumo abaixo do limite ou "Só avisar").
 */
export function spendLimitConsequence(escopo: "empresa" | "numero", limite: number | null | undefined, aoAtingir: SpendAction, consumo: number): string | null {
    if (limite === null || limite === undefined || Math.round(consumo * 100) < Math.round(limite * 100)) return null
    const de = escopo === "numero" ? "deste número" : "da empresa"
    switch (aoAtingir) {
        case "pausar_campanhas":
            return `Novos disparos de campanhas ${de} serão recusados. As campanhas em andamento serão pausadas na próxima tentativa de envio.`
        case "bloquear_templates":
            return `Os envios de campanhas, os envios automáticos e os envios por template ${de} serão bloqueados assim que você salvar.`
        case "bloquear_todos":
            return `Todos os envios de WhatsApp ${de}, exceto reações, serão bloqueados assim que você salvar.`
        default:
            return null
    }
}
