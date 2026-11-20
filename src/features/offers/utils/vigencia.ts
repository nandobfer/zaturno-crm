import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { brasiliaDay } from "../constants"

const day = (iso: string) => format(new Date(iso), "dd/MM/yyyy", { locale: ptBR })

/** "01/10/2026 a 31/10/2026" ou, sem fim, "A partir de 01/10/2026 · sem término". */
export function formatVigencia(vigencia: { inicio: string; fim: string | null }): string {
    return vigencia.fim ? `${day(vigencia.inicio)} a ${day(vigencia.fim)}` : `A partir de ${day(vigencia.inicio)} · sem término`
}

/**
 * "Encerrada em dd/mm/aaaa" quando a vigência já terminou (ativa ou não), no dia de Brasília; `null`
 * enquanto vale ou sem término. Com ela o interruptor fica desligado e travado: reabre-se pela vigência (#78).
 */
export function endedAtLabel(fim: string | Date | null, now = new Date()): string | null {
    if (!fim || new Date(fim).getTime() >= now.getTime()) return null
    return `Encerrada em ${brasiliaDay(fim).split("-").reverse().join("/")}`
}
