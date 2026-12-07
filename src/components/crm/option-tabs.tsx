"use client"

import { useRef, type KeyboardEvent } from "react"
import { Badge } from "@/components/zaturno/badge"
import { ScrollEdgeFades } from "@/components/crm/scroll-edge-fades"
import { useScrollEdges } from "@/hooks/useScrollEdges"
import { cn } from "@/lib/zaturno/utils"

/**
 * Seletor segmentado para "escolher uma opção de uma lista pequena" (2–4 opções), copiado do
 * seletor CIF/FOB do formulário de item de negociação do Smart Desk (`renderTabSelector`).
 * A cor ativa vem do tema da empresa (token `brand-bold` do DS), nunca de valores fixos.
 * Acessível como `radiogroup`: setas navegam e selecionam, Home/End vão às pontas.
 * Opções que não cabem (celular, muitos provedores) rolam na horizontal dentro do próprio seletor, com degradê nas
 * bordas e a opção marcada rolando até ficar visível; onde cabem, as larguras são as mesmas de sempre.
 */

export interface OptionTabsOption<T extends string> {
    value: T
    label: string
    /** Texto completo (dica e leitor de tela) quando `label` é abreviado. */
    title?: string
    disabled?: boolean
    /** Contador ao lado do rótulo (Badge do DS), ex.: quantos itens o filtro mostra. */
    count?: number
}

interface OptionTabsProps<T extends string> {
    options: readonly OptionTabsOption<T>[]
    value: T
    onChange: (value: T) => void
    /** Rótulo acessível do grupo (quando não há `<Label>` associado por `aria-labelledby`). */
    "aria-label"?: string
    "aria-labelledby"?: string
    id?: string
    disabled?: boolean
    size?: "xs" | "sm" | "md"
    className?: string
}

/** Utilitários que posicionam o seletor no layout de quem o usa: valem na raiz (o item do flex/grid do pai). */
const LAYOUT_UTILITY = /^-?(w|min-w|max-w|shrink|grow|basis|col|row|self|justify-self|place-self|order|m|mx|my|mt|mb|ml|mr|ms|me)(-|$)|^(flex-1|flex-auto|flex-none|flex-initial|hidden|block|inline-block|flex|inline-flex|grid|inline-grid|contents)$/

/** Separa o variante (`md:`, `[&>button]:`) do utilitário, ignorando os dois-pontos dentro de colchetes. */
function baseUtility(token: string): string {
    let depth = 0
    let start = 0
    for (let i = 0; i < token.length; i++) {
        const char = token[i]
        if (char === "[") depth++
        else if (char === "]") depth--
        else if (char === ":" && depth === 0) start = i + 1
    }
    return token.slice(start).replace(/^!/, "")
}

/**
 * Divide o `className` de quem usa: largura, encolhimento, exibição (`hidden md:flex`), grade e margens vão para a
 * raiz, que é o item do layout do pai; o acabamento (altura, alinhamento, espaçamento interno, `[&>button]:…`) fica
 * no `radiogroup`. A raiz existe por causa da rolagem com degradê (ZC-57) e não pode roubar o layout de quem usa.
 */
export function splitOptionTabsClassName(className: string | undefined): { root: string; group: string } {
    const root: string[] = []
    const group: string[] = []
    for (const token of (className ?? "").split(/\s+/).filter(Boolean)) (LAYOUT_UTILITY.test(baseUtility(token)) ? root : group).push(token)
    return { root: root.join(" "), group: group.join(" ") }
}

export function OptionTabs<T extends string>({
    options,
    value,
    onChange,
    id,
    disabled = false,
    size = "sm",
    className,
    ...aria
}: OptionTabsProps<T>) {
    const refs = useRef<Array<HTMLButtonElement | null>>([])
    const enabled = options.map((option, index) => ({ option, index })).filter(({ option }) => !disabled && !option.disabled)

    const select = (index: number) => {
        const option = options[index]
        if (!option || disabled || option.disabled) return
        onChange(option.value)
        refs.current[index]?.focus()
    }

    const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
        if (enabled.length === 0) return
        const position = enabled.findIndex((item) => item.index === index)
        let target: number | undefined
        if (event.key === "ArrowRight" || event.key === "ArrowDown") target = enabled[(position + 1) % enabled.length]?.index
        else if (event.key === "ArrowLeft" || event.key === "ArrowUp") target = enabled[(position - 1 + enabled.length) % enabled.length]?.index
        else if (event.key === "Home") target = enabled[0]?.index
        else if (event.key === "End") target = enabled[enabled.length - 1]?.index
        if (target === undefined) return
        event.preventDefault()
        select(target)
    }

    const selectedIndex = options.findIndex((option) => option.value === value)
    // Ponto de entrada do Tab: a opção marcada quando ela está habilitada; vazia ou travada, a primeira habilitada (o
    // valor salvo continua marcado). Sem nenhuma habilitada, o comportamento de antes.
    const entryIndex = enabled.some((item) => item.index === selectedIndex) ? selectedIndex : (enabled[0]?.index ?? (selectedIndex >= 0 ? selectedIndex : 0))
    const { ref, edges } = useScrollEdges(value, '[aria-checked="true"]', true)
    const classes = splitOptionTabsClassName(className)

    return (
        <div className={cn("relative min-w-0 max-w-full", classes.root)}>
            <div
                ref={ref}
                id={id}
                role="radiogroup"
                aria-label={aria["aria-label"]}
                aria-labelledby={aria["aria-labelledby"]}
                aria-disabled={disabled || undefined}
                className={cn("flex w-full gap-1 overflow-x-auto overscroll-x-contain rounded-lg bg-neutral p-1", disabled && "opacity-60", classes.group)}
            >
                {options.map((option, index) => {
                    const isActive = option.value === value
                    const isDisabled = disabled || option.disabled
                    // Roving tabindex: só o ponto de entrada entra na ordem de tabulação.
                    const focusable = index === entryIndex
                    return (
                        <button
                            key={option.value}
                            ref={(node) => {
                                refs.current[index] = node
                            }}
                            type="button"
                            role="radio"
                            aria-checked={isActive}
                            disabled={isDisabled}
                            tabIndex={focusable ? 0 : -1}
                            title={option.title}
                            aria-label={option.title}
                            onClick={() => select(index)}
                            onKeyDown={(event) => onKeyDown(event, index)}
                            className={cn(
                                "min-w-max flex-1 whitespace-nowrap rounded-md font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focused disabled:cursor-not-allowed",
                                size === "xs" ? "px-2 py-1 text-[11px]" : size === "sm" ? "px-3 py-1.5 text-xs" : "px-4 py-2 text-sm",
                                isActive ? "bg-brand-bold text-inverse shadow-sm" : "text-subtlest hover:text-default",
                            )}
                        >
                            {option.label}
                            {option.count !== undefined && <Badge count={option.count} max={9999} className={cn("ml-1.5 bg-surface-raised", isActive ? "text-default" : "text-subtle")} />}
                        </button>
                    )
                })}
            </div>
            <ScrollEdgeFades edges={edges} className="data-[edge=start]:rounded-l-lg data-[edge=end]:rounded-r-lg" />
        </div>
    )
}
