import { format } from "date-fns"
import { ptBR } from "date-fns/locale"

/** Datas do Meu plano no relógio de Brasília. Módulo PURO. */
const BR_OFFSET_MS = 3 * 60 * 60 * 1000

/** Instante deslocado para que `format` (no fuso local) mostre o horário de Brasília. */
function brWall(iso: string | Date): Date {
    const date = new Date(iso)
    const wall = new Date(date.getTime() - BR_OFFSET_MS)
    return new Date(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate(), wall.getUTCHours(), wall.getUTCMinutes())
}

/** "dd/mm" */
export const formatDayMonth = (iso: string | Date) => format(brWall(iso), "dd/MM", { locale: ptBR })
/** "dd/mm/aaaa" */
export const formatFullDate = (iso: string | Date) => format(brWall(iso), "dd/MM/yyyy", { locale: ptBR })
/** "dd/mm às HH:mm" */
export const formatDayTime = (iso: string | Date) => format(brWall(iso), "dd/MM 'às' HH:mm", { locale: ptBR })

/** Ciclo mensal atual, da entrada à virada (no mesmo horário): "01/11 a 01/12". */
export function formatCycle(ciclo: { inicio: string; fim: string }): string {
    return `${formatDayMonth(ciclo.inicio)} a ${formatDayMonth(ciclo.fim)}`
}

const NUMBER = new Intl.NumberFormat("pt-BR")
export const formatCount = (n: number) => NUMBER.format(n)
