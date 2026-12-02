"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { FileText, Info } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import type { WhatsAppNumberDto } from "@/features/whatsapp/numbers/types"
import { NUMBER_TAB_CLASS_NAME } from "../number-tabs"
import { TemplatesTab } from "../templates/TemplatesTab"
import { NumberDetailsCard } from "./NumberDetailsCard"
import { ReadReceiptSection } from "./ReadReceiptSection"

type DetailsTab = "informacoes" | "templates"

/**
 * "Ver detalhes" de um número da lista (cópia da origem, ZC-37): abas próprias de Informações (dados da Meta e a
 * confirmação de leitura do número) e Templates daquele número. Os filtros dos templates ficam no estado do modal,
 * sem mexer na URL; o formulário aberto daqui volta para a aba "Números da empresa".
 */
export function NumberDetailsDialog({ number, canEdit, onClose }: { number: WhatsAppNumberDto | null; canEdit: boolean; onClose: () => void }) {
    const [tab, setTab] = useState<DetailsTab>("informacoes")
    const inactive = number ? !number.ativo : false

    return (
        <Dialog
            open={number !== null}
            onOpenChange={(open) => {
                if (open) return
                onClose()
                setTab("informacoes")
            }}
        >
            <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{number?.titulo ?? ""}</DialogTitle>
                    <DialogDescription>{number ? `${number.displayPhoneNumber ?? number.phoneNumberId} · informações e templates do número` : ""}</DialogDescription>
                </DialogHeader>
                {number && (
                    <Tabs value={tab} onValueChange={(value) => setTab(value as DetailsTab)}>
                        <div role="tablist" aria-label="Detalhes do número" className="flex w-full gap-1 rounded-lg bg-muted p-1">
                            <TabsTrigger value="informacoes" className={NUMBER_TAB_CLASS_NAME}>
                                <Info className="h-3.5 w-3.5" aria-hidden /> Informações
                            </TabsTrigger>
                            <TabsTrigger value="templates" className={NUMBER_TAB_CLASS_NAME} disabled={inactive} title={inactive ? "Só números ativos têm templates visíveis" : undefined}>
                                <FileText className="h-3.5 w-3.5" aria-hidden /> Templates
                            </TabsTrigger>
                        </div>
                        {inactive && <p className="mt-2 text-xs text-muted-foreground">Número desativado: os templates só aparecem para números ativos.</p>}
                        <AnimatePresence mode="wait" initial={false}>
                            {tab === "templates" && !inactive ? (
                                <TabsContent value="templates" className="mt-3" key="templates">
                                    <motion.div {...tabMotionProps}>
                                        <TemplatesTab numberId={number.id} localFilters returnTo="numeros" />
                                    </motion.div>
                                </TabsContent>
                            ) : (
                                <TabsContent value="informacoes" className="mt-3" key="informacoes">
                                    <motion.div {...tabMotionProps} className="space-y-4">
                                        <NumberDetailsCard number={number} canEdit={canEdit} />
                                        <ReadReceiptSection number={number} canEdit={canEdit} />
                                    </motion.div>
                                </TabsContent>
                            )}
                        </AnimatePresence>
                    </Tabs>
                )}
            </DialogContent>
        </Dialog>
    )
}
