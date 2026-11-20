"use client"

import { forwardRef, type ComponentPropsWithoutRef } from "react"
import { motion, useReducedMotion } from "framer-motion"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

interface SourceAddButtonProps extends Omit<ComponentPropsWithoutRef<"button">, "children"> {
    label: string
    open: boolean
}

/**
 * Botão de ícone "+" das variações reduzida e completa, com dica. O "+" gira para "x" quando
 * aberto. Encaminha `ref` e props para servir de gatilho de popover (`asChild`).
 */
export const SourceAddButton = forwardRef<HTMLButtonElement, SourceAddButtonProps>(function SourceAddButton({ label, open, className, ...props }, ref) {
    const reduced = useReducedMotion()
    return (
        <TooltipProvider delayDuration={200}>
            <Tooltip>
                <TooltipTrigger asChild>
                    <Button
                        ref={ref}
                        type="button"
                        size="icon"
                        variant="outline"
                        aria-label={label}
                        aria-expanded={open}
                        className={cn("h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground", open && "border-primary text-primary hover:text-primary", className)}
                        {...props}
                    >
                        <motion.span animate={{ rotate: open ? 45 : 0 }} transition={{ duration: reduced ? 0 : 0.18 }} className="flex" aria-hidden>
                            <Plus className="h-4 w-4" />
                        </motion.span>
                    </Button>
                </TooltipTrigger>
                <TooltipContent className="text-xs">{label}</TooltipContent>
            </Tooltip>
        </TooltipProvider>
    )
})
