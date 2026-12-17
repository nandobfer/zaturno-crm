"use client"

import { Controller, useFormContext } from "react-hook-form"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { AlertTriangle, UsersRound } from "lucide-react"
import { MultiAutocomplete, type AutocompleteOption } from "@/components/crm/multi-autocomplete"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Skeleton } from "@/components/zaturno/skeleton"
import { useCompanyBranches, useCompanyMembers, type CompanyBranchOption, type CompanyMemberOption } from "@/features/companies/hooks/useCompanyDirectory"
import { isReservationHours, type CampaignData, type CampaignInput } from "../../schemas"
import { ALLOCATION_MODE_HELP, RESERVATION_HOURS_DEFAULT, type AllocationMode } from "../../constants"
import { useAllocationOptions } from "../../hooks/useAllocationOptions"
import { allocationModeOptions } from "../../utils/allocation-modes"
import { FieldMessage } from "@/components/crm/field"


/** Opções da busca de vendedores: nome, com as filiais como descrição (distingue homônimos). */
export function sellerOptions(members: readonly CompanyMemberOption[], branches: readonly CompanyBranchOption[] = []): AutocompleteOption[] {
    const branchName = new Map(branches.map((branch) => [branch.id, branch.nome]))
    return [...members]
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
        .map((member) => {
            const names = member.filiais.map((id) => branchName.get(id)).filter((name): name is string => Boolean(name))
            return { value: member.id, label: member.nome, description: names.length > 0 ? names.join(" · ") : undefined }
        })
}

/**
 * Responsáveis pelas respostas: "por filial" (vendedor do cliente, padrão), rateio manual entre
 * vendedores ou "Agente Atendente" (ZC-90, só com o agente ligado e a IA disponível). Mesmo padrão da escolha de filiais da etapa 1 (`OptionTabs` md + texto de apoio);
 * no manual, busca (`MultiAutocomplete`) e os escolhidos viram chips abaixo do campo.
 */
export function AllocationField({ readOnly }: { readOnly: boolean }) {
    const { control, formState } = useFormContext<CampaignInput, unknown, CampaignData>()
    const members = useCompanyMembers()
    const branches = useCompanyBranches("campaigns")
    const options = sellerOptions(members.data ?? [], branches.data ?? [])
    const reduceMotion = useReducedMotion()
    const allocation = useAllocationOptions()
    const agente = allocation.data?.agente
    const error = (formState.errors.alocacao as { vendedores?: { message?: string } } | undefined)?.vendedores?.message
    return (
        <Controller
            control={control}
            name="alocacao"
            render={({ field }) => {
                const chosen = field.value.vendedores ?? []
                const modo = field.value.modo
                const agenteBloqueado = modo === "agente" && Boolean(agente) && !agente?.disponivel
                const change = (next: AllocationMode) => {
                    if (next === "manual") return field.onChange({ ...field.value, modo: "manual" })
                    // Agente Atendente: sem reserva (campo oculto); um tempo inválido volta ao padrão para não travar o formulário.
                    const reservaHoras = next === "agente" && !isReservationHours(field.value.reservaHoras) ? RESERVATION_HOURS_DEFAULT : field.value.reservaHoras
                    field.onChange({ ...field.value, modo: next, vendedores: [], reservaHoras })
                }
                return (
                    <div className="space-y-3">
                        <div className="space-y-1.5">
                            {allocation.isLoading ? (
                                <Skeleton shape="rect" className="h-11" />
                            ) : (
                                <OptionTabs
                                    aria-label="Responsáveis pelas respostas"
                                    options={allocationModeOptions(Boolean(agente?.disponivel), modo)}
                                    value={modo}
                                    size="md"
                                    disabled={readOnly}
                                    onChange={change}
                                />
                            )}
                            {agenteBloqueado ? (
                                <p role="alert" className="flex items-start gap-2 rounded-md border border-[color-mix(in_oklab,var(--sp-text-warning)_35%,transparent)] bg-warning p-2.5 text-xs text-warning">
                                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {agente?.motivo ?? "O Agente Atendente está indisponível."} Ligue o agente ou escolha outra forma de alocação.
                                </p>
                            ) : (
                                <p className="text-xs text-muted-foreground">{ALLOCATION_MODE_HELP[modo]}</p>
                            )}
                        </div>
                        <AnimatePresence initial={false}>
                            {field.value.modo === "manual" && (
                                <motion.div
                                    key="manual"
                                    initial={reduceMotion ? false : { opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: "auto" }}
                                    exit={reduceMotion ? undefined : { opacity: 0, height: 0 }}
                                    transition={{ duration: 0.2 }}
                                >
                                    {members.isLoading ? (
                                        <Skeleton shape="rect" className="h-9" />
                                    ) : options.length === 0 ? (
                                        <div className="flex flex-col items-center gap-1.5 rounded-md border border-dashed px-4 py-6 text-center">
                                            <UsersRound className="h-6 w-6 text-muted-foreground/60" aria-hidden />
                                            <p className="text-sm text-muted-foreground">Nenhum vendedor disponível nesta empresa.</p>
                                        </div>
                                    ) : (
                                        <div className="space-y-1.5">
                                            <MultiAutocomplete
                                                id="alocacao-vendedores"
                                                aria-label="Vendedores responsáveis"
                                                options={options}
                                                hideSelected
                                                value={chosen}
                                                onChange={(vendedores) => field.onChange({ ...field.value, vendedores })}
                                                placeholder="Buscar vendedor…"
                                                emptyText="Nenhum vendedor encontrado"
                                                disabled={readOnly}
                                            />
                                            <p className="text-xs text-muted-foreground">
                                                {chosen.length === 0 ? "Nenhum vendedor escolhido." : `${chosen.length} ${chosen.length === 1 ? "vendedor escolhido" : "vendedores escolhidos"}.`}
                                            </p>
                                        </div>
                                    )}
                                </motion.div>
                            )}
                        </AnimatePresence>
                        <FieldMessage message={error} />
                    </div>
                )
            }}
        />
    )
}
