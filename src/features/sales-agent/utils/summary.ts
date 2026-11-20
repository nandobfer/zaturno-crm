import {
    LINK_CONTACT_NOTICE,
    NOT_OFFERED_LABELS,
    PLAY_LABELS,
    PLAY_SITUATION_LABELS,
    PURCHASES_UNAVAILABLE_NOTICE,
    QUANTITY_TO_CONFIRM,
    SEGMENT_LABELS,
    type InfoOrigin,
    type NotOfferedReason,
    type Play,
    type PlaySituation,
    type Segment,
} from "../constants"
import { qualificationLine } from "./qualification"

/**
 * Nota de resumo da passagem (módulo PURO), visível só para a equipe: necessidade, segmento,
 * informações qualificadas, opções apresentadas e a escolhida, oportunidades e motivo. Na passagem
 * por "Agente indisponível", só o motivo e as informações já registradas.
 */

export interface SummaryInput {
    motivo: string
    segmento: Segment
    grupo: "jogadas" | "controle"
    qualificacao: Array<{ informacao: string; valor: string; origem: InfoOrigin; confirmada: boolean }>
    considerados: string[]
    escolhidos: Array<{ nome: string; quantidade: number | null; ofertaExtra: boolean }>
    jogadas: Array<{ jogada: Play; situacao: PlaySituation; motivo: NotOfferedReason | null; detalhe: string }>
    perfilIndisponivel: boolean
    /** Frota pode aparecer ao vendedor (ele já a vê na ficha). */
    frota: Array<{ segmento: string; quantidade: string }>
    semCliente: boolean
    indisponivel: boolean
    cotacao: string | null
}

export interface SummaryOutput {
    necessidade: string
    objecoes: string[]
    opcoesApresentadas: string[]
    texto: string
}

export function playLine(play: SummaryInput["jogadas"][number]): string {
    const reason = play.situacao === "nao_oferecida" && play.motivo ? ` (${NOT_OFFERED_LABELS[play.motivo]})` : ""
    return `${PLAY_LABELS[play.jogada]} — ${PLAY_SITUATION_LABELS[play.situacao]}${reason}`
}

export function buildHandoffSummary(input: SummaryInput): SummaryOutput {
    const infos = input.qualificacao.map((info) => qualificationLine(info))
    const necessidade = infos.length ? infos.slice(0, 3).join("; ") : "Não informada"
    const lines: string[] = [`Motivo: ${input.motivo}`]
    if (input.indisponivel) {
        if (infos.length) lines.push("", "Informações qualificadas:", ...infos.map((line) => `• ${line}`))
        return { necessidade, objecoes: [], opcoesApresentadas: [], texto: lines.join("\n") }
    }
    lines.push(`Segmento: ${SEGMENT_LABELS[input.segmento]}${input.grupo === "controle" ? " · grupo de controle" : ""}`)
    if (input.perfilIndisponivel) lines.push(PURCHASES_UNAVAILABLE_NOTICE)
    lines.push("", "Necessidade:", `• ${necessidade}`)
    if (infos.length) lines.push("", "Informações qualificadas:", ...infos.map((line) => `• ${line}`))
    if (input.considerados.length) lines.push("", "Opções apresentadas:", ...input.considerados.slice(0, 6).map((name) => `• ${name}`))
    if (input.escolhidos.length) {
        lines.push("", "Escolhidos:", ...input.escolhidos.map((item) => `• ${item.nome} × ${item.quantidade ?? `1 (${QUANTITY_TO_CONFIRM})`}${item.ofertaExtra ? " · oferta extra" : ""}`))
        if (input.semCliente) lines.push(LINK_CONTACT_NOTICE)
    }
    if (input.jogadas.length || input.frota.length) {
        lines.push("", "Oportunidades:", ...input.jogadas.map((play) => `• ${playLine(play)}`))
        if (input.frota.length) lines.push(`• Frota: ${input.frota.map((item) => `${item.segmento} (${item.quantidade})`).join(", ")}`)
    }
    if (input.cotacao) lines.push("", `Cotação montada: ${input.cotacao}`)
    return { necessidade, objecoes: [], opcoesApresentadas: input.considerados.slice(0, 6), texto: lines.join("\n") }
}
