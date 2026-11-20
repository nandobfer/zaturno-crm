"use client"

import { Checkbox } from "@/components/zaturno/checkbox"
import { Skeleton } from "@/components/zaturno/skeleton"
import { useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { ToggleChip, toggleIn } from "../ToggleChip"

type Value = { vendedores: string[]; incluirBolsao: boolean }

interface SellerFilterProps {
    value: Value | null | undefined
    onChange: (value: Value | null) => void
    /** Clientes por vendedor com os demais filtros (`vendedorId: null` = Bolsão); ausente = sem contagem. */
    counts?: ReadonlyArray<{ vendedorId: string | null; clientes: number }>
    disabled?: boolean
}

const count = (value: number) => <span className="font-mono text-xs tabular-nums opacity-80">{value.toLocaleString("pt-BR")}</span>

/**
 * Grupo "Carteira e vendedor" (#197): os vendedores com clientes nas filiais escolhidas, cada um com a
 * quantidade (nenhum marcado = todos), e se os clientes sem vendedor (Bolsão) entram.
 */
export function SellerFilter({ value, onChange, counts, disabled }: SellerFilterProps) {
    const members = useCompanyMembers()
    const current: Value = value ?? { vendedores: [], incluirBolsao: true }
    const byId = new Map((counts ?? []).map((row) => [row.vendedorId, row.clientes]))
    // Com as contagens, só os vendedores com clientes nas filiais escolhidas (e os já marcados).
    const sellers = (members.data ?? []).filter((member) => !counts || byId.has(member.id) || current.vendedores.includes(member.id))
    const set = (patch: Partial<Value>) => {
        const next = { ...current, ...patch }
        onChange(next.vendedores.length || !next.incluirBolsao ? next : null)
    }

    return (
        <div className="space-y-4">
            <div className="space-y-2">
                <span className="text-sm font-medium leading-none" id="segment-sellers">
                    Vendedor responsável
                </span>
                {members.isLoading ? (
                    <Skeleton shape="rect" className="h-9" />
                ) : sellers.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Nenhum vendedor com clientes nas filiais escolhidas.</p>
                ) : (
                    <div className="flex flex-wrap gap-2" role="group" aria-labelledby="segment-sellers">
                        {sellers.map((member) => (
                            <ToggleChip key={member.id} active={current.vendedores.includes(member.id)} disabled={disabled} onToggle={() => set({ vendedores: toggleIn(current.vendedores, member.id) })}>
                                {member.nome}
                                {counts && count(byId.get(member.id) ?? 0)}
                            </ToggleChip>
                        ))}
                    </div>
                )}
                <p className="text-xs text-muted-foreground">Nenhum marcado: clientes de todos os vendedores.</p>
            </div>
            <Checkbox
                label={
                    <>
                        Incluir clientes sem vendedor (bolsão)
                        {counts && count(byId.get(null) ?? 0)}
                    </>
                }
                checked={current.incluirBolsao}
                onCheckedChange={(incluirBolsao) => set({ incluirBolsao: incluirBolsao === true })}
                disabled={disabled}
            />
        </div>
    )
}
