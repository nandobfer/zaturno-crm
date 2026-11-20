import type { DashboardSettingsInput, VolumeIndicatorInput } from "./schemas"
import type { DashboardSettingsDto, VolumeIndicatorDto } from "./types"

/** Indicador da tela → entrada da API (o id provisório da resposta otimista vira "novo"). */
export function toIndicatorInput({ id, nome, unidade, categorias, ativo }: VolumeIndicatorDto): VolumeIndicatorInput {
    return { id: /^[a-f0-9]{24}$/i.test(id) ? id : undefined, nome, unidade, categorias, ativo }
}

/** Configuração inteira com uma parte trocada (a API grava tudo de uma vez). */
export function settingsInput(settings: DashboardSettingsDto, patch: Partial<DashboardSettingsInput> = {}): DashboardSettingsInput {
    return {
        prazoNaoEntregueHoras: settings.prazoNaoEntregueHoras,
        agenteVendedor: settings.agenteVendedor,
        indicadoresVolume: settings.indicadoresVolume.map(toIndicatorInput),
        ...patch,
    }
}
