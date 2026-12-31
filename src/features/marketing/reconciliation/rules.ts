import { day, localDay, midnight } from "../dashboard/schemas"
export function lastWeek(now: Date) {
    const today = midnight(localDay(now))
    return new Date(+today - (((today.getUTCDay() + 6) % 7) + 7) * day)
}
export interface Slice {
    etapa: string
    destino: string
    plataforma: string
    modo: string
    janelaDias?: number | null
    atrasoMaximo?: number | null
    registros: number
    elegiveis: number
    transmitidos: number
    aceitos: number
    processados: number
    atribuidos: number
    diferencas: Record<string, number>
}

export function coverageGap(leads: number, slices: Slice[]) {
    if (!leads) return null
    const real = slices.filter((s) => s.modo === "transmissao" && s.registros > 0)
    if (!real.some((s) => s.transmitidos)) return "Sem transmissão externa para comparar com os registros do CRM."
    if (
        real.some(
            (s) =>
                s.transmitidos < s.registros || s.aceitos < s.transmitidos || s.processados < s.aceitos || s.diferencas["Confira o recebimento na plataforma"],
        ) ||
        slices.some((s) => s.diferencas["Marco sem destino em transmissão"])
    )
        return "Cobertura externa parcial: confira impedimentos, recebimento e processamento."
    return null
}
export type Entry = Pick<Slice, "etapa" | "destino" | "plataforma" | "modo"> & {
    janelaDias?: number | null
    avisos?: string[]
    atual: boolean
    semDestino?: boolean
    situacao: string
    motivos: string[]
    proof?: { atrasoSegundos?: number | null; transmitido: boolean; aceito: boolean; processado: boolean; atribuido: boolean }
}
export function accumulate(slices: Slice[], entries: Entry[]) {
    const map = new Map(slices.map((s) => [JSON.stringify([s.destino, s.etapa, s.modo]), s]))
    for (const e of entries) {
        const { etapa, destino, plataforma, modo, proof } = e,
            key = JSON.stringify([destino, etapa, modo])
        let s = map.get(key)
        if (!s) {
            s = { etapa, destino, plataforma, modo, registros: 0, elegiveis: 0, transmitidos: 0, aceitos: 0, processados: 0, atribuidos: 0, diferencas: {} }
            map.set(key, s)
            slices.push(s)
        }
        const gap = (text: string) => {
            s!.diferencas[text] = (s!.diferencas[text] ?? 0) + 1
        }
        if (!e.atual) {
            gap(proof?.aceito ? "Aceite anterior: confira a correção externa" : "Revisão substituída ou cancelada")
            continue
        }
        s.registros++
        if (e.semDestino) gap("Marco sem destino em transmissão")
        if (e.janelaDias != null) s.janelaDias = e.janelaDias
        if (proof?.atrasoSegundos != null) s.atrasoMaximo = Math.max(s.atrasoMaximo ?? 0, proof.atrasoSegundos)
        e.avisos?.forEach(gap)
        if (proof?.transmitido || ["simulado", "validado"].includes(e.situacao)) s.elegiveis++
        if (proof?.transmitido) s.transmitidos++
        if (proof?.aceito) s.aceitos++
        if (proof?.processado) s.processados++
        if (proof?.atribuido) s.atribuidos++
        if (e.motivos.length) e.motivos.forEach(gap)
        if (e.situacao === "incerto") gap("Confira o recebimento na plataforma")
        else if (e.situacao === "falha") gap("Falha na entrega ou processamento")
        else if (e.situacao === "expirado") gap("Janela de conversão encerrada")
        else if (plataforma === "CRM") gap("Avaliação local, sem comprovação externa")
        else if (modo !== "transmissao") gap("Sem transmissão real neste modo")
        else if (e.motivos.length) continue
        else if (!proof?.aceito) gap("Sem confirmação de recebimento")
        else if (!proof.processado) gap("Processamento pendente ou não informado")
    }
    return slices
}
