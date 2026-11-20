"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { BarChart3, Pencil, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"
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
import { listItem } from "@/components/motion/presets"
import { normalizeSearch } from "@/features/clients/utils/search"
import { MAX_VOLUME_INDICATORS, type VolumeIndicatorInput } from "@/features/dashboard-settings/schemas"
import type { DashboardSettingsDto, VolumeIndicatorDto } from "@/features/dashboard-settings/types"
import { settingsInput, toIndicatorInput } from "@/features/dashboard-settings/utils"
import { cn } from "@/lib/utils"
import { useSaveDashboardSettings } from "../../hooks/useDashboardSettings"
import { VolumeIndicatorDialog } from "./VolumeIndicatorDialog"


/** Indicadores de volume da empresa: cada um vira card no relatório, coluna na tela de clientes e ordenação no ranking. */
export function VolumeIndicatorsCard({ settings, canEdit }: { settings: DashboardSettingsDto; canEdit: boolean }) {
    const save = useSaveDashboardSettings()
    const [editing, setEditing] = useState<VolumeIndicatorDto | "novo" | null>(null)
    const [removing, setRemoving] = useState<VolumeIndicatorDto | null>(null)
    const items = settings.indicadoresVolume
    const full = items.length >= MAX_VOLUME_INDICATORS

    const submit = async (input: VolumeIndicatorInput): Promise<boolean> => {
        const others = items.filter((item) => item.id !== input.id)
        if (others.some((item) => normalizeSearch(item.nome) === normalizeSearch(input.nome))) {
            toast.error("Já existe um indicador com este nome.")
            return false
        }
        const next = input.id ? items.map((item) => (item.id === input.id ? input : toIndicatorInput(item))) : [...items.map(toIndicatorInput), input]
        const result = await save.mutateAsync({ input: settingsInput(settings, { indicadoresVolume: next }), successMessage: input.id ? "Indicador atualizado." : "Indicador incluído." }).catch(() => null)
        return Boolean(result)
    }

    const remove = (target: VolumeIndicatorDto) =>
        save.mutate({ input: settingsInput(settings, { indicadoresVolume: items.filter((item) => item.id !== target.id).map(toIndicatorInput) }), successMessage: "Indicador excluído." })

    return (
        <section className="rounded-md border bg-card p-4" aria-labelledby="indicadores-volume-title">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <h2 id="indicadores-volume-title" className="text-sm font-semibold">
                        Indicadores de volume
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                        Quantidades vendidas por grupo de categorias de produto, contadas nas cotações aceitas. Aparecem no relatório “Por campanha”, na tela de clientes da campanha e no ranking.
                    </p>
                </div>
                {canEdit && (
                    <Button type="button" size="sm" onClick={() => setEditing("novo")} disabled={full} title={full ? `No máximo ${MAX_VOLUME_INDICATORS} indicadores` : undefined}>
                        <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Novo indicador
                    </Button>
                )}
            </div>
            <AnimatePresence mode="wait" initial={false}>
                {items.length === 0 ? (
                    <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-3 flex flex-col items-center gap-2 rounded-md border border-dashed p-6 text-center">
                        <BarChart3 className="h-6 w-6 text-muted-foreground" aria-hidden />
                        <p className="text-sm font-medium">Nenhum indicador de volume</p>
                        <p className="max-w-md text-xs text-muted-foreground">Sem indicador, o relatório mostra só a quantidade de vendas e o valor convertido.</p>
                        {canEdit && (
                            <Button type="button" size="sm" variant="outline" onClick={() => setEditing("novo")}>
                                <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Criar o primeiro
                            </Button>
                        )}
                    </motion.div>
                ) : (
                    <motion.ul key="list" className="mt-3 divide-y">
                        <AnimatePresence initial={false}>
                            {items.map((item) => (
                                <motion.li key={item.id} layout="position" variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex flex-wrap items-center gap-3 py-2.5">
                                    <BarChart3 className={cn("h-4 w-4 shrink-0", item.ativo ? "text-primary" : "text-muted-foreground")} aria-hidden />
                                    <div className="min-w-0 flex-1">
                                        <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                                            {item.nome}
                                            <span className="text-xs font-normal text-muted-foreground">em {item.unidade}</span>
                                            {!item.ativo && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">Inativo</span>}
                                        </p>
                                        <p className="truncate text-xs text-muted-foreground" title={item.categorias.join(", ")}>
                                            {item.categorias.length === 1 ? "Categoria" : "Categorias"}: {item.categorias.join(", ")}
                                        </p>
                                    </div>
                                    {canEdit && (
                                        <div className="flex items-center gap-1">
                                            <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label={`Editar ${item.nome}`} onClick={() => setEditing(item)}>
                                                <Pencil className="h-4 w-4" aria-hidden />
                                            </Button>
                                            <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-destructive" aria-label={`Excluir ${item.nome}`} onClick={() => setRemoving(item)}>
                                                <Trash2 className="h-4 w-4" aria-hidden />
                                            </Button>
                                        </div>
                                    )}
                                </motion.li>
                            ))}
                        </AnimatePresence>
                    </motion.ul>
                )}
            </AnimatePresence>

            <VolumeIndicatorDialog
                open={editing !== null}
                onOpenChange={(open) => !open && setEditing(null)}
                indicator={editing === "novo" ? null : editing}
                categorias={settings.categoriasDisponiveis}
                saving={save.isPending}
                onSubmit={submit}
            />
            <AlertDialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Excluir o indicador “{removing?.nome}”?</AlertDialogTitle>
                        <AlertDialogDescription>Ele some do relatório, da tela de clientes e do ranking. As vendas não mudam: dá para criar o indicador de novo depois.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => {
                                if (removing) remove(removing)
                                setRemoving(null)
                            }}
                        >
                            Excluir
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </section>
    )
}
