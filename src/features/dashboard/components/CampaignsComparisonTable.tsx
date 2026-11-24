"use client"

import { motion } from "framer-motion"
import { AlertTriangle } from "lucide-react"
import { tableRow } from "@/components/motion/presets"
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/crm/table"
import { CampaignStatusPill } from "@/features/campaigns/components/list/CampaignStatusPill"
import { GoalStatusBadge } from "@/features/campaigns/components/goals/GoalStatusBadge"
import { goalPercent } from "@/features/campaigns/components/goals/GoalProgress"
import { CAMPAIGN_STATUS_LABEL, type CampaignStatus } from "@/features/campaigns/constants"
import type { CampaignsDashboardDto } from "../types"
import { useTableSort, type SortValue } from "../hooks/useTableSort"
import { formatValue } from "../utils/format"
import { SortableTableHead } from "./SortableTableHead"

const orDash = (value: number | null | undefined, format: Parameters<typeof formatValue>[1]) => (value === null || value === undefined ? "—" : formatValue(value, format))

type Row = CampaignsDashboardDto["tabela"][number]
type Column = "campanha" | "status" | "disparos" | "taxaResposta" | "leads" | "optOuts" | "convertido" | "metaFinanceira" | "agenteAtendimentos" | "agenteConversao" | "custoReal" | "retorno" | "taxaOptOut"

const ACCESSORS: Record<Column, (row: Row) => SortValue> = {
    campanha: (row) => `${row.codigo} ${row.nome}`,
    status: (row) => CAMPAIGN_STATUS_LABEL[row.status as CampaignStatus] ?? row.status,
    disparos: (row) => row.disparos,
    taxaResposta: (row) => row.taxaResposta,
    leads: (row) => row.leads,
    optOuts: (row) => row.optOuts,
    convertido: (row) => row.convertido,
    metaFinanceira: (row) => row.metaFinanceira?.progresso,
    agenteAtendimentos: (row) => row.agenteAtendimentos,
    agenteConversao: (row) => row.agenteConversao,
    custoReal: (row) => row.custoReal,
    retorno: (row) => row.retorno,
    taxaOptOut: (row) => row.taxaOptOut,
}
const TEXT_COLUMNS: readonly Column[] = ["campanha", "status"]

/**
 * Comparativo por campanha, ordenável por qualquer coluna; custo real, retorno e taxa de opt-out só para quem vê custos; as
 * colunas do Agente Vendedor só para quem vê a atuação do agente ("—" quando ele não atendeu).
 */
export function CampaignsComparisonTable({ data }: { data: CampaignsDashboardDto }) {
    const withCosts = data.custoIndisponivel !== undefined
    const withAgent = data.tabela.some((row) => row.agenteAtendimentos !== undefined)
    const { rows, sort, toggle } = useTableSort(data.tabela, ACCESSORS, TEXT_COLUMNS)
    const head = (column: Column, label: string, align: "left" | "right" = "right") => <SortableTableHead label={label} align={align} direction={sort?.column === column ? sort.direction : null} onSort={() => toggle(column)} />
    return (
        <>
            {withCosts && (data.custoIndisponivel || data.custoParcial) && (
                <p className="mb-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                    {data.custoIndisponivel ?? "Custo real parcial: a Meta consolida os valores em algumas horas."}
                </p>
            )}
            <div className="overflow-x-auto">
                <Table>
                    <TableHeader>
                        <TableRow>
                            {head("campanha", "Campanha", "left")}
                            {head("status", "Status", "left")}
                            {head("disparos", "Disparos")}
                            {head("taxaResposta", "Taxa de resposta")}
                            {head("leads", "Leads")}
                            {head("optOuts", "Opt-outs")}
                            {head("convertido", "Convertido")}
                            {head("metaFinanceira", "Meta financeira")}
                            {withAgent && head("agenteAtendimentos", "Atendimentos do agente")}
                            {withAgent && head("agenteConversao", "Conversão do agente")}
                            {withCosts && head("custoReal", "Custo real")}
                            {withCosts && head("retorno", "Retorno")}
                            {withCosts && head("taxaOptOut", "Taxa de opt-out")}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {rows.map((row) => (
                            <motion.tr key={row.id} layout="position" variants={tableRow} initial="hidden" animate="visible" className="border-b transition-colors hover:bg-muted/50" data-campaign={row.id}>
                                <TableCell className="max-w-[320px] truncate font-medium" title={`${row.codigo} · ${row.nome}`}>
                                    <span className="text-muted-foreground">{row.codigo}</span> · {row.nome}
                                </TableCell>
                                <TableCell>
                                    <CampaignStatusPill status={row.status as CampaignStatus} />
                                </TableCell>
                                <TableCell className="text-right tabular-nums">{formatValue(row.disparos)}</TableCell>
                                <TableCell className="text-right tabular-nums">{orDash(row.taxaResposta, "percent")}</TableCell>
                                <TableCell className="text-right tabular-nums">{formatValue(row.leads)}</TableCell>
                                <TableCell className="text-right tabular-nums">{formatValue(row.optOuts)}</TableCell>
                                <TableCell className="text-right font-medium tabular-nums">{formatValue(row.convertido, "brl")}</TableCell>
                                <TableCell className="text-right tabular-nums" data-testid="meta-financeira">
                                    {row.metaFinanceira ? (
                                        <span className="inline-flex items-center justify-end gap-1.5">
                                            <span className="font-mono">{row.metaFinanceira.progresso === null ? "—" : goalPercent(row.metaFinanceira.progresso)}</span>
                                            {row.metaFinanceira.status && <GoalStatusBadge status={row.metaFinanceira.status} />}
                                        </span>
                                    ) : (
                                        "—"
                                    )}
                                </TableCell>
                                {withAgent && <TableCell className="text-right tabular-nums" data-coluna="agente-atendimentos">{orDash(row.agenteAtendimentos, "number")}</TableCell>}
                                {withAgent && <TableCell className="text-right tabular-nums" data-coluna="agente-conversao">{row.agenteAtendimentos ? orDash(row.agenteConversao, "percent") : "—"}</TableCell>}
                                {withCosts && <TableCell className="text-right tabular-nums">{row.custoReal != null && row.custoMoeda ? row.custoReal.toLocaleString("pt-BR", { style: "currency", currency: row.custoMoeda }) : "—"}</TableCell>}
                                {withCosts && <TableCell className="text-right tabular-nums">{row.retorno === null || row.retorno === undefined ? "—" : `${row.retorno.toLocaleString("pt-BR")}×`}</TableCell>}
                                {withCosts && <TableCell className="text-right tabular-nums">{orDash(row.taxaOptOut, "percent")}</TableCell>}
                            </motion.tr>
                        ))}
                    </TableBody>
                </Table>
            </div>
        </>
    )
}
