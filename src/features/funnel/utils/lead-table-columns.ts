import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import { formatCustomFieldValue } from "@/features/custom-fields/utils/format"
import { formatDocument } from "@/features/clients/utils/document"
import { labelOf, type FunnelBoardDto } from "../board"
import type { LeadRowDto } from "../types"
import { isCustomColumn, type FixedColumnKey, type TableColumnKey } from "./lead-table"

/** Rótulos das colunas da visão Lista (tela, menu "Colunas" e planilha). */
export const TABLE_COLUMN_LABEL: Record<FixedColumnKey, string> = {
    cliente: "Cliente",
    etapa: "Etapa",
    responsavel: "Responsável",
    filial: "Filial",
    interesse: "Interesse",
    cotacao: "Cotação",
    ultimaMovimentacao: "Última movimentação",
    diasParado: "Dias parado",
    campanha: "Campanha de origem",
    ultimaMensagem: "Última mensagem",
    janela: "Janela de 24 h",
    cotacaoNaoFechada: "Cotação não fechada",
    bolsaoMotivo: "Motivo do Bolsão",
    bolsaoDesde: "No Bolsão há",
}

export function columnLabel(key: TableColumnKey, fields: readonly Pick<CustomFieldDto, "chave" | "rotulo">[]): string {
    if (isCustomColumn(key)) return fields.find((def) => `campo:${def.chave}` === key)?.rotulo ?? key.slice("campo:".length)
    return TABLE_COLUMN_LABEL[key]
}

export const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
export const formatDay = (iso: string) => format(new Date(iso), "dd/MM/yyyy", { locale: ptBR })
export const formatDateTime = (iso: string) => format(new Date(iso), "dd/MM/yyyy HH:mm", { locale: ptBR })

export const responsibleLabel = (row: Pick<LeadRowDto, "responsavelId" | "responsavelNome">) => (row.responsavelId ? (row.responsavelNome ?? "Usuário removido") : "Sem responsável")

export const idleLabel = (dias: number) => (dias === 0 ? "Hoje" : dias === 1 ? "1 dia" : `${dias} dias`)

/** Texto de uma célula (planilha exportada; "—" quando vazio). */
export function columnText(row: LeadRowDto, key: TableColumnKey, fields: readonly CustomFieldDto[], board?: FunnelBoardDto): string {
    if (isCustomColumn(key)) {
        const def = fields.find((field) => `campo:${field.chave}` === key)
        return (def && formatCustomFieldValue(def, row.campos[def.chave] ?? undefined)) ?? "—"
    }
    switch (key) {
        case "cliente":
            return [row.razaoSocial, row.documento ? formatDocument(row.documento) : null, [row.cidade, row.uf].filter(Boolean).join("/") || null, row.semCliente ? "Sem cliente" : null]
                .filter(Boolean)
                .join(" · ")
        case "etapa":
            return labelOf(board, row.etapa)
        case "responsavel":
            return responsibleLabel(row)
        case "filial":
            return row.filialNome ?? "—"
        case "interesse":
            return String(row.interesse)
        case "cotacao":
            return row.cotacao ? `${brl(row.cotacao.valor)}${row.cotacao.validaAte ? ` · válida até ${formatDay(row.cotacao.validaAte)}` : ""}${row.cotacao.doAgente ? " · Agente" : ""}` : "—"
        case "ultimaMovimentacao":
            return formatDateTime(row.ultimaAlteracaoEm)
        case "diasParado":
            return String(row.diasParado)
        case "campanha":
            return row.campanhaNome ? `${row.campanhaNome}${row.campanhaEncerrada ? " (encerrada)" : ""}` : "—"
        case "ultimaMensagem":
            return row.ultimaMensagemEm ? formatDateTime(row.ultimaMensagemEm) : "—"
        case "janela":
            return row.janelaAberta ? "Aberta" : "Fechada"
        case "cotacaoNaoFechada":
            return row.cotacaoNaoFechada ? unclosedColumnText(row.cotacaoNaoFechada) : "—"
        case "bolsaoMotivo":
        case "bolsaoDesde":
            return "—"
    }
}

/** "R$ 1.200,00 · enviada em 10/11/2026 · Perdida (Preço acima do esperado) +2". */
export function unclosedColumnText(cell: NonNullable<LeadRowDto["cotacaoNaoFechada"]>): string {
    const status = cell.situacao === "perdida" ? `Perdida${cell.motivo ? ` (${cell.motivo})` : ""}` : "Vencida"
    return `${brl(cell.valor)} · enviada em ${formatDay(cell.enviadaEm)} · ${status}${cell.extras > 0 ? ` +${cell.extras}` : ""}`
}
