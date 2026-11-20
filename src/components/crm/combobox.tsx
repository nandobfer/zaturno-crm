"use client"

import * as React from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Check, ChevronsUpDown } from "lucide-react"
import { Popover } from "radix-ui"
import { Button } from "@/components/zaturno/button"
import { useFieldControl } from "@/components/crm/field"
import { cn } from "@/lib/zaturno/utils"

export interface ComboboxOption {
  value: string
  label: string
  /** Segunda linha, discreta (também entra na busca). */
  description?: string
}

interface ComboboxProps {
  options: ComboboxOption[]
  value?: string
  onValueChange?: (value: string) => void
  placeholder?: string
  emptyText?: string
  searchPlaceholder?: string
  className?: string
  id?: string
  disabled?: boolean
  "aria-invalid"?: boolean
  "aria-describedby"?: string
}

export function Combobox({
  options,
  value,
  onValueChange,
  placeholder = "Selecione uma opção...",
  emptyText = "Nenhum resultado encontrado.",
  searchPlaceholder = "Buscar...",
  className,
  id,
  disabled,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
}: ComboboxProps) {
  const control = useFieldControl({ id, "aria-invalid": ariaInvalid, "aria-describedby": ariaDescribedBy })
  const [open, setOpen] = React.useState(false)
  const [search, setSearch] = React.useState("")

  const filtered = options.filter((option) =>
    `${option.label} ${option.description ?? ""}`.toLowerCase().includes(search.toLowerCase())
  )

  const selectedOption = options.find((option) => option.value === value)

  return (
    // `modal`: dentro de um Dialog, a lista (renderizada fora dele) só rola com a roda do mouse
    // se o Popover tiver a própria trava de rolagem — sem isso o Dialog bloqueia o scroll.
    <Popover.Root open={open} onOpenChange={setOpen} modal>
      <Popover.Trigger asChild>
        <Button
          {...control}
          disabled={disabled}
          role="combobox"
          aria-expanded={open}
          title={selectedOption?.label}
          // O Button do DS embrulha os filhos num span: ele ocupa a largura para o texto truncar e a seta ir à direita.
          className={cn("w-full min-w-0 justify-between font-normal aria-invalid:border-danger [&>span]:min-w-0 [&>span]:flex-1 [&>span]:justify-between", className)}
        >
          <span className="truncate">{selectedOption ? selectedOption.label : placeholder}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </Popover.Trigger>
      <AnimatePresence>
        {open && (
          <Popover.Portal forceMount>
            <Popover.Content forceMount asChild align="center" sideOffset={4} collisionPadding={8}>
              {/* A lista tem a largura do campo: textos longos quebram linha, nunca vazam do modal. */}
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1, transition: { duration: 0.2, ease: [0, 0, 0.2, 1] } }}
                exit={{ opacity: 0, transition: { duration: 0.1 } }}
                className="z-popover w-[var(--radix-popover-trigger-width)] rounded-md border border-default bg-surface-overlay text-default shadow-overlay outline-none"
              >
                <div className="flex items-center border-b border-default px-3">
                  <input
                    className="flex h-10 w-full rounded-md bg-transparent py-3 text-sm outline-none placeholder:text-subtlest disabled:cursor-not-allowed disabled:opacity-50"
                    placeholder={searchPlaceholder}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <div className="max-h-[300px] overflow-y-auto">
                  {filtered.length === 0 && (
                    <div className="py-6 text-center text-sm">{emptyText}</div>
                  )}
                  {filtered.map((option) => (
                    <div
                      key={option.value}
                      className={cn(
                        "relative flex cursor-pointer select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none hover:bg-neutral hover:text-default",
                        value === option.value && "bg-neutral"
                      )}
                      onClick={() => {
                        onValueChange?.(option.value === value ? "" : option.value)
                        setOpen(false)
                      }}
                    >
                      <Check
                        className={cn(
                          "mr-2 h-4 w-4 shrink-0 self-start mt-0.5",
                          value === option.value ? "opacity-100" : "opacity-0"
                        )}
                      />
                      <span className="min-w-0 break-words">
                        {option.label}
                        {option.description && <span className="block text-xs text-subtlest">{option.description}</span>}
                      </span>
                    </div>
                  ))}
                </div>
              </motion.div>
            </Popover.Content>
          </Popover.Portal>
        )}
      </AnimatePresence>
    </Popover.Root>
  )
}
