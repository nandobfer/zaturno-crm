import type { ImportanceLevel } from "./constants"

/** Importância do cliente nas listas e na ficha (quem vê o cliente vê a importância e o faturamento). */
export interface ClientImportanceDto {
    nivel: ImportanceLevel
    /** Faturamento dos últimos 12 meses; 0 = sem faturamento. */
    faturamento12m: number
}

export interface ImportanceSettingsDto {
    corteAlta: number
    corteMedia: number
    atrasadasPrimeiro: boolean
    /** Clientes da empresa em cada nível no último cálculo. */
    distribuicao: Record<ImportanceLevel, number>
}
