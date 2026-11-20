"use client"

import { forwardRef, type ComponentPropsWithoutRef } from "react"
import { ChevronsUpDown, RotateCw, UserRound } from "lucide-react"
import { SearchPicker } from "@/components/crm/search-picker"
import { cn } from "@/lib/utils"
import { useAssignableSellers } from "../hooks/useAssignableSellers"
import type { AssignableSellerDto } from "../types"
import { ContactAvatar } from "./ContactAvatar"

interface AssignableSellerPickerProps {
    conversationIds: readonly string[]
    value: AssignableSellerDto | null
    onChange: (seller: AssignableSellerDto) => void
    disabled?: boolean
    /** `field` = campo de largura total (diálogo); `bar` = gatilho compacto da barra de lote. */
    variant?: "field" | "bar"
}

const SEARCH_KEYS = ["nome"]

const Trigger = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<"button"> & { label: string; empty: boolean; variant: "field" | "bar" }>(function Trigger(
    { label, empty, variant, className, ...props },
    ref,
) {
    return (
        <button
            ref={ref}
            type="button"
            {...props}
            className={cn(
                "flex items-center gap-2 rounded-md border text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                variant === "field" ? "h-10 w-full bg-background px-3 hover:bg-muted/50" : "h-8 w-[220px] bg-background px-2 text-xs text-foreground",
                className,
            )}
        >
            <UserRound className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className={cn("min-w-0 flex-1 truncate", empty && "text-muted-foreground")}>{label}</span>
            <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
        </button>
    )
})

/**
 * Escolha do vendedor que vai atender (GO-DEV-710): só quem é ELEGÍVEL para todas as conversas
 * informadas, com busca tolerante a erro de digitação.
 */
export function AssignableSellerPicker({ conversationIds, value, onChange, disabled, variant = "field" }: AssignableSellerPickerProps) {
    const sellers = useAssignableSellers(conversationIds)
    const items = sellers.data ?? []
    return (
        <SearchPicker<AssignableSellerDto>
            trigger={<Trigger label={value?.nome ?? "Atribuir a…"} empty={!value} variant={variant} aria-label="Atribuir a" disabled={disabled} />}
            items={items}
            getKey={(seller) => seller.id}
            renderItem={(seller) => (
                <>
                    <ContactAvatar name={seller.nome} className="h-7 w-7" />
                    <span className="min-w-0 flex-1 truncate">{seller.nome}</span>
                    {value?.id === seller.id && <span className="text-xs font-medium text-primary">Escolhido</span>}
                </>
            )}
            onPick={onChange}
            searchKeys={SEARCH_KEYS}
            loading={sellers.isLoading}
            fetching={sellers.isFetching && !sellers.isLoading}
            disabled={disabled}
            placeholder="Buscar vendedor"
            searchLabel="Buscar vendedor"
            listLabel="Vendedores elegíveis"
            emptyText={sellers.isError ? "Não foi possível carregar os vendedores." : "Nenhum vendedor pode atender estas conversas. Confira as filiais vinculadas aos vendedores."}
            emptySearchText="Nenhum vendedor encontrado."
            loadingText="Carregando vendedores…"
            matchTriggerWidth={variant === "field"}
            align={variant === "bar" ? "end" : "start"}
            footer={
                sellers.isError ? (
                    <button type="button" onClick={() => void sellers.refetch()} className="flex w-full items-center justify-center gap-1.5 rounded-sm px-2 py-1.5 text-xs font-medium text-primary hover:bg-muted">
                        <RotateCw className="h-3.5 w-3.5" aria-hidden /> Tentar novamente
                    </button>
                ) : undefined
            }
        />
    )
}
