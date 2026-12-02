"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Eye, KeyRound, Phone, Plus, Trash2 } from "lucide-react"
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
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/feedback/EmptyState"
import { Switch } from "@/components/zaturno/switch"
import { cn } from "@/lib/utils"
import { guideTarget } from "@/features/guides/catalog/targets"
import { WHATSAPP_STATUS_LABELS, type WhatsAppNumberDto } from "@/features/whatsapp/numbers/types"
import { useRemoveWhatsAppNumber, useSetWhatsAppNumberActive } from "../../../hooks/useWhatsAppSettings"
import { EmbeddedSignupButton } from "../embedded-signup/EmbeddedSignupButton"
import { NumberDetailsDialog } from "./NumberDetailsDialog"
import { NumberFormDialog } from "./NumberFormDialog"
import { RemoveNumberDialog } from "./RemoveNumberDialog"
import { STATUS_VARIANT } from "./number-format"

interface CompanyNumbersTabProps {
    numbers: WhatsAppNumberDto[]
    /** `settings.whatsapp.edit`: cadastrar, alterar e remover. */
    canEdit: boolean
    /** `settings.whatsapp.select`: interruptor "Ativo". */
    canSelect: boolean
}

/**
 * Aba "Números da empresa" (cópia da origem, ZC-37, sem número padrão): todos os números ativos recebem, e o número de
 * cada envio é escolhido na conversa, na campanha ou na configuração do envio. Cada linha tem o interruptor "Ativo"
 * (resposta otimista; desativar pede confirmação) e, à direita, "Ver detalhes" (informações e templates do número),
 * "Alterar" e "Remover".
 */
export function CompanyNumbersTab({ numbers, canEdit, canSelect }: CompanyNumbersTabProps) {
    const setActive = useSetWhatsAppNumberActive()
    const remove = useRemoveWhatsAppNumber()
    const [viewing, setViewing] = useState<WhatsAppNumberDto | null>(null)
    const [editing, setEditing] = useState<WhatsAppNumberDto | null>(null)
    const [registering, setRegistering] = useState(false)
    const [removing, setRemoving] = useState<WhatsAppNumberDto | null>(null)
    const [deactivating, setDeactivating] = useState<WhatsAppNumberDto | null>(null)

    const toggle = (number: WhatsAppNumberDto, ativo: boolean) => {
        if (ativo) setActive.mutate({ number, ativo })
        else setDeactivating(number)
    }

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 flex-1 text-xs text-muted-foreground">
                    Conecte os números da empresa pela Meta ou cadastre-os manualmente. Todos os números ativos recebem mensagens; o número de cada envio é escolhido na conversa, na campanha ou na
                    configuração do envio.
                </p>
                {canEdit && (
                    <div className="flex flex-wrap items-center justify-end gap-2">
                        <Button size="sm" variant="outline" onClick={() => setRegistering(true)} {...guideTarget("whatsapp.numeros.cadastrar")}>
                            <Plus className="h-3.5 w-3.5" aria-hidden /> Cadastrar manualmente
                        </Button>
                        <EmbeddedSignupButton />
                    </div>
                )}
            </div>

            {numbers.length === 0 ? (
                <EmptyState
                    icon={Phone}
                    title="Nenhum número cadastrado"
                    description={
                        canEdit
                            ? "Conecte os números de WhatsApp da empresa pela Meta para enviar campanhas e atender os clientes."
                            : "A empresa ainda não tem números de WhatsApp. Peça a quem administra o CRM para cadastrá-los."
                    }
                    className="py-8"
                />
            ) : (
                <div className="space-y-2">
                    <AnimatePresence initial={false}>
                        {numbers.map((number) => (
                            <motion.div
                                key={number.id}
                                layout="position"
                                initial={{ opacity: 0, y: 6 }}
                                animate={{ opacity: number.ativo ? 1 : 0.7, y: 0 }}
                                exit={{ opacity: 0, y: -6 }}
                                transition={{ duration: 0.2, ease: "easeOut" }}
                                className={cn("flex flex-wrap items-center gap-2 rounded-md border px-3 py-2.5 transition-colors", number.ativo ? "hover:bg-muted/40" : "bg-muted/30")}
                            >
                                <Phone className={cn("h-4 w-4 shrink-0", number.ativo ? "text-primary" : "text-muted-foreground")} aria-hidden />
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-medium">{number.titulo}</p>
                                    <p className="truncate font-mono text-xs text-muted-foreground">
                                        {number.displayPhoneNumber ?? number.phoneNumberId} · WABA {number.wabaId} · Phone ID {number.phoneNumberId}
                                    </p>
                                    {number.situacaoMotivo && <p className="text-xs text-destructive">{number.situacaoMotivo}</p>}
                                </div>
                                <Badge variant={STATUS_VARIANT[number.situacao]}>{WHATSAPP_STATUS_LABELS[number.situacao]}</Badge>
                                <div {...guideTarget("whatsapp.numeros.ativo")}>
                                    <Switch
                                        label="Ativo"
                                        checked={number.ativo}
                                        onCheckedChange={(checked) => toggle(number, checked)}
                                        disabled={!canSelect || setActive.isPending}
                                    />
                                </div>
                                <div className="flex items-center">
                                    <Button
                                        size="icon"
                                        variant="ghost"
                                        className="h-8 w-8"
                                        aria-label={`Ver detalhes de ${number.titulo}`}
                                        title="Ver informações e templates"
                                        onClick={() => setViewing(number)}
                                        {...guideTarget("whatsapp.numeros.detalhes")}
                                    >
                                        <Eye className="h-4 w-4" aria-hidden />
                                    </Button>
                                    {canEdit && (
                                        <>
                                            <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Alterar ${number.titulo}`} title="Trocar credenciais ou rótulo" onClick={() => setEditing(number)}>
                                                <KeyRound className="h-4 w-4" aria-hidden />
                                            </Button>
                                            <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Remover ${number.titulo}`} title="Remover" onClick={() => setRemoving(number)} disabled={remove.isPending}>
                                                <Trash2 className="h-4 w-4 text-destructive" aria-hidden />
                                            </Button>
                                        </>
                                    )}
                                </div>
                            </motion.div>
                        ))}
                    </AnimatePresence>
                </div>
            )}
            {!canSelect && numbers.length > 0 && <p className="text-xs text-muted-foreground">Você pode ver, mas não ativar ou desativar os números da empresa.</p>}
            {!canEdit && <p className="text-xs text-muted-foreground">Você pode ver, mas não cadastrar nem alterar os números da empresa.</p>}

            <NumberFormDialog open={registering || editing !== null} number={editing} onOpenChange={(open) => !open && (setRegistering(false), setEditing(null))} />
            <NumberDetailsDialog number={viewing ? (numbers.find((item) => item.id === viewing.id) ?? viewing) : null} canEdit={canEdit} onClose={() => setViewing(null)} />
            <RemoveNumberDialog
                number={removing}
                onCancel={() => setRemoving(null)}
                onConfirm={(number) => {
                    setRemoving(null)
                    remove.mutate(number)
                }}
            />
            <AlertDialog open={deactivating !== null} onOpenChange={(open) => !open && setDeactivating(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Desativar o número?</AlertDialogTitle>
                        <AlertDialogDescription>
                            &quot;{deactivating?.titulo ?? ""}&quot; deixa de enviar e receber mensagens. As conversas dele continuam visíveis, mas sem resposta, e os envios
                            pendentes das campanhas dele falham.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => {
                                if (deactivating) setActive.mutate({ number: deactivating, ativo: false })
                                setDeactivating(null)
                            }}
                        >
                            Desativar
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    )
}
