"use client"

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react"
import { useVirtualizer } from "@tanstack/react-virtual"
import { CompanyIconGlyph } from "@/components/crm/company-icon-glyph"
import { VIRTUALIZE_AFTER } from "@/components/crm/virtual-stack"
import { TextField } from "@/components/zaturno/text-field"
import { cn } from "@/lib/utils"
import type { LucideIconName } from "@/lib/companies/identity"
import { resolveCompanyIconName } from "@/lib/companies/icon-catalog"
import { companyIconOption, searchCompanyIcons } from "../../utils/company-icon-search"
import { useGridColumns } from "./useGridColumns"

interface CompanyIconPickerProps {
    /** Ícone gravado (apelido antigo ou nome do lucide). */
    value: string
    onChange: (value: LucideIconName) => void
    disabled?: boolean
    "aria-labelledby": string
}

/** Botão de 40px + 8px de espaço. */
const CELL = 48
/** Altura da grade: 4 linhas por vez, o resto na rolagem. */
const VISIBLE_ROWS = 4

/**
 * Ícone do CRM (ZC-22): todos os ícones do lucide, poucos por vez (grade virtualizada de 4 linhas) com busca pelo
 * nome em pt-BR ou no lucide. Escolha única como num grupo de rádios: setas trocam a escolha dentro do resultado da
 * busca; a escolha atual fica sempre visível acima da grade.
 */
export function CompanyIconPicker({ value, onChange, disabled, "aria-labelledby": labelledBy }: CompanyIconPickerProps) {
    const [term, setTerm] = useState("")
    const scrollRef = useRef<HTMLDivElement>(null)
    const columns = useGridColumns(scrollRef, CELL)
    // Ícone a focar depois da seta: pode estar fora da área visível, então o foco vai quando o botão dele montar.
    const pendingFocus = useRef<LucideIconName | null>(null)
    const selected = resolveCompanyIconName(value)
    const current = companyIconOption(selected)
    const options = useMemo(() => searchCompanyIcons(term), [term])
    const rows = Math.ceil(options.length / columns)
    const virtualized = rows > VIRTUALIZE_AFTER
    // eslint-disable-next-line react-hooks/incompatible-library -- padrão do TanStack Virtual
    const virtualizer = useVirtualizer({
        count: rows,
        enabled: virtualized,
        getScrollElement: () => scrollRef.current,
        estimateSize: () => CELL,
        overscan: 8,
        initialRect: { width: 0, height: CELL * VISIBLE_ROWS },
    })
    const mountedRows = virtualized ? virtualizer.getVirtualItems().map((item) => item.index) : Array.from({ length: rows }, (_, row) => row)
    const selectedIndex = options.findIndex((option) => option.name === selected)
    const selectedRow = selectedIndex < 0 ? -1 : Math.floor(selectedIndex / columns)
    // Uma parada de Tab sempre montada: o escolhido, se a linha dele está na tela; senão, o primeiro botão montado.
    const tabbable = mountedRows.includes(selectedRow) ? selected : options[(mountedRows[0] ?? 0) * columns]?.name

    // Ao abrir, a grade já mostra o ícone gravado (que pode estar no meio do catálogo). A linha dele depende das
    // colunas, medidas depois da primeira pintura: a rolagem é refeita a cada nova medida até a pessoa mexer na grade
    // (buscar, escolher, usar as setas ou rolar), para não tirar a vista do que ela está olhando.
    const userMoved = useRef(false)
    const markUserMoved = () => {
        userMoved.current = true
    }
    useEffect(() => {
        if (userMoved.current || selectedRow < 0) return
        // Linhas de altura fixa: a posição é a linha × 48px (o TanStack Virtual acompanha pela rolagem).
        if (scrollRef.current) scrollRef.current.scrollTop = selectedRow * CELL
    }, [selectedRow, columns])

    // Busca nova: a lista recomeça do topo, com os resultados mais relevantes à vista.
    const onSearch = (next: string) => {
        markUserMoved()
        setTerm(next)
        scrollRef.current?.scrollTo({ top: 0 })
    }

    const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
        if (!step) return
        event.preventDefault()
        markUserMoved()
        const next = (index + step + options.length) % options.length
        const name = options[next]!.name
        pendingFocus.current = name
        onChange(name)
        const scroller = scrollRef.current
        if (scroller) {
            const top = Math.floor(next / columns) * CELL
            if (top < scroller.scrollTop || top + CELL > scroller.scrollTop + scroller.clientHeight) scroller.scrollTop = top
        }
    }

    const renderRow = (row: number) => (
        <div className="grid gap-2 pb-2" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
            {options.slice(row * columns, row * columns + columns).map((option, offset) => {
                const index = row * columns + offset
                const checked = option.name === selected
                return (
                    <button
                        key={option.name}
                        type="button"
                        role="radio"
                        ref={(node) => {
                            if (node && pendingFocus.current === option.name) {
                                pendingFocus.current = null
                                node.focus()
                            }
                        }}
                        data-icon-option={option.name}
                        aria-checked={checked}
                        aria-label={option.label}
                        title={option.label}
                        tabIndex={option.name === tabbable ? 0 : -1}
                        disabled={disabled}
                        onClick={() => {
                            markUserMoved()
                            onChange(option.name)
                        }}
                        onKeyDown={(event) => onKeyDown(event, index)}
                        className={cn(
                            "flex h-10 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                            checked ? "border-primary bg-[var(--sp-background-brand-subtlest)] text-[var(--sp-text-brand)]" : "border-input text-muted-foreground hover:bg-muted",
                        )}
                    >
                        <CompanyIconGlyph icone={option.name} className="h-5 w-5" />
                    </button>
                )
            })}
        </div>
    )

    return (
        <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2 text-sm text-subtle" data-testid="company-icon-current">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-primary bg-[var(--sp-background-brand-subtlest)] text-[var(--sp-text-brand)]">
                    <CompanyIconGlyph icone={current.name} className="h-5 w-5" />
                </span>
                <span className="min-w-0 truncate">
                    Escolhido: <span className="font-semibold text-default">{current.label}</span>
                </span>
            </div>
            <TextField
                label="Buscar ícone"
                isLabelHidden
                iconBefore="search"
                placeholder="Buscar ícone"
                value={term}
                onChange={(event) => onSearch(event.target.value)}
                disabled={disabled}
            />
            <p className="sr-only" aria-live="polite">
                {options.length === 1 ? "1 ícone" : `${options.length.toLocaleString("pt-BR")} ícones`}
            </p>
            <div
                ref={scrollRef}
                className="overflow-y-auto pr-1"
                style={{ maxHeight: CELL * VISIBLE_ROWS }}
                onWheel={markUserMoved}
                onTouchMove={markUserMoved}
                onPointerDown={markUserMoved}
                onKeyDown={markUserMoved}
            >
                {options.length === 0 ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">Nenhum ícone encontrado.</p>
                ) : (
                    <div role="radiogroup" aria-labelledby={labelledBy}>
                        {virtualized ? (
                            <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
                                {virtualizer.getVirtualItems().map((item) => (
                                    <div key={`${term}:${columns}:${item.index}`} style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${item.start}px)` }}>
                                        {renderRow(item.index)}
                                    </div>
                                ))}
                            </div>
                        ) : (
                            mountedRows.map((row) => <div key={`${term}:${columns}:${row}`}>{renderRow(row)}</div>)
                        )}
                    </div>
                )}
            </div>
        </div>
    )
}
