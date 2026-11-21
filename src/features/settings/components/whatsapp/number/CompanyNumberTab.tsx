"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Phone, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/feedback/EmptyState"
import { useRemoveWhatsAppNumber } from "../../../hooks/useWhatsAppSettings"
import type { WhatsAppNumberDto } from "@/features/whatsapp/numbers/types"
import { NumberDetailsCard } from "./NumberDetailsCard"
import { NumberFormDialog } from "./NumberFormDialog"
import { ReadReceiptSection } from "./ReadReceiptSection"
import { RemoveNumberDialog } from "./RemoveNumberDialog"

/**
 * Aba "Número da empresa": o único número de WhatsApp da empresa (dados lidos da Meta, troca de
 * credenciais e remoção) e a confirmação de leitura. Sem número: estado vazio com "Cadastrar número".
 */
export function CompanyNumberTab({ number, canEdit }: { number: WhatsAppNumberDto | null; canEdit: boolean }) {
    const remove = useRemoveWhatsAppNumber()
    const [formOpen, setFormOpen] = useState(false)
    const [removing, setRemoving] = useState(false)

    return (
        <div className="space-y-4">
            <AnimatePresence mode="wait" initial={false}>
                <motion.div
                    key={number ? "number" : "empty"}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: "easeOut" }}
                    className="space-y-4"
                >
                    {number ? (
                        <>
                            <NumberDetailsCard number={number} canEdit={canEdit} onEdit={() => setFormOpen(true)} onRemove={() => setRemoving(true)} />
                            <ReadReceiptSection number={number} canEdit={canEdit} />
                        </>
                    ) : (
                        <EmptyState
                            icon={Phone}
                            title="Nenhum número cadastrado"
                            description={
                                canEdit
                                    ? "Cadastre o número de WhatsApp da empresa na Meta para enviar campanhas e atender os clientes."
                                    : "A empresa ainda não tem número de WhatsApp. Peça a quem administra o CRM para cadastrá-lo."
                            }
                            className="py-8"
                        >
                            {canEdit && (
                                <Button size="sm" onClick={() => setFormOpen(true)}>
                                    <Plus className="h-3.5 w-3.5" aria-hidden /> Cadastrar número
                                </Button>
                            )}
                        </EmptyState>
                    )}
                </motion.div>
            </AnimatePresence>
            {!canEdit && number && <p className="text-xs text-muted-foreground">Você pode ver, mas não trocar o número da empresa.</p>}

            <NumberFormDialog open={formOpen} number={number} onOpenChange={setFormOpen} />
            <RemoveNumberDialog
                open={removing}
                onCancel={() => setRemoving(false)}
                onConfirm={() => {
                    setRemoving(false)
                    remove.mutate()
                }}
            />
        </div>
    )
}
