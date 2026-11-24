import { AGENDA_END_HOUR, AGENDA_START_HOUR } from "../constants"
import { minutesOf } from "./brasilia-time"

/** Medidas da grade de horas da Agenda (compartilhadas pela grade, blocos, linha guia e "agora"). */
export const HOUR_PX = 48
export const HOURS = Array.from({ length: AGENDA_END_HOUR - AGENDA_START_HOUR }, (_, index) => AGENDA_START_HOUR + index)
export const GRID_HEIGHT = HOURS.length * HOUR_PX
/** Altura mínima de um bloco (para o rótulo continuar legível). */
export const MIN_BLOCK_PX = 20

/** Posição vertical (px) de um horário em minutos desde a meia-noite. */
export const topOfMinutes = (minutes: number) => ((minutes - AGENDA_START_HOUR * 60) / 60) * HOUR_PX
export const topOf = (time: string) => topOfMinutes(minutesOf(time))
export const heightOf = (inicio: string, fim: string) => Math.max(MIN_BLOCK_PX, ((minutesOf(fim) - minutesOf(inicio)) / 60) * HOUR_PX)
