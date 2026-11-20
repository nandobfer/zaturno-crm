import { Lozenge } from "@/components/zaturno/lozenge"

interface StatusPillProps {
    active: boolean
    activeLabel?: string
    inactiveLabel?: string
    className?: string
}

/** Ativo/Inativo das listas, no status do DS (#191): verde para ativo, vermelho para inativo. */
export const StatusPill = ({ active, activeLabel = "Ativo", inactiveLabel = "Inativo", className }: StatusPillProps) => {
    return (
        <Lozenge appearance={active ? "success" : "danger"} className={className}>
            {active ? activeLabel : inactiveLabel}
        </Lozenge>
    )
}
