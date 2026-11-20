"use client"

import { useEffect, useState } from "react"
import { motion } from "framer-motion"
import { Loader2, Shuffle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import type { CompanyMemberOption } from "@/features/companies/hooks/useCompanyDirectory"
import { useRoundRobin } from "../hooks/useFunnelMutations"

interface RoundRobinDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    members: CompanyMemberOption[]
}

/**
 * Rodízio manual (FR-025): informa ANTES quantos leads serão atribuídos, preenche só leads sem
 * responsável e nunca troca um responsável existente.
 */
export function RoundRobinDialog({ open, onOpenChange, members }: RoundRobinDialogProps) {
    const { isVisible, panelProps } = useDialogPresence(open)
    const { preview, run } = useRoundRobin()
    const [selected, setSelected] = useState<string[]>([])
    const { mutate: loadPreview } = preview

    useEffect(() => {
        if (open) loadPreview()
    }, [open, loadPreview])

    const close = (next: boolean) => {
        if (!next) setSelected([])
        onOpenChange(next)
    }

    if (!isVisible) return null
    const total = preview.data?.total

    return (
        <Dialog open={isVisible} onOpenChange={close}>
            <DialogContent className="max-w-md rounded-2xl p-0">
                <motion.div {...panelProps} className="space-y-4 p-6">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Shuffle className="h-4 w-4 text-primary" aria-hidden /> Distribuir por rodízio
                        </DialogTitle>
                        <DialogDescription>
                            {preview.isPending ? "Calculando..." : `${total ?? 0} leads sem responsável serão distribuídos entre os vendedores escolhidos. Leads que já têm responsável não mudam.`}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border p-3">
                        {members.map((member) => (
                            <label key={member.id} className="flex cursor-pointer items-center gap-2 text-sm">
                                <Checkbox
                                    checked={selected.includes(member.id)}
                                    onCheckedChange={(checked) => setSelected((current) => (checked ? [...current, member.id] : current.filter((id) => id !== member.id)))}
                                />
                                {member.nome}
                            </label>
                        ))}
                        {members.length === 0 && <p className="text-xs text-muted-foreground">Nenhum usuário com acesso a esta empresa.</p>}
                    </div>
                    <DialogFooter className="gap-2">
                        <Button variant="outline" onClick={() => close(false)}>
                            Cancelar
                        </Button>
                        <Button
                            disabled={!total || selected.length === 0 || run.isPending}
                            onClick={() => run.mutate(selected, { onSuccess: () => close(false) })}
                        >
                            {run.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                            Atribuir {total ?? 0} leads
                        </Button>
                    </DialogFooter>
                </motion.div>
            </DialogContent>
        </Dialog>
    )
}
