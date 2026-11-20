"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/crm/table"
import { tableRow } from "@/components/motion/presets"
import type { SalesAgentDashboardDto } from "../../types"
import { formatValue } from "../../utils/format"
import { Section, SectionEmpty } from "../TabContent"
import { pctOrDash } from "./AgentSegmentPlaysBlock"

/** Por filial do atendimento (filial do cliente). */
export function AgentBranchTable({ data }: { data: SalesAgentDashboardDto }) {
    return (
        <Section title="Por filial" description="Atendimentos, passagens, % com cotação, conversão e valor convertido">
            {data.filiais.length === 0 ? (
                <SectionEmpty>Sem dados no período</SectionEmpty>
            ) : (
                <div className="overflow-x-auto">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Filial</TableHead>
                                <TableHead className="text-right">Atendimentos</TableHead>
                                <TableHead className="text-right">Passagens</TableHead>
                                <TableHead className="text-right">% com cotação</TableHead>
                                <TableHead className="text-right">Conversão</TableHead>
                                <TableHead className="text-right">Valor convertido</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            <AnimatePresence initial={false}>
                                {data.filiais.map((row) => (
                                    <motion.tr key={row.filialId ?? "sem"} variants={tableRow} initial="hidden" animate="visible" exit="exit" className="border-b transition-colors hover:bg-muted/50" data-filial={row.nome}>
                                        <TableCell className="font-medium">{row.nome}</TableCell>
                                        <TableCell className="text-right tabular-nums">{formatValue(row.atendimentos)}</TableCell>
                                        <TableCell className="text-right tabular-nums">{formatValue(row.passagens)}</TableCell>
                                        <TableCell className="text-right tabular-nums">{pctOrDash(row.taxaCotacao)}</TableCell>
                                        <TableCell className="text-right tabular-nums">{pctOrDash(row.taxaConversao)}</TableCell>
                                        <TableCell className="text-right font-medium tabular-nums">{formatValue(row.valorConvertido, "brl")}</TableCell>
                                    </motion.tr>
                                ))}
                            </AnimatePresence>
                        </TableBody>
                    </Table>
                </div>
            )}
        </Section>
    )
}
