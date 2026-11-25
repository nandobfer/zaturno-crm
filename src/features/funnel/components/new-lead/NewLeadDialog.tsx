"use client"

import { useEffect, useRef, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Plus } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { dialogPanelMotion } from "@/features/cadastros/motion/dialog-panel-motion"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { QuickClientDialog } from "@/features/clients/components/QuickClientDialog"
import { useCompanyBranches } from "@/features/companies/hooks/useCompanyDirectory"
import { labelOf } from "../../board"
import { useFunnelBoard } from "../../hooks/useFunnelBoard"
import { useCreateLead } from "../../hooks/useFunnelMutations"
import type { CreateLeadBody } from "../../schemas"
import type { LeadCardDto } from "../../types"
import { NewLeadClientPicker } from "./NewLeadClientPicker"
import { NewLeadTemporaryForm } from "./NewLeadTemporaryForm"

interface NewLeadDialogProps {
    /** Coluna do "+"; `null` = fechado. */
    etapa: string | null
    onClose: () => void
    inFunnel: ReadonlySet<string>
    me: { id: string | null; nome: string | null }
    canCreateClient: boolean
}

type Tab = "cliente" | "temporario"
const CLOSE_ANIMATION_MS = 250

function previewCard(body: CreateLeadBody, display: { nome: string; celular: string | null; clientId: string | null; filialId: string | null }, me: NewLeadDialogProps["me"]): LeadCardDto {
    return {
        id: `novo-${Date.now()}`,
        clientId: display.clientId,
        contactId: null,
        razaoSocial: display.nome,
        // Prévia otimista: as tags chegam com o card do servidor.
        tags: [],
        celular: display.celular,
        semCliente: !display.clientId,
        etapa: body.etapa,
        ordem: 0,
        interesse: 0,
        valorCotacao: null,
        temCotacaoAberta: false,
        respondeu: false,
        responsavelId: me.id,
        responsavelNome: me.nome,
        conversationId: null,
        filialId: display.filialId,
        campanhaOrigemId: null,
        campanhaEncerrada: false,
        motivoPerda: null,
        ultimaMovimentacaoEm: new Date().toISOString(),
        // Dados do cliente e campos do card chegam com o card do servidor.
        documento: null,
        cidade: null,
        uf: null,
        telefone: null,
        campanhaNome: null,
        ultimaMensagemEm: null,
        janelaExpiraEm: null,
        camposFunil: {},
    }
}

/**
 * Criação manual de lead pelo "+" da coluna: cliente da base (busca) ou temporário (nome +
 * WhatsApp). Abas animadas (`tabMotionProps`) e painel com `dialogPanelMotion` montado por 250 ms
 * ao fechar. O card aparece na hora (resposta otimista) e some com animação se falhar.
 */
export function NewLeadDialog({ etapa, onClose, inFunnel, me, canCreateClient }: NewLeadDialogProps) {
    const open = etapa !== null
    const [tab, setTab] = useState<Tab>("cliente")
    const [creatingClient, setCreatingClient] = useState(false)
    const [visibleStage, setVisibleStage] = useState<string | null>(etapa)
    const { board } = useFunnelBoard()
    const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
    const branches = useCompanyBranches("funnel")
    const create = useCreateLead()

    useEffect(() => {
        if (closeTimer.current) clearTimeout(closeTimer.current)
        if (etapa) {
            const timer = setTimeout(() => {
                setVisibleStage(etapa)
                setTab("cliente")
            }, 0)
            return () => clearTimeout(timer)
        }
        closeTimer.current = setTimeout(() => setVisibleStage(null), CLOSE_ANIMATION_MS)
        return () => {
            if (closeTimer.current) clearTimeout(closeTimer.current)
        }
    }, [etapa])

    const stage = etapa ?? visibleStage
    if (!stage) return null

    const submit = (body: CreateLeadBody, display: Parameters<typeof previewCard>[1]) => {
        create.mutate({ body, preview: previewCard(body, display, me) })
        onClose()
    }

    return (
        <>
            <Dialog open={open && !creatingClient} onOpenChange={(value) => !value && onClose()}>
                <DialogContent className="max-w-lg overflow-hidden p-0">
                    <motion.div initial={dialogPanelMotion.initial} animate={open ? dialogPanelMotion.animate : dialogPanelMotion.exit} transition={dialogPanelMotion.transition} className="space-y-4 p-6">
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2">
                                <Plus className="h-5 w-5 text-primary" aria-hidden /> Novo lead em {labelOf(board, stage)}
                            </DialogTitle>
                            <DialogDescription>Escolha um cliente da base ou crie um lead temporário, sem cliente vinculado.</DialogDescription>
                        </DialogHeader>
                        <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)}>
                            <TabsList className="grid w-full grid-cols-2 rounded-xl bg-muted p-1 text-muted-foreground">
                                <TabsTrigger value="cliente">Cliente da base</TabsTrigger>
                                <TabsTrigger value="temporario">Temporário</TabsTrigger>
                            </TabsList>
                            <div className="pt-4">
                                <AnimatePresence mode="wait">
                                    <TabsContent value="cliente" key="cliente">
                                        <motion.div {...tabMotionProps}>
                                            <NewLeadClientPicker
                                                inFunnel={inFunnel}
                                                pending={create.isPending}
                                                canCreateClient={canCreateClient}
                                                onCreateClient={() => setCreatingClient(true)}
                                                onPick={(client) =>
                                                    submit({ tipo: "cliente", etapa: stage, clientId: client.id }, { nome: client.razaoSocial, celular: null, clientId: client.id, filialId: client.filialId })
                                                }
                                            />
                                        </motion.div>
                                    </TabsContent>
                                    <TabsContent value="temporario" key="temporario">
                                        <motion.div {...tabMotionProps}>
                                            <NewLeadTemporaryForm
                                                etapa={stage}
                                                branches={branches.data ?? []}
                                                pending={create.isPending}
                                                onSubmit={(data) =>
                                                    submit({ tipo: "temporario", etapa: stage, ...data }, { nome: data.nome, celular: data.celular, clientId: null, filialId: data.filialId })
                                                }
                                            />
                                        </motion.div>
                                    </TabsContent>
                                </AnimatePresence>
                            </div>
                        </Tabs>
                    </motion.div>
                </DialogContent>
            </Dialog>
            <QuickClientDialog
                open={open && creatingClient}
                onOpenChange={(value) => {
                    if (!value) setCreatingClient(false)
                }}
                onCreated={(client) => {
                    setCreatingClient(false)
                    submit({ tipo: "cliente", etapa: stage, clientId: client.id }, { nome: client.razaoSocial, celular: null, clientId: client.id, filialId: client.filialId })
                }}
            />
        </>
    )
}
