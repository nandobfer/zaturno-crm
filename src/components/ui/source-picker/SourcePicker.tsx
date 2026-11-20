"use client"

import { useRef, useState, type KeyboardEvent } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { currentSourceLabel, hasFields } from "./source-options"
import { SourceAddButton } from "./SourceAddButton"
import { SourceAutocomplete } from "./SourceAutocomplete"
import { SourcePanel } from "./SourcePanel"
import { SourcePickerTrigger } from "./SourcePickerTrigger"
import type { SourceOptions, SourcePick, SourcePickerVariant } from "./types"

export interface SourcePickerProps {
    /** Origens disponíveis: `{ origem: { label, icon, fields? } }`, na ordem de exibição. */
    options: SourceOptions
    /** Nome do que recebe a origem, para leitores de tela (ex.: "Mensagem {{1}}"). */
    label: string
    variant?: SourcePickerVariant
    /** Origem atual (só na variação padrão; as com "+" são ação de adicionar). */
    value?: SourcePick
    /** Aberto controlado (ex.: um seletor aberto por vez). Sem `open`, o componente controla. */
    open?: boolean
    onOpenChange?: (open: boolean) => void
    onPick: (source: SourcePick) => void
    disabled?: boolean
    /** Texto do botão "+" (dica e leitor de tela). */
    addLabel?: string
    /** Texto do botão padrão sem origem escolhida. */
    placeholder?: string
    /** Variação reduzida dentro de `Dialog`. */
    modal?: boolean
}

/**
 * Escolha de origem com três variações: `padrao` (botão com a origem atual que expande o painel em
 * dois níveis), `completa` ("+" que expande o mesmo painel, sem mostrar valor) e `reduzida` ("+"
 * que abre uma busca entre todas as opções). Escolher dispara `onPick` e fecha.
 */
export function SourcePicker({ variant = "padrao", ...props }: SourcePickerProps) {
    if (variant === "reduzida") {
        return <SourceAutocomplete options={props.options} addLabel={props.addLabel ?? "Adicionar origem"} onPick={props.onPick} onOpenChange={props.onOpenChange} disabled={props.disabled} modal={props.modal} />
    }
    return <InlineSourcePicker {...props} full={variant === "completa"} />
}

function InlineSourcePicker({ options, label, value, open, onOpenChange, onPick, disabled, addLabel = "Adicionar origem", placeholder = "Escolher origem", full }: Omit<SourcePickerProps, "variant" | "modal"> & { full: boolean }) {
    const reduced = useReducedMotion()
    const triggerRef = useRef<HTMLButtonElement>(null)
    const [innerOpen, setInnerOpen] = useState(false)
    const isOpen = open ?? innerOpen
    const panelId = `source-panel-${label.replace(/\W+/g, "-")}`
    const shown = full ? undefined : value
    const initialLevel = shown && hasFields(options, shown.tipo) ? shown.tipo : null

    const setOpen = (next: boolean) => {
        if (open === undefined) setInnerOpen(next)
        onOpenChange?.(next)
    }
    const close = () => {
        setOpen(false)
        triggerRef.current?.focus()
    }
    const pick = (source: SourcePick) => {
        onPick(source)
        close()
    }
    const onKeyDown = (event: KeyboardEvent) => {
        if (event.key !== "Escape") return
        event.stopPropagation()
        close()
    }

    return (
        <div onKeyDown={onKeyDown}>
            {full ? (
                <SourceAddButton ref={triggerRef} label={addLabel} open={isOpen} disabled={disabled} aria-controls={panelId} onClick={() => setOpen(!isOpen)} />
            ) : (
                <SourcePickerTrigger
                    ref={triggerRef}
                    label={label}
                    current={currentSourceLabel(options, value)}
                    icon={value ? options[value.tipo]?.icon : undefined}
                    placeholder={placeholder}
                    open={isOpen}
                    panelId={panelId}
                    disabled={disabled}
                    onClick={() => setOpen(!isOpen)}
                />
            )}

            <AnimatePresence initial={false}>
                {isOpen && (
                    <motion.div
                        key="panel"
                        id={panelId}
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: reduced ? 0 : 0.2 }}
                        className="overflow-hidden"
                    >
                        <SourcePanel options={options} value={shown} initialLevel={initialLevel} onPick={pick} />
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
