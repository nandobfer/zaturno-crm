"use client"

import * as React from "react"
import { fieldBoxVariants } from "@/components/zaturno/text-field"
import { useFieldControl } from "@/components/crm/field"
import { cn } from "@/lib/zaturno/utils"

export type BoxInputProps = Omit<React.ComponentProps<"input">, "prefix"> & {
    /** Texto fixo antes do valor, dentro da caixa (ex.: "R$"). */
    prefix?: React.ReactNode
    /** Classes do `<input>`; `className` vai para a caixa (largura, altura). */
    inputClassName?: string
}

/**
 * Campo de texto na caixa de campo do DS (`fieldBoxVariants`, como o `TextField`), sem rótulo próprio: base dos campos
 * com máscara do CRM (telefone, dinheiro, número), que ficam dentro de um `Field` e herdam dele `aria-invalid` e
 * `aria-describedby` pelo `id`.
 */
export const BoxInput = React.forwardRef<HTMLInputElement, BoxInputProps>(function BoxInput(inputProps, ref) {
    const { prefix, className, inputClassName, ...props } = useFieldControl(inputProps)
    const invalid = props["aria-invalid"] === true || props["aria-invalid"] === "true"
    return (
        <div className={cn(fieldBoxVariants({ size: "md" }), className)} data-invalid={invalid || undefined}>
            {prefix && <span className="pointer-events-none shrink-0 text-subtlest">{prefix}</span>}
            <input
                ref={ref}
                className={cn("h-full w-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-subtlest disabled:cursor-not-allowed", inputClassName)}
                {...props}
            />
        </div>
    )
})
