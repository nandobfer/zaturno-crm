import type { GarimpeiroPendencyDto } from "../types"

/**
 * Pré-requisitos para ligar o Agente Garimpeiro na empresa (ZC-50), em ordem. Módulo PURO: a tela mostra a lista com o
 * link de cada pendência e o servidor recusa ligar (422) com a mesma lista.
 */
export interface GarimpeiroRequirementState {
    global: boolean
    /** Recurso disponível no plano (nenhum dos 6 limites igual a 0). */
    plano: { available: boolean; reason: string | null }
    criteriosAtivos: number
    totalPossivel: number
    pontuacaoMinima: number | null
    /** Coluna de destino existe e é de andamento. */
    colunaValida: boolean
    colunaDestino: string | null
    /** Algum motor da lista de busca (principal + reservas) pode funcionar (ZC-85). */
    motorConfigurado: boolean
    /** Motores da lista que precisam de configuração (rótulos, na ordem da lista). */
    motoresFaltando?: readonly string[]
}

export function totalScore(criterios: ReadonlyArray<{ peso: number; arquivado: boolean }>): number {
    return criterios.filter((item) => !item.arquivado).reduce((sum, item) => sum + item.peso, 0)
}

export function missingToEnable(state: GarimpeiroRequirementState): GarimpeiroPendencyDto[] {
    const out: GarimpeiroPendencyDto[] = []
    if (!state.global) out.push({ codigo: "global", mensagem: "Ligue o Agente Garimpeiro em Integrações › Agentes", destino: { aba: "global" } })
    if (!state.plano.available) out.push({ codigo: "plano", mensagem: state.plano.reason ?? "O Agente Garimpeiro não está disponível no seu plano", destino: { aba: "global", campo: "plano" } })
    if (state.criteriosAtivos === 0) out.push({ codigo: "criterio", mensagem: "Cadastre ao menos um critério ativo da empresa alvo ideal", destino: { aba: "empresa-alvo", campo: "criterios" } })
    if (state.pontuacaoMinima === null) out.push({ codigo: "minima", mensagem: "Defina a pontuação mínima", destino: { aba: "empresa-alvo", campo: "pontuacaoMinima" } })
    else if (state.criteriosAtivos > 0 && state.pontuacaoMinima > state.totalPossivel)
        out.push({ codigo: "minima", mensagem: `A pontuação mínima (${state.pontuacaoMinima}) passa do total possível (${state.totalPossivel}): ajuste a mínima ou os critérios`, destino: { aba: "empresa-alvo", campo: "pontuacaoMinima" } })
    if (!state.colunaDestino) out.push({ codigo: "coluna", mensagem: "Escolha a coluna do funil onde o lead garimpado entra", destino: { aba: "empresa-alvo", campo: "colunaDestino" } })
    else if (!state.colunaValida) out.push({ codigo: "coluna", mensagem: "A coluna de destino não existe mais ou deixou de ser de andamento: escolha outra", destino: { aba: "empresa-alvo", campo: "colunaDestino" } })
    if (!state.motorConfigurado) {
        const faltando = state.motoresFaltando?.length ? `: configure o ${state.motoresFaltando.join(", ")} em Integrações` : " em Integrações"
        out.push({ codigo: "motor", mensagem: `Nenhum motor de busca do Agente Garimpeiro está configurado${faltando}`, destino: { aba: "global", campo: "motor" } })
    }
    return out
}

export const pendencyMessage = (items: readonly GarimpeiroPendencyDto[]): string => `Para ligar o Agente Garimpeiro: ${items.map((item) => item.mensagem.charAt(0).toLowerCase() + item.mensagem.slice(1)).join("; ")}.`
