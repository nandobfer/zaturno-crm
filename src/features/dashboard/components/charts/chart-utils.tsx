"use client"

import { useReducedMotion } from "framer-motion"
import { formatValue, NO_DATA, type ValueFormat } from "../../utils/format"

/**
 * Gráfico clicável pelo teclado e pelo leitor de tela: um botão por item, escondido até receber o
 * foco (o clique com o mouse fica no próprio desenho). `aria-pressed` marca o filtro aplicado.
 */
export function ChartSelectButtons<T extends { id: string; label: string }>({ label, items, selected, onSelect }: { label: string; items: readonly T[]; selected: string | null; onSelect: (item: T) => void }) {
    return (
        <div role="group" aria-label={`Filtrar por ${label.toLowerCase()}`} className="sr-only flex flex-wrap gap-1.5 focus-within:not-sr-only focus-within:mt-2">
            {items.map((item) => (
                <button key={item.id} type="button" aria-pressed={selected === item.id} onClick={() => onSelect(item)} className="rounded-full border px-2 py-0.5 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-primary/10">
                    {item.label}
                </button>
            ))}
        </div>
    )
}

/** Cor `n` da paleta da empresa (`--chart-1..6`, ciclando). */
export const chartColor = (index: number) => `var(--chart-${(index % 6) + 1})`

/** Cor das etapas do funil (do sistema, iguais em todas as empresas). */
export const stageColor = (stage: string) => `var(--color-stage-${stage.replace(/_/g, "-")})`

/**
 * Animação dos gráficos: a do próprio recharts (exceção registrada no AGENTS.md — Framer Motion
 * continua para cards, blocos e abas), desligada para quem pede movimento reduzido. No máximo 0,3 s (#78).
 */
export function useChartAnimation() {
    const reduce = useReducedMotion()
    return { isAnimationActive: !reduce, animationDuration: 300, animationEasing: "ease-out" as const }
}

/** Tooltip na frente do número sobreposto ao centro (rosca, medidor, anel). */
export const TOOLTIP_ON_TOP = { zIndex: 20 } as const

export const fmt = (value: number | null | undefined, format: ValueFormat = "number") => (value === null || value === undefined ? NO_DATA : formatValue(value, format))

export const percent = (part: number, total: number) => (total > 0 ? `${Math.round((part / total) * 100)}%` : "—")

/** Eixo compacto (1,2 mil · 3,4 mi · R$ 12 mil). */
export function compactTick(value: number, format: ValueFormat = "number"): string {
    const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(value)
    if (format === "brl") return `R$ ${compact}`
    if (format === "percent") return `${compact}%`
    return compact
}

/**
 * Os mesmos números em tabela oculta: leitor de tela lê o gráfico como dados (e os testes
 * conferem os valores sem depender do desenho).
 */
export function ChartDataTable({ caption, rows }: { caption: string; rows: Array<{ label: string; values: string[] }> }) {
    // `sr-only` no contêiner, não na tabela: o navegador desenha o `<caption>` fora da caixa da
    // tabela, então o título vazava flutuando sobre a tela. O nome vai em `aria-label`.
    return (
        // `relative` envolve o `sr-only` (absoluto): sem ancestral posicionado ele ia parar no fim da
        // página e deixava o layout inteiro rolar além do conteúdo.
        <div className="relative h-0 overflow-hidden" data-chart-table-anchor="">
        <div className="sr-only" data-chart-table="">
        <table aria-label={caption}>
            <tbody>
                {rows.map((row) => (
                    <tr key={row.label} data-barra={row.label}>
                        <th scope="row">{row.label}</th>
                        {row.values.map((value, index) => (
                            <td key={index}>{value}</td>
                        ))}
                    </tr>
                ))}
            </tbody>
        </table>
        </div>
        </div>
    )
}
