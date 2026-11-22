"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Map as MapIcon } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { StatusPill } from "@/features/cadastros/components/StatusPill"
import { TableAction } from "@/features/cadastros/components/TableAction"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listContainer, tableRow } from "@/components/motion/presets"
import { useRegions, useSaveRegion, type CompanyApiTarget } from "../hooks/useCompanies"
import type { RegionDto } from "../types"
import { RegionFormDialog } from "./RegionFormDialog"

const TH = "text-left p-3 font-medium text-xs uppercase tracking-wider text-muted-foreground"

export function RegionsPanel({ target, canEdit }: { target: CompanyApiTarget; canEdit: boolean }) {
    const { data: regions = [], isLoading, isError, refetch } = useRegions(target)
    const save = useSaveRegion(target)
    const [editing, setEditing] = useState<RegionDto | null>(null)
    const [open, setOpen] = useState(false)

    const openDialog = (region: RegionDto | null) => {
        setEditing(region)
        setOpen(true)
    }

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-sm font-semibold">Regionais</h2>
                    <p className="text-xs text-muted-foreground">Agrupam filiais. Quem é vinculado a uma regional vê todas as filiais dela, inclusive as novas.</p>
                </div>
                {canEdit && (
                    <Button appearance="primary" size="sm" iconBefore="plus" onClick={() => openDialog(null)}>
                        Nova regional
                    </Button>
                )}
            </div>

            {isLoading ? (
                <CadastroTableSkeleton columns={4} rows={2} />
            ) : isError ? (
                <ErrorState onRetry={() => void refetch()} />
            ) : regions.length === 0 ? (
                <EmptyState icon={MapIcon} title="Nenhuma regional cadastrada" description="Cadastre as regionais para agrupar as filiais." actionLabel={canEdit ? "Nova regional" : undefined} onAction={() => openDialog(null)} />
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full">
                        <thead>
                            <tr className="border-b">
                                <th className={`${TH} w-28`}>Código</th>
                                <th className={TH}>Nome</th>
                                <th className={`${TH} w-24 text-right`}>Filiais</th>
                                <th className={`${TH} w-28`}>Status</th>
                                {canEdit && <th className={`${TH} w-20 text-right`}>Ações</th>}
                            </tr>
                        </thead>
                        <motion.tbody variants={listContainer} initial="hidden" animate="visible">
                            <AnimatePresence initial={false}>
                                {regions.map((region) => (
                                    <motion.tr key={region.id} variants={tableRow} exit="exit" className="border-b hover:bg-muted/50">
                                        <td className="p-3 font-mono text-xs">{region.codigo}</td>
                                        <td className="p-3 text-sm">{region.nome}</td>
                                        <td className="p-3 text-right text-sm tabular-nums">{region.filiaisCount}</td>
                                        <td className="p-3">
                                            <StatusPill active={region.ativa} activeLabel="Ativa" inactiveLabel="Inativa" />
                                        </td>
                                        {canEdit && (
                                            <td className="p-3 text-right">
                                                <TableAction type="edit" onClick={() => openDialog(region)} />
                                            </td>
                                        )}
                                    </motion.tr>
                                ))}
                            </AnimatePresence>
                        </motion.tbody>
                    </table>
                </div>
            )}

            <RegionFormDialog
                open={open}
                region={editing}
                saving={save.isPending}
                onOpenChange={setOpen}
                onSubmit={(input) => save.mutateAsync({ id: editing?.id ?? null, input })}
            />
        </div>
    )
}
