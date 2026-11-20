import { ReactNode } from "react"
import { Card } from "@/components/zaturno/card"
import { Icon } from "@/components/zaturno/icons/icon"

interface CadastroFilterCardProps {
    total?: number
    children: ReactNode
}

/** Cartão "Filtros" das listas (#191): título com o contador de registros à direita. */
export function CadastroFilterCard({ total, children }: CadastroFilterCardProps) {
    return (
        <Card padding="md" className="gap-150">
            <div className="flex items-center justify-between gap-200">
                <h2 className="flex items-center gap-100 eyebrow text-subtle">
                    <Icon name="funnel" size="sm" className="text-icon-brand" />
                    Filtros
                </h2>
                {total !== undefined && total > 0 && (
                    <span className="rounded-circle bg-selected px-100 py-025 text-heading-xxsmall text-selected tabular-nums">
                        {total.toLocaleString("pt-BR")} {total === 1 ? "REGISTRO" : "REGISTROS"}
                    </span>
                )}
            </div>
            {children}
        </Card>
    )
}
