"use client"

import { Controller, useFormContext } from "react-hook-form"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { UsersRound } from "lucide-react"
import { MultiAutocomplete, type AutocompleteOption } from "@/components/crm/multi-autocomplete"
import { OptionTabs, type OptionTabsOption } from "@/components/crm/option-tabs"
import { Skeleton } from "@/components/zaturno/skeleton"
import { useCompanyBranches, useCompanyMembers, type CompanyBranchOption, type CompanyMemberOption } from "@/features/companies/hooks/useCompanyDirectory"
import type { CampaignData, CampaignInput } from "../../schemas"
import { FieldMessage } from "@/components/crm/field"

const MODE_OPTIONS: readonly OptionTabsOption<"filial" | "manual">[] = [
    { value: "filial", label: "Por filial (vendedor do cliente)" },
    { value: "manual", label: "Manual" },
]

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
 * Responsáveis pelas respostas: "por filial" (vendedor do cliente, padrão) ou rateio manual entre
 * vendedores. Mesmo padrão da escolha de filiais da etapa 1 (`OptionTabs` md + texto de apoio);
 * no manual, busca (`MultiAutocomplete`) e os escolhidos viram chips abaixo do campo.
 */
export function AllocationField({ readOnly }: { readOnly: boolean }) {
    const { control, formState } = useFormContext<CampaignInput, unknown, CampaignData>()
    const members = useCompanyMembers()
    const branches = useCompanyBranches("campaigns")
    const options = sellerOptions(members.data ?? [], branches.data ?? [])
    const reduceMotion = useReducedMotion()
    const error = (formState.errors.alocacao as { vendedores?: { message?: string } } | undefined)?.vendedores?.message
    return (
        <Controller
            control={control}
            name="alocacao"
            render={({ field }) => {
                const chosen = field.value.vendedores ?? []
                return (
                    <div className="space-y-3">
                        <div className="space-y-1.5">
                            <OptionTabs
                                aria-label="Responsáveis pelas respostas"
                                options={MODE_OPTIONS}
                                value={field.value.modo}
                                size="md"
                                disabled={readOnly}
                                onChange={(modo) => field.onChange(modo === "filial" ? { ...field.value, modo: "filial", vendedores: [] } : { ...field.value, modo: "manual" })}
                            />
                            <p className="text-xs text-muted-foreground">
                                {field.value.modo === "manual" ? "Os contatos são distribuídos em rodízio entre os vendedores escolhidos." : "Cada resposta vai para o vendedor responsável pelo cliente."}
                            </p>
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
