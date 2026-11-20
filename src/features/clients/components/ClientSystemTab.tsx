"use client"

import { Controller, useWatch } from "react-hook-form"
import { AnimatePresence, motion } from "framer-motion"
import { Info } from "lucide-react"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Select } from "@/components/zaturno/select"
import { TextArea } from "@/components/zaturno/textarea"
import { fadeUp } from "@/components/motion/presets"
import { BRANCH_CHANGE_REASON_MAX } from "../schemas"
import type { CompanyBranchOption, CompanyMemberOption } from "@/features/companies/hooks/useCompanyDirectory"
import { branchChanged, type ClientFormApi } from "./client-form-types"

const NO_SELLER = "__sem__"

interface ClientSystemTabProps {
    form: ClientFormApi
    /** A empresa possui filiais: o campo Filial aparece e é obrigatório. Sem filiais, some. */
    possuiFiliais: boolean
    branches: CompanyBranchOption[]
    members: CompanyMemberOption[]
    /** Filial só para leitura (edição sem `clients.branch.edit`). */
    lockBranch?: boolean
    /** Edição por quem pode trocar a filial: escolher outra pede o motivo. */
    filialAtual?: string | null
    /** Vendedor travado (cadastro limitado à própria carteira). */
    lockSeller?: boolean
}

/** Aba "Sistema": filial (quando a empresa possui filiais; trocar na edição pede o motivo) e vendedor da carteira. */
export function ClientSystemTab({ form, possuiFiliais, branches, members, lockBranch = false, filialAtual, lockSeller = false }: ClientSystemTabProps) {
    const { control, formState } = form
    const errors = formState.errors
    const [filialId, motivo] = useWatch({ control, name: ["filialId", "motivoFilial"] })
    const changing = branchChanged({ filialId }, filialAtual)

    return (
        <div className={FORM_GRID}>
            {possuiFiliais && (
                <Controller
                    control={control}
                    name="filialId"
                    render={({ field }) => (
                        <Select
                            id="client-filial"
                            label="Filial"
                            placeholder="Selecione a filial"
                            options={branches.map((branch) => ({ value: branch.id, label: `${branch.codigo} · ${branch.nome} (${branch.uf})` }))}
                            value={field.value || ""}
                            onValueChange={field.onChange}
                            disabled={lockBranch}
                            error={errors.filialId?.message}
                            helperText={lockBranch ? "Só quem pode trocar a filial do cliente altera este campo." : undefined}
                        />
                    )}
                />
            )}
            <Controller
                control={control}
                name="vendedorId"
                render={({ field }) => (
                    <Select
                        id="client-vendedor"
                        label="Vendedor da carteira"
                        options={[{ value: NO_SELLER, label: "Sem vendedor" }, ...members.map((member) => ({ value: member.id, label: member.nome }))]}
                        value={field.value ?? NO_SELLER}
                        onValueChange={(value) => field.onChange(value === NO_SELLER ? null : value)}
                        disabled={lockSeller}
                        error={errors.vendedorId?.message}
                        helperText={lockSeller ? "Você cadastra clientes na sua carteira." : undefined}
                    />
                )}
            />
            <AnimatePresence initial={false}>
                {changing && (
                    <motion.div key="motivo" variants={fadeUp} initial="hidden" animate="visible" exit="exit" className="space-y-2 sm:col-span-2">
                        <div className="space-y-1">
                            <TextArea id="client-motivo-filial" label="Motivo da alteração da filial" error={errors.motivoFilial?.message} rows={2} placeholder="Ex.: cliente passou a ser atendido pela loja de Toledo" {...form.register("motivoFilial")} />
                            <p className="text-right text-xs tabular-nums text-subtlest">
                                {(motivo ?? "").trim().length}/{BRANCH_CHANGE_REASON_MAX}
                            </p>
                        </div>
                        <p className="flex gap-2 rounded-lg border bg-muted/40 p-2.5 text-xs text-muted-foreground">
                            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                            Contatos, leads e conversas do cliente passam para a nova filial, e a troca fica no histórico.
                        </p>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
