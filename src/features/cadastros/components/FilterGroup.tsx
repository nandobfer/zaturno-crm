import { ReactNode } from "react"
import { Label } from "@/components/zaturno/field"
import { cn } from "@/lib/zaturno/utils"

interface FilterGroupProps {
    label: string
    children: ReactNode
    className?: string
}

export function FilterGroup({ label, children, className }: FilterGroupProps) {
    return (
        // No celular (< 768 px), um filtro por linha, na largura da tela (a largura mínima do desktop não vale).
        <div className={cn("flex flex-col gap-100", className, "max-md:min-w-0 max-md:basis-full")}>
            <Label className="eyebrow text-subtlest">{label}</Label>
            {children}
        </div>
    )
}
