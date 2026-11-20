"use client"

import { useMemo, useState } from "react"
import { Building2, ChevronDown } from "lucide-react"
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { SearchPicker } from "@/components/crm/search-picker"
import { useCompanyBranches } from "@/features/companies/hooks/useCompanyDirectory"
import type { QuotableOffersDto } from "@/features/offers/types"

type SaleBranch = NonNullable<QuotableOffersDto["filialVenda"]>

interface SaleBranchFieldProps {
    /** Filial da venda atual (resolvida pelo servidor); `null` = sem filial (Todas as UFs). */
    value: SaleBranch | null
    /** A cotação já tem itens: trocar pede confirmação (os preços são recalculados). */
    hasItems: boolean
    onChange: (branch: SaleBranch) => void
    disabled?: boolean
}

const label = (branch: SaleBranch) => `${branch.nome} · ${branch.uf}`

/**
 * Filial da venda da cotação (ADR 0004, D-P6): a UF dela define o preço e as ofertas que valem.
 * Padrão: a filial do cliente; troca só para filiais do escopo de cotações, com confirmação quando
 * já há itens (todos são recalculados).
 */
export function SaleBranchField({ value, hasItems, onChange, disabled }: SaleBranchFieldProps) {
    const branches = useCompanyBranches("quotes")
    const [pending, setPending] = useState<SaleBranch | null>(null)
    const options = useMemo(() => {
        const list: SaleBranch[] = (branches.data ?? []).map((branch) => ({ id: branch.id, nome: branch.nome, uf: branch.uf }))
        // A filial atual pode estar fora do escopo (a do cliente ou escolhida por outra pessoa): continua na lista.
        return value && !list.some((branch) => branch.id === value.id) ? [value, ...list] : list
    }, [branches.data, value])
    if (!value && options.length === 0) return null

    const pick = (branch: SaleBranch) => {
        if (branch.id === value?.id) return
        if (hasItems) setPending(branch)
        else onChange(branch)
    }

    return (
        <div className="space-y-1.5">
            <Label className="text-xs font-medium text-muted-foreground">Filial da venda</Label>
            <SearchPicker<SaleBranch>
                trigger={
                    <Button type="button" variant="outline" aria-label="Filial da venda" disabled={disabled} className="h-10 w-full justify-start gap-2 px-3 font-normal">
                        <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                        <span className="flex-1 truncate text-left">{value ? label(value) : "Sem filial (preço de Todas as UFs)"}</span>
                        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                    </Button>
                }
                items={options}
                getKey={(branch) => branch.id}
                searchKeys={["nome", "uf"]}
                onPick={pick}
                renderItem={(branch) => <span className="truncate">{label(branch)}</span>}
                loading={branches.isLoading}
                matchTriggerWidth
                placeholder="Buscar filial ou UF..."
                searchLabel="Buscar filial"
                listLabel="Filiais"
                emptyText="Nenhuma filial no seu escopo"
                emptySearchText="Nenhuma filial encontrada"
            />
            <p className="text-[11px] text-muted-foreground">Vale o preço da UF da filial que vende. Padrão: a filial do cliente.</p>
            <AlertDialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Vender por {pending ? label(pending) : ""}?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Os preços de todos os itens serão recalculados pela UF {pending?.uf}. Itens de ofertas que não valem para essa filial, ou sem preço nessa UF, saem da cotação.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => {
                                if (pending) onChange(pending)
                                setPending(null)
                            }}
                        >
                            Trocar e recalcular
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    )
}
