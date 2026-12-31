import { IMPEDIMENT_LABELS, type Impediment } from "../../constants"
import { IMPEDIMENT_GUIDANCE } from "./constants"
import type { GuidedImpediment } from "./types"

export const guided = (codes: readonly Impediment[]): GuidedImpediment[] => codes.map((codigo) => ({ codigo, texto: IMPEDIMENT_LABELS[codigo], orientacao: IMPEDIMENT_GUIDANCE[codigo] ?? null }))
