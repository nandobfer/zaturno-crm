"use client"

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/crm/table"
import { SEGMENT_LABELS } from "@/features/sales-agent/constants"
import { cn } from "@/lib/utils"
import type { AgentFilters } from "../../hooks/useSalesAgentDashboard"
import type { SalesAgentDashboardDto } from "../../types"
import { formatValue } from "../../utils/format"
import { Section, SectionEmpty } from "../TabContent"

export const pctOrDash = (value: number | null) => (value === null ? "—" : formatValue(value, "percent"))

interface Props {
    data: SalesAgentDashboardDto
    filters: AgentFilters
    onToggle: <K extends keyof AgentFilters>(key: K, value: Exclude<AgentFilters[K], "">) => void
}

/** Por segmento do cliente (clique filtra) e resultado de cada jogada. */
export function AgentSegmentPlaysBlock({ data, filters, onToggle }: Props) {
    const noPlays = data.jogadas.every((play) => play.oferecidas === 0)
    return (
        <div className="grid gap-3 lg:grid-cols-2">
            <Section title="Por segmento do cliente" description="Atendimentos, % com cotação e conversão · clique para filtrar">
                {data.segmentos.every((row) => row.atendimentos === 0) ? (
                    <SectionEmpty>Sem dados no período</SectionEmpty>
                ) : (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Segmento</TableHead>
                                <TableHead className="text-right">Atendimentos</TableHead>
                                <TableHead className="text-right">% com cotação</TableHead>
                                <TableHead className="text-right">Conversão</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {data.segmentos.map((row) => {
                                const selected = filters.segmento === row.segmento
                                return (
                                    <TableRow key={row.segmento} data-segmento={row.segmento} className={cn(filters.segmento && !selected && "opacity-50")}>
                                        <TableCell>
                                            <button
                                                type="button"
                                                aria-pressed={selected}
                                                onClick={() => onToggle("segmento", row.segmento)}
                                                className="rounded font-medium underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                            >
                                                {SEGMENT_LABELS[row.segmento]}
                                            </button>
                                        </TableCell>
                                        <TableCell className="text-right tabular-nums">{formatValue(row.atendimentos)}</TableCell>
                                        <TableCell className="text-right tabular-nums">{pctOrDash(row.taxaCotacao)}</TableCell>
                                        <TableCell className="text-right tabular-nums">{pctOrDash(row.taxaConversao)}</TableCell>
                                    </TableRow>
                                )
                            })}
                        </TableBody>
                    </Table>
                )}
            </Section>
            <Section title="Jogadas" description="Oferecidas, aceitas e % de aceite" info="Oferecida = o agente ofereceu a jogada ao cliente (aceita ou recusada). Jogadas identificadas e não oferecidas não entram.">
                {noPlays ? (
                    <SectionEmpty>Sem dados no período</SectionEmpty>
                ) : (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Jogada</TableHead>
                                <TableHead className="text-right">Oferecidas</TableHead>
                                <TableHead className="text-right">Aceitas</TableHead>
                                <TableHead className="text-right">% de aceite</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {data.jogadas.map((row) => (
                                <TableRow key={row.jogada} data-jogada={row.jogada}>
                                    <TableCell className="font-medium">{row.label}</TableCell>
                                    <TableCell className="text-right tabular-nums">{formatValue(row.oferecidas)}</TableCell>
                                    <TableCell className="text-right tabular-nums">{formatValue(row.aceitas)}</TableCell>
                                    <TableCell className="text-right tabular-nums">{pctOrDash(row.taxaAceite)}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
            </Section>
        </div>
    )
}
