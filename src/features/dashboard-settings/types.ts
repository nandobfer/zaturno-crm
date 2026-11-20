/** Indicador de volume configurado pela empresa (ex.: "Pneus vendidos", unidade "pneus"). */
export interface VolumeIndicatorDto {
    id: string
    nome: string
    unidade: string
    categorias: string[]
    ativo: boolean
}

import type { SalesAgentDashboardInput } from "./schemas"

export interface DashboardSettingsDto {
    prazoNaoEntregueHoras: number
    /** Aba "Agente Vendedor" do dashboard (regra da carteira). */
    agenteVendedor: SalesAgentDashboardInput
    /** A empresa usa o agente (ligado ou com algum atendimento): só então o card aparece. */
    agenteEmUso: boolean
    indicadoresVolume: VolumeIndicatorDto[]
    /** Categorias usadas nos produtos da empresa (opções do indicador). */
    categoriasDisponiveis: string[]
    atualizadoEm: string | null
}
