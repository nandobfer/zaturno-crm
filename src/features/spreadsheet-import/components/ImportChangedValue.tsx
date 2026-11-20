import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

const text = (value: unknown): ReactNode => (value === null || value === undefined || value === "" ? null : String(value))

interface ImportChangedValueProps<T> {
    /** Linha da prévia; `antes` traz o valor gravado só dos campos que a linha muda. */
    item: T & { antes?: Partial<T> }
    field: keyof T
    format?: (value: T[keyof T] | null | undefined) => ReactNode
    mono?: boolean
}

/** Célula da prévia: o valor da planilha e, embaixo e riscado, o do cadastro quando a linha muda o campo. */
export function ImportChangedValue<T>({ item, field, format = text, mono = false }: ImportChangedValueProps<T>) {
    const changed = item.antes !== undefined && field in item.antes
    return (
        <>
            <span className={cn("block truncate", mono && "font-mono text-[11px]")}>{format(item[field]) ?? "—"}</span>
            {changed && (
                <span className={cn("block truncate text-[10px] text-muted-foreground line-through", mono && "font-mono")} title="Valor atual">
                    <span className="sr-only">Valor atual: </span>
                    {format(item.antes?.[field]) ?? "vazio"}
                </span>
            )}
        </>
    )
}
