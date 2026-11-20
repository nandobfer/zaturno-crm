"use client"

import { format, parseISO } from "date-fns"
import { ptBR } from "date-fns/locale"
import type { SalesAgentDashboardDto } from "../../types"
import { LinesChart } from "../charts"
import { Section, SectionEmpty } from "../TabContent"

const SERIES = [
    { key: "atendimentos", label: "Atendimentos" },
    { key: "passagens", label: "Passagens" },
    { key: "conversoes", label: "Conversões" },
]

/** Atendimentos, passagens e conversões no tempo: por dia até 31 dias, por semana acima disso. */
export function AgentEvolutionBlock({ data }: { data: SalesAgentDashboardDto }) {
    const { granularidade, pontos } = data.evolucao
    const empty = pontos.every((point) => point.atendimentos === 0 && point.passagens === 0 && point.conversoes === 0)
    const label = (day: string) => format(parseISO(day), "dd/MM", { locale: ptBR })
    return (
        <Section title="Evolução no período" description={granularidade === "dia" ? "Por dia" : "Por semana (início da semana)"} info="Atendimentos pela data de início, passagens pela data da passagem e conversões pela data do aceite da cotação.">
            {empty ? (
                <SectionEmpty>Sem dados no período</SectionEmpty>
            ) : (
                <LinesChart
                    label="Evolução no período"
                    series={SERIES}
                    points={pontos.map((point) => ({ id: point.inicio, label: granularidade === "dia" ? label(point.inicio) : `Sem. ${label(point.inicio)}`, values: { atendimentos: point.atendimentos, passagens: point.passagens, conversoes: point.conversoes } }))}
                />
            )}
        </Section>
    )
}
