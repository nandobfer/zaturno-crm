"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Check, Link2, Loader2, TrendingUp, UserPlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { ClientSearchPicker } from "@/features/clients/components/picker/ClientSearchPicker"
import { QuickClientDialog } from "@/features/clients/components/QuickClientDialog"
import { useLinkContact, type LinkContactResult } from "../hooks/useLinkContact"

interface LinkContactDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    contactId: string
    /** Conversa resultante (pode mudar quando o cliente já tinha conversa com o mesmo número). */
    onLinked: (result: LinkContactResult) => void
}

interface SelectedClient {
    id: string
    razaoSocial: string
}

/**
 * Vincula o contato não identificado a um cliente existente (busca) ou a um cliente novo
 * cadastrado pelo `QuickClientDialog` (FR-044a/FR-017). Escolhido o cliente, o usuário decide:
 * "Vincular" (o lead do contato passa ao cliente na mesma etapa) ou "Vincular e converter em
 * lead" (vai para Lead). Se o cliente já tem lead em andamento, os dois são unidos.
 */
export function LinkContactDialog({ open, onOpenChange, contactId, onLinked }: LinkContactDialogProps) {
    const [creating, setCreating] = useState(false)
    const [selected, setSelected] = useState<SelectedClient | null>(null)
    const link = useLinkContact()
    const close = (value: boolean) => {
        if (!value) setSelected(null)
        onOpenChange(value)
    }

    const linkTo = (clientId: string, converterEmLead: boolean) =>
        link.mutate(
            { contactId, body: { clientId, converterEmLead } },
            {
                onSuccess: (result) => {
                    // `onLinked` antes de fechar: quem abriu o diálogo decide o próximo passo (ex.: cotação).
                    onLinked(result)
                    close(false)
                },
            },
        )

    return (
        <>
            <Dialog open={open && !creating} onOpenChange={close}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Link2 className="h-5 w-5 text-primary" aria-hidden /> Vincular contato a um cliente
                        </DialogTitle>
                        <DialogDescription>
                            A conversa e o histórico são preservados e o contato fica salvo no cadastro do cliente. Se o cliente já estiver no funil, os leads são unidos.
                        </DialogDescription>
                    </DialogHeader>
                    <ClientSearchPicker
                        selectedId={selected?.id ?? null}
                        pending={link.isPending}
                        maxResults={8}
                        onPick={(client) => setSelected({ id: client.id, razaoSocial: client.razaoSocial })}
                        trailing={(_client, isSelected) => (isSelected ? <Check className="h-4 w-4" aria-label="Selecionado" /> : "Selecionar")}
                        emptyText="Nenhum cliente encontrado. Cadastre um cliente novo."
                    />
                    <AnimatePresence initial={false}>
                        {selected && (
                            <motion.p
                                key={selected.id}
                                initial={{ opacity: 0, y: -4 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -4 }}
                                transition={{ duration: 0.18 }}
                                className="text-sm"
                            >
                                Cliente escolhido: <span className="font-semibold">{selected.razaoSocial}</span>
                            </motion.p>
                        )}
                    </AnimatePresence>
                    <DialogFooter className="gap-2 sm:justify-between">
                        <Button type="button" variant="outline" onClick={() => setCreating(true)} disabled={link.isPending}>
                            <UserPlus aria-hidden /> Cadastrar cliente novo
                        </Button>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                            {link.isPending && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Vinculando" />}
                            <Button type="button" variant="outline" disabled={!selected || link.isPending} onClick={() => selected && linkTo(selected.id, false)}>
                                <Link2 aria-hidden /> Vincular
                            </Button>
                            <Button type="button" disabled={!selected || link.isPending} onClick={() => selected && linkTo(selected.id, true)}>
                                <TrendingUp aria-hidden /> Vincular e converter em lead
                            </Button>
                        </div>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            {/* Sem contato principal pré-preenchido: o próprio contato vinculado vira o principal. */}
            <QuickClientDialog
                open={open && creating}
                onOpenChange={(value) => {
                    if (!value) setCreating(false)
                }}
                onCreated={(client) => {
                    // O cliente novo fica escolhido; o usuário decide se só vincula ou converte.
                    setCreating(false)
                    setSelected({ id: client.id, razaoSocial: client.razaoSocial })
                }}
            />
        </>
    )
}
