"use client"

import type { ReactNode } from "react"
import { Button, type ButtonProps } from "@/components/zaturno/button"
import { Tooltip } from "@/components/zaturno/tooltip"
import { cn } from "@/lib/zaturno/utils"

interface IconActionProps extends Omit<ButtonProps, "children" | "size" | "iconBefore" | "iconAfter" | "asChild"> {
    /** Texto do tooltip e do `aria-label`. */
    label: string
    icon: ReactNode
    /** Dica diferente do nome acessível (ex.: "Testando conexão..." durante o teste). */
    tooltip?: string
}

/** Botão somente-ícone com tooltip e rótulo acessível (aceita ícone animado, por isso não é o `IconButton`). */
export function IconAction({ label, icon, tooltip, className, appearance = "subtle", ...props }: IconActionProps) {
    return (
        <Tooltip content={tooltip ?? label}>
            <Button type="button" appearance={appearance} size="sm" className={cn("w-8 px-0", className)} aria-label={label} {...props}>
                {icon}
            </Button>
        </Tooltip>
    )
}
