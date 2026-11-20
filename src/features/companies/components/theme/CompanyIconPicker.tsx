"use client"

import { useRef, type KeyboardEvent } from "react"
import { cn } from "@/lib/utils"
import { COMPANY_ICON_IDS, COMPANY_ICONS, type CompanyIcon } from "@/lib/companies/identity"

interface CompanyIconPickerProps {
    value: CompanyIcon
    onChange: (value: CompanyIcon) => void
    disabled?: boolean
    "aria-labelledby": string
}

/** Ícone do CRM (#189): escolha única entre os 10 do cadastro, com setas como num grupo de rádios. */
export function CompanyIconPicker({ value, onChange, disabled, "aria-labelledby": labelledBy }: CompanyIconPickerProps) {
    const refs = useRef<Array<HTMLButtonElement | null>>([])
    const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
        if (!step) return
        event.preventDefault()
        const next = (index + step + COMPANY_ICON_IDS.length) % COMPANY_ICON_IDS.length
        onChange(COMPANY_ICON_IDS[next]!)
        refs.current[next]?.focus()
    }

    return (
        <div role="radiogroup" aria-labelledby={labelledBy} className="grid grid-cols-5 gap-2">
            {COMPANY_ICON_IDS.map((id, index) => {
                const { label, icon: Icon } = COMPANY_ICONS[id]
                const checked = id === value
                return (
                    <button
                        key={id}
                        ref={(node) => {
                            refs.current[index] = node
                        }}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        aria-label={label}
                        title={label}
                        tabIndex={checked ? 0 : -1}
                        disabled={disabled}
                        onClick={() => onChange(id)}
                        onKeyDown={(event) => onKeyDown(event, index)}
                        className={cn(
                            "flex h-10 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                            checked ? "border-primary bg-[var(--sp-background-brand-subtlest)] text-[var(--sp-text-brand)]" : "border-input text-muted-foreground hover:bg-muted",
                        )}
                    >
                        <Icon className="h-5 w-5" aria-hidden />
                    </button>
                )
            })}
        </div>
    )
}
