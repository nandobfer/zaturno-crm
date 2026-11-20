"use client"

import { useState } from "react"
import { motion } from "framer-motion"
import { ArrowRightLeft, Loader2, UserCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { dialogPanelMotion } from "@/features/cadastros/motion/dialog-panel-motion"
import type { AssignableSellerDto, ConversationDetailDto } from "../types"
import { AssignableSellerPicker } from "./AssignableSellerPicker"

interface AssignConversationDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    conversation: Pick<ConversationDetailDto, "id" | "nome" | "responsavelId" | "responsavelNome" | "bolsao">
    pending: boolean
    onConfirm: (seller: AssignableSellerDto) => void
}

/**
 * Atribuir (sem responsável, inclusive do Bolsão) ou transferir (com responsável) a conversa
 * (GO-DEV-710): lista dos vendedores elegíveis para a filial da conversa, com busca.
 */
export function AssignConversationDialog({ open, onOpenChange, conversation, pending, onConfirm }: AssignConversationDialogProps) {
    const transfer = Boolean(conversation.responsavelId)
    const [seller, setSeller] = useState<AssignableSellerDto | null>(null)
    const change = (next: boolean) => {
        if (!next) setSeller(null)
        onOpenChange(next)
    }
    const Icon = transfer ? ArrowRightLeft : UserCheck
    return (
        <Dialog open={open} onOpenChange={change}>
            <DialogContent className="max-w-md overflow-hidden rounded-2xl border border-border bg-background p-0 shadow-2xl">
                <motion.div {...dialogPanelMotion}>
                    <DialogHeader className="border-b border-border px-6 py-4">
                        <DialogTitle className="flex items-center gap-2 text-lg font-semibold">
                            <Icon className="h-5 w-5 text-primary" aria-hidden /> {transfer ? "Transferir conversa" : "Atribuir conversa"}
                        </DialogTitle>
                        <DialogDescription>
                            {transfer
                                ? `A conversa com ${conversation.nome} hoje é de ${conversation.responsavelNome ?? "outro vendedor"}. O vendedor da carteira não muda.`
                                : conversation.bolsao
                                  ? `A conversa com ${conversation.nome} está no Bolsão. Quem você escolher também passa a ser o vendedor da carteira do cliente.`
                                  : `Escolha quem vai atender a conversa com ${conversation.nome}.`}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-2 px-6 py-4">
                        <span className="text-sm font-medium">Vendedor</span>
                        <AssignableSellerPicker conversationIds={[conversation.id]} value={seller} onChange={setSeller} disabled={pending} />
                        <p className="text-xs text-muted-foreground">Só aparecem os vendedores que podem atender a filial desta conversa. Os leads em andamento e as mensagens não lidas passam para ele.</p>
                    </div>
                    <DialogFooter className="border-t border-border px-6 py-4">
                        <Button variant="outline" onClick={() => change(false)} disabled={pending}>
                            Cancelar
                        </Button>
                        <Button onClick={() => seller && onConfirm(seller)} disabled={!seller || pending}>
                            {pending && <Loader2 className="animate-spin" aria-hidden />} {transfer ? "Transferir" : "Atribuir"}
                        </Button>
                    </DialogFooter>
                </motion.div>
            </DialogContent>
        </Dialog>
    )
}
