"use client"

import { InterestFlames } from "@/components/crm/interest-flames"
import { cn } from "@/lib/utils"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import { formatCustomFieldValue } from "@/features/custom-fields/utils/format"
import { formatDocument } from "@/features/clients/utils/document"
import { formatPhone } from "@/features/clients/utils/phone"
import { STAGE_LABEL, type LeadStage } from "../../constants"
import type { LeadRowDto } from "../../types"
import { brl, formatDateTime, formatDay, idleLabel, responsibleLabel } from "../../utils/lead-table-columns"
import { isCustomColumn, type TableColumnKey } from "../../utils/lead-table"
import { AgentQuoteBadge, ClosedCampaignBadge, NoClientBadge } from "../LeadBadges"

const Empty = () => <span className="text-muted-foreground">—</span>

const STAGE_TONE: Record<LeadStage, string> = {
    prospeccao: "border-slate-300 bg-slate-50 text-slate-700 dark:bg-slate-900/40 dark:text-slate-300",
    lead: "border-sky-300 bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300",
    venda_quente: "border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
    convertido: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
    perdido: "border-red-300 bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300",
    opt_out: "border-zinc-300 bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
}

const VALIDITY_TONE = { valida: "text-muted-foreground", vencendo: "text-amber-700 dark:text-amber-400", vencida: "text-red-600 dark:text-red-400" } as const

/** Conteúdo de uma célula da visão Lista (mesmos selos do card do kanban). */
export function LeadTableCell({ row, column, fields }: { row: LeadRowDto; column: TableColumnKey; fields: readonly CustomFieldDto[] }) {
    if (isCustomColumn(column)) {
        const def = fields.find((field) => `campo:${field.chave}` === column)
        const text = def ? formatCustomFieldValue(def, row.campos[def.chave] ?? undefined) : null
        return text ? <span className="block truncate text-xs" title={text}>{text}</span> : <Empty />
    }
    switch (column) {
        case "cliente":
            return (
                <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-sm font-medium" title={row.razaoSocial}>
                        {row.razaoSocial}
                    </span>
                    <span className="truncate text-[11px] text-muted-foreground">
                        {row.semCliente
                            ? row.celular
                                ? formatPhone(row.celular)
                                : "Sem documento"
                            : [row.documento ? formatDocument(row.documento) : null, [row.cidade, row.uf].filter(Boolean).join("/") || null].filter(Boolean).join(" · ") || "—"}
                    </span>
                    {row.semCliente && <NoClientBadge className="w-fit" />}
                </span>
            )
        case "etapa":
            return (
                <span className="flex flex-col items-start gap-0.5">
                    <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium", STAGE_TONE[row.etapa])} title={row.etapa === "perdido" && row.motivoPerda ? `Motivo: ${row.motivoPerda}` : undefined}>
                        {STAGE_LABEL[row.etapa]}
                    </span>
                </span>
            )
        case "responsavel":
            return <span className={cn("block truncate text-xs", !row.responsavelId && "font-medium text-amber-700 dark:text-amber-400")}>{responsibleLabel(row)}</span>
        case "filial":
            return row.filialNome ? <span className="block truncate text-xs">{row.filialNome}</span> : <Empty />
        case "interesse":
            return <InterestFlames value={row.interesse} />
        case "cotacao":
            if (!row.cotacao) return <Empty />
            return (
                <span className="flex flex-col gap-0.5">
                    <span className="flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {brl(row.cotacao.valor)}
                        {row.cotacao.doAgente && <AgentQuoteBadge />}
                    </span>
                    {row.cotacao.validaAte && (
                        <span className={cn("text-[11px]", VALIDITY_TONE[row.cotacao.situacao ?? "valida"])}>
                            {row.cotacao.situacao === "vencida" ? "Venceu em" : "Até"} {formatDay(row.cotacao.validaAte)}
                        </span>
                    )}
                </span>
            )
        case "ultimaMovimentacao":
            return <span className="whitespace-nowrap text-xs text-muted-foreground">{formatDateTime(row.ultimaAlteracaoEm)}</span>
        case "diasParado":
            return <span className={cn("whitespace-nowrap text-xs tabular-nums", row.diasParado > 30 ? "font-semibold text-red-600 dark:text-red-400" : row.diasParado > 15 ? "text-amber-700 dark:text-amber-400" : "")}>{idleLabel(row.diasParado)}</span>
        case "campanha":
            if (!row.campanhaNome) return <Empty />
            return (
                <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-xs" title={row.campanhaNome}>
                        {row.campanhaNome}
                    </span>
                    {row.campanhaEncerrada && <ClosedCampaignBadge className="w-fit" />}
                </span>
            )
        case "ultimaMensagem":
            return row.ultimaMensagemEm ? <span className="whitespace-nowrap text-xs text-muted-foreground">{formatDateTime(row.ultimaMensagemEm)}</span> : <Empty />
        case "janela":
            return (
                <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium", row.janelaAberta ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300" : "bg-muted text-muted-foreground")}>
                    {row.janelaAberta ? "Aberta" : "Fechada"}
                </span>
            )
        case "cotacaoNaoFechada": {
            const cell = row.cotacaoNaoFechada
            if (!cell) return <Empty />
            const lost = cell.situacao === "perdida"
            return (
                <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="flex items-center gap-1.5 font-mono text-xs font-semibold tabular-nums">
                        {brl(cell.valor)}
                        {cell.extras > 0 && (
                            <span className="rounded-full bg-muted px-1.5 text-[10px] font-medium text-muted-foreground" title={`Mais ${cell.extras} cotação(ões) não fechada(s) deste lead`}>
                                +{cell.extras}
                            </span>
                        )}
                    </span>
                    <span className="text-[11px] text-muted-foreground">Enviada em {formatDay(cell.enviadaEm)}</span>
                    <span
                        className={cn(
                            "inline-flex w-fit max-w-full truncate rounded-full border px-2 py-0.5 text-[11px] font-medium",
                            lost ? "border-red-300 bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300" : "border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
                        )}
                        title={lost && cell.motivo ? `Motivo: ${cell.motivo}` : undefined}
                    >
                        {lost ? "Perdida" : "Vencida"}
                        {lost && cell.motivo ? ` · ${cell.motivo}` : ""}
                    </span>
                </span>
            )
        }
        case "bolsaoMotivo":
        case "bolsaoDesde":
            return <Empty />
    }
}
