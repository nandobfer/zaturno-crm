import { ALLOCATION_MODE_LABEL, type AllocationMode } from "../constants"

export interface AllocationModeOption {
    value: AllocationMode
    label: string
    disabled?: boolean
}

/**
 * Opções do seletor "Responsáveis pelas respostas" (ZC-90): "Agente Atendente" aparece com o agente disponível; sem ele,
 * só quando a campanha já está nesse modo — desabilitada, para o valor gravado continuar visível.
 */
export function allocationModeOptions(agenteDisponivel: boolean, current: AllocationMode | undefined): AllocationModeOption[] {
    const base: AllocationModeOption[] = [
        { value: "filial", label: ALLOCATION_MODE_LABEL.filial },
        { value: "manual", label: ALLOCATION_MODE_LABEL.manual },
    ]
    if (agenteDisponivel) return [...base, { value: "agente", label: ALLOCATION_MODE_LABEL.agente }]
    if (current === "agente") return [...base, { value: "agente", label: ALLOCATION_MODE_LABEL.agente, disabled: true }]
    return base
}
