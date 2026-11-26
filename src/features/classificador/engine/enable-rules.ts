import { CLASSES_MIN, type ClassificadorTab, type SignalWeights } from "../constants"
import { weightsSum } from "../schemas"

/** O que falta para ligar o Classificador (PURO). Cada item leva à aba certa. */

export interface MissingItem {
    tab: ClassificadorTab
    label: string
}

export function missingToEnable(input: { comprasUltimos12Meses: boolean; pesos: SignalWeights; classes: number }): MissingItem[] {
    const missing: MissingItem[] = []
    if (!input.comprasUltimos12Meses) missing.push({ tab: "sinais", label: "ao menos uma compra nos últimos 12 meses" })
    if (weightsSum(input.pesos) !== 100) missing.push({ tab: "sinais", label: "pesos que somem 100%" })
    if (input.classes < CLASSES_MIN) missing.push({ tab: "classes", label: `ao menos ${CLASSES_MIN} classes` })
    return missing
}

const joinPt = (items: readonly string[]) => (items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`)

/** "Para ligar o Classificador, falta: {itens}." */
export function missingMessage(items: readonly MissingItem[]): string {
    return `Para ligar o Classificador, falta: ${joinPt(items.map((item) => item.label))}.`
}
