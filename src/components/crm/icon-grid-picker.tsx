"use client"

import { Icon } from "@/components/zaturno/icons/icon"
import type { IconName } from "@/components/zaturno/icons/registry"
import { FieldError, Label } from "@/components/zaturno/field"
import { cn } from "@/lib/utils"

interface IconGridPickerProps {
    label: string
    options: ReadonlyArray<{ name: IconName; label: string }>
    value: string
    onChange: (name: IconName) => void
    error?: string
    disabled?: boolean
    isRequired?: boolean
}

/**
 * Grade de ícones (escolha única). Cada ícone tem o nome em português: lido pelo leitor de tela e mostrado
 * ao passar o mouse. Teclado: Tab chega ao grupo, setas movem a escolha.
 */
export function IconGridPicker({ label, options, value, onChange, error, disabled, isRequired }: IconGridPickerProps) {
    const labelId = `icon-grid-${label.replace(/\s+/g, "-").toLowerCase()}`
    const errorId = `${labelId}-error`
    return (
        <div className="space-y-2" data-invalid={error ? "true" : undefined}>
            <Label id={labelId} isRequired={isRequired}>
                {label}
            </Label>
            <div role="radiogroup" aria-labelledby={labelId} aria-describedby={error ? errorId : undefined} className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-2">
                {options.map((option, index) => {
                    const selected = option.name === value
                    return (
                        <button
                            key={option.name}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            aria-label={option.label}
                            title={option.label}
                            disabled={disabled}
                            tabIndex={selected || (!value && index === 0) ? 0 : -1}
                            onClick={() => onChange(option.name)}
                            onKeyDown={(event) => {
                                const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0
                                if (!step) return
                                event.preventDefault()
                                const next = options[(index + step + options.length) % options.length]!
                                onChange(next.name)
                                ;(event.currentTarget.parentElement?.children[(index + step + options.length) % options.length] as HTMLElement | undefined)?.focus()
                            }}
                            className={cn(
                                "flex aspect-square items-center justify-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50",
                                selected ? "border-brand bg-brand-subtler text-brand" : "border-default bg-surface text-subtle hover:bg-neutral-subtle",
                            )}
                        >
                            <Icon name={option.name} size="lg" />
                        </button>
                    )
                })}
            </div>
            <FieldError id={errorId} error={error} />
        </div>
    )
}
