"use client"

import { AlertTriangle, Warehouse, Contact, Package, ShoppingCart, Tag } from "lucide-react"
import type { ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { cn } from "@/lib/utils"
import type { DataEntity } from "@/features/data-sources/constants"
import type { EntitySourceDto } from "@/features/data-sources/types"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"

const formatDateTime = (iso: string) => format(new Date(iso), "dd/MM 'às' HH:mm", { locale: ptBR })

const ICONS: Record<DataEntity, typeof Contact> = { clientes: Contact, produtos: Package, ofertas: Tag, estoque: Warehouse, historicoCompras: ShoppingCart }

/** Sem fonte: estoque e histórico de compras = a empresa não usa; demais = cadastro e planilha. */
const noSourceLabel = (entidade: DataEntity) => (entidade === "estoque" ? "Não usar estoque" : entidade === "historicoCompras" ? "Não usar histórico de compras" : "Cadastro e planilha")

/** Unidade da contagem da linha ("no CRM" de registros; o histórico conta totais mensais). */
const countLabel = (entidade: DataEntity) => (entidade === "historicoCompras" ? "totais mensais no CRM" : "no CRM")

function lastReceived(row: EntitySourceDto): { feito: string; nada: string } {
    if (row.fonte?.conector === "api") return { feito: "Último envio em", nada: "Nada recebido ainda" }
    if (row.fonte?.conector === "planilha") return { feito: "Última importação em", nada: "Nada importado ainda" }
    return { feito: "Sincronizado em", nada: "Ainda não sincronizado" }
}

interface EntitySourceRowProps {
    row: EntitySourceDto
    canManage: boolean
    onChange: () => void
    /** Ações próprias da entidade (ex.: importar a planilha do histórico de compras). */
    extra?: ReactNode
}

/** Uma entidade: de onde vem, quantos registros, última sincronização e as ações. */
export function EntitySourceRow({ row, canManage, onChange, extra }: EntitySourceRowProps) {
    const Icon = ICONS[row.entidade]
    const failed = row.falha && (!row.sincronizadoEm || row.falha.em > row.sincronizadoEm)
    return (
        <div className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-start gap-3">
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-medium">{row.rotulo}</p>
                    <p className="text-xs text-muted-foreground">
                        <AnimatedNumber value={row.total} /> {countLabel(row.entidade)}
                        {row.fonte && row.daFonte > 0 && (
                            <>
                                {" · "}
                                <AnimatedNumber value={row.daFonte} /> do {row.fonte.nome}
                            </>
                        )}
                    </p>
                    {row.fonte && (
                        <p className={cn("flex items-center gap-1 text-xs", failed ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>
                            {failed && <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden />}
                            {failed
                                ? `A sincronização de ${formatDateTime(row.falha!.em)} falhou: ${row.falha!.erro}`
                                : row.sincronizadoEm
                                  ? `${lastReceived(row).feito} ${formatDateTime(row.sincronizadoEm)}`
                                  : lastReceived(row).nada}
                        </p>
                    )}
                </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", row.fonte ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}>
                    {row.fonte?.nome ?? noSourceLabel(row.entidade)}
                </span>
                {extra}
                {canManage && (
                    <Button type="button" size="sm" variant="ghost" onClick={onChange}>
                        Alterar
                    </Button>
                )}
            </div>
        </div>
    )
}
