import type { HTMLAttributes } from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/zaturno/utils"

/**
 * Selo de situação: um tom por significado (neutro, sucesso, atenção, perigo, informação e a cor da empresa), pelos
 * tokens do DS, legível nos temas claro e escuro. Usado em situações de cotação, entrega, metas e selos das propostas.
 * Diferente do `Lozenge` do DS, aceita ícone dentro e o tom da marca.
 */
const statusBadgeVariants = cva("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-0.5 text-xs font-semibold", {
    variants: {
        tone: {
            neutral: "bg-neutral text-subtle",
            success: "bg-success text-success",
            warning: "bg-warning text-warning",
            danger: "bg-danger text-danger",
            info: "bg-information text-information",
            brand: "bg-brand-subtlest text-brand",
        },
    },
    defaultVariants: { tone: "neutral" },
})

export type StatusTone = NonNullable<VariantProps<typeof statusBadgeVariants>["tone"]>

interface StatusBadgeProps extends HTMLAttributes<HTMLDivElement>, VariantProps<typeof statusBadgeVariants> {}

export function StatusBadge({ tone, className, ...props }: StatusBadgeProps) {
    return <div className={cn(statusBadgeVariants({ tone }), className)} {...props} />
}
