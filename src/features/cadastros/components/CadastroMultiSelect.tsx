"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import type { LucideIcon } from "lucide-react"
import { Popover } from "radix-ui"
import { Badge } from "@/components/zaturno/badge"
import { Checkbox } from "@/components/zaturno/checkbox"
import { fieldBoxVariants } from "@/components/zaturno/text-field"
import { Icon as DsIcon } from "@/components/zaturno/icons/icon"
import { Search } from "@/components/zaturno/search"
import { cn } from "@/lib/zaturno/utils"
import { normalizeText } from "@/lib/text/search"

interface Option {
    value: string
    label: string
}

interface CadastroMultiSelectProps {
    options: Option[]
    selected: string[]
    onSelect: (values: string[]) => void
    placeholder?: string
    renderLabel?: (option: Option) => React.ReactNode
    icon?: LucideIcon
    className?: string
    searchable?: boolean
    searchPlaceholder?: string
}

/** Filtro de várias opções das listas (#191): campo do DS que abre uma lista de caixas de seleção, com busca opcional. */
export function CadastroMultiSelect({
    options,
    selected,
    onSelect,
    placeholder = "Selecionar...",
    renderLabel,
    icon: Icon,
    className,
    searchable = false,
    searchPlaceholder = "Buscar...",
}: CadastroMultiSelectProps) {
    const [open, setOpen] = useState(false)
    const [search, setSearch] = useState("")

    const toggle = (value: string) => {
        onSelect(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value])
    }

    const displayValue = () => {
        if (selected.length === 0) return placeholder
        if (selected.length === 1) return options.find((o) => o.value === selected[0])?.label || selected[0]
        return `${selected.length} selecionados`
    }

    // Sem diferenciar acento nem maiúsculas ("sao" encontra "São Paulo").
    const term = normalizeText(search)
    const filteredOptions = options.filter((o) => normalizeText(o.label).includes(term) || normalizeText(o.value).includes(term))

    return (
        <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger asChild>
                <button type="button" className={cn(fieldBoxVariants({ size: "md" }), "cursor-pointer justify-start text-start", className)}>
                    {Icon && <Icon className="size-icon-sm shrink-0 text-icon-subtle" aria-hidden />}
                    <span className={cn("min-w-0 flex-1 truncate", selected.length === 0 && "text-subtlest")}>{displayValue()}</span>
                    {selected.length > 1 && <Badge count={selected.length} appearance="brand" />}
                    <DsIcon name="chevron-down" size="sm" className="text-icon-subtle" />
                </button>
            </Popover.Trigger>
            <AnimatePresence>
                {open && (
                    <Popover.Portal forceMount>
                        <Popover.Content forceMount asChild align="start" sideOffset={4} collisionPadding={8}>
                            <motion.div
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1, transition: { duration: 0.2, ease: [0, 0, 0.2, 1] } }}
                                exit={{ opacity: 0, transition: { duration: 0.1 } }}
                                className="z-popover w-64 rounded-md border border-default bg-surface-overlay p-050 shadow-overlay"
                            >
                                {searchable && (
                                    <div className="mb-050 border-b border-default p-050 pb-100">
                                        <Search label={searchPlaceholder} placeholder={searchPlaceholder} size="sm" value={search} onValueChange={setSearch} />
                                    </div>
                                )}
                                <div className="max-h-[250px] space-y-025 overflow-y-auto">
                                    {filteredOptions.length === 0 ? (
                                        <p className="p-200 text-center text-body-small italic text-subtlest">Nenhum resultado</p>
                                    ) : (
                                        filteredOptions.map((option) => (
                                            <Checkbox
                                                key={option.value}
                                                checked={selected.includes(option.value)}
                                                onCheckedChange={() => toggle(option.value)}
                                                label={renderLabel ? renderLabel(option) : option.label}
                                                className="rounded-100 px-100 py-075 hover:bg-neutral-subtle-hovered [&_label]:min-w-0 [&_label]:truncate"
                                            />
                                        ))
                                    )}
                                </div>
                            </motion.div>
                        </Popover.Content>
                    </Popover.Portal>
                )}
            </AnimatePresence>
        </Popover.Root>
    )
}
