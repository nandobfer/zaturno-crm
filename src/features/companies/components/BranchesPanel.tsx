"use client"

import { useState, type ReactNode } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { MapPin } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { StatusPill } from "@/features/cadastros/components/StatusPill"
import { TableAction } from "@/features/cadastros/components/TableAction"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listContainer, tableRow } from "@/components/motion/presets"
import { useBranches, useSaveBranch, type CompanyApiTarget } from "../hooks/useCompanies"
import type { BranchDto } from "../types"
import { BranchFormDialog } from "./BranchFormDialog"
import { BranchImportControls } from "./BranchImportControls"

const TH = "text-left p-3 font-medium text-xs uppercase tracking-wider text-muted-foreground"

interface BranchesPanelProps {
    /** Administração (`/companies/{id}`) ou a própria empresa (`/{slug}/company`, ZC-17). */
    target: CompanyApiTarget
    canEdit: boolean
    /** `branches.import` (Administração) ou `company.branches.import` (empresa): importar planilha. */
    canImport: boolean
    /** Acima da tabela (ex.: o indicador de filiais do plano na tela da empresa). */
    header?: ReactNode
}

export function BranchesPanel({ target, canEdit, canImport, header }: BranchesPanelProps) {
    const { data: branches = [], isLoading, isError, refetch } = useBranches(target)
    const save = useSaveBranch(target)
    const [editing, setEditing] = useState<BranchDto | null>(null)
    const [open, setOpen] = useState(false)
    const showActions = canEdit

    const openDialog = (branch: BranchDto | null) => {
        setEditing(branch)
        setOpen(true)
    }

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h2 className="text-sm font-semibold">Filiais</h2>
                    <p className="text-xs text-muted-foreground">Usuários podem ser vinculados às filiais para restringir o que veem.</p>
                </div>
                <div className="flex items-center gap-2">
                    {canImport && <BranchImportControls target={target} />}
                    {canEdit && (
                        <Button appearance="primary" size="sm" iconBefore="plus" onClick={() => openDialog(null)}>
                            Nova filial
                        </Button>
                    )}
                </div>
            </div>

            {header}

            {isLoading ? (
                <CadastroTableSkeleton columns={6} rows={3} />
            ) : isError ? (
                <ErrorState onRetry={() => void refetch()} />
            ) : branches.length === 0 ? (
                <EmptyState icon={MapPin} title="Nenhuma filial cadastrada" description="Cadastre as filiais da empresa." actionLabel={canEdit ? "Nova filial" : undefined} onAction={() => openDialog(null)} />
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full">
                        <thead>
                            <tr className="border-b">
                                <th className={`${TH} w-28`}>Código</th>
                                <th className={TH}>Nome</th>
                                <th className={TH}>Cidade/UF</th>
                                <th className={TH}>Regional</th>
                                <th className={`${TH} w-28`}>Status</th>
                                {showActions && <th className={`${TH} w-24 text-right`}>Ações</th>}
                            </tr>
                        </thead>
                        <motion.tbody variants={listContainer} initial="hidden" animate="visible">
                            <AnimatePresence initial={false}>
                                {branches.map((branch) => (
                                    <motion.tr key={branch.id} variants={tableRow} exit="exit" className="border-b hover:bg-muted/50">
                                        <td className="p-3 font-mono text-xs">{branch.codigo}</td>
                                        <td className="p-3 text-sm">{branch.nome}</td>
                                        <td className="p-3 text-sm text-muted-foreground">
                                            {[branch.cidade, branch.uf].filter(Boolean).join(" / ")}
                                        </td>
                                        <td className="p-3 text-sm text-muted-foreground">{branch.regional ?? "—"}</td>
                                        <td className="p-3">
                                            <StatusPill active={branch.ativa} activeLabel="Ativa" inactiveLabel="Inativa" />
                                        </td>
                                        {showActions && (
                                            <td className="p-3 text-right">
                                                {canEdit && <TableAction type="edit" onClick={() => openDialog(branch)} />}
                                            </td>
                                        )}
                                    </motion.tr>
                                ))}
                            </AnimatePresence>
                        </motion.tbody>
                    </table>
                </div>
            )}

            <BranchFormDialog
                target={target}
                open={open}
                branch={editing}
                saving={save.isPending}
                onOpenChange={setOpen}
                onSubmit={(input) => save.mutateAsync({ id: editing?.id ?? null, input })}
            />
        </div>
    )
}
