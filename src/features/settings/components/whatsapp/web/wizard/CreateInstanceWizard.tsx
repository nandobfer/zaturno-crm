"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { CheckCircle2, ListChecks, QrCode, Smartphone, Tag } from "lucide-react"
import { toast } from "sonner"
import { tabSwap } from "@/components/motion/presets"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { WizardStepper, type WizardStep } from "@/components/wizard/WizardStepper"
import { apiErrorCode, apiErrorMessage } from "@/lib/api"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import type { WhatsAppWebInstanceDto } from "@/features/whatsapp/evolution/types"
import { useCreateWhatsAppWebInstance, useWhatsAppWebInstance, useWhatsAppWebInstanceAction } from "../../../../hooks/useWhatsAppWebInstances"
import { ConnectStep } from "./ConnectStep"
import { ConnectedStep } from "./ConnectedStep"
import { LabelStep } from "./LabelStep"
import { ModeStep } from "./ModeStep"
import { WebhookStatusRow } from "./WebhookStatusRow"
import { INSTANCE_WIZARD_DESCRIPTIONS, INSTANCE_WIZARD_LABELS, INSTANCE_WIZARD_STEPS, maxReachableStep, stepForState, type ConnectMode, type InstanceWizardStep } from "./wizard-steps"

const ICONS = { rotulo: Tag, modo: ListChecks, conectar: QrCode, conectada: CheckCircle2 } as const
const STEPS: ReadonlyArray<WizardStep> = INSTANCE_WIZARD_STEPS.map((id) => ({ id, label: INSTANCE_WIZARD_LABELS[id], icon: ICONS[id] }))

interface CreateInstanceWizardProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** Reconectar uma instância existente: começa em "Forma de conexão". */
    instance?: WhatsAppWebInstanceDto | null
}

/**
 * Assistente de criação e conexão de uma instância de WhatsApp Web (ZC-47), em etapas animadas: Rótulo → Forma de
 * conexão → Conectar (QR com contagem e "QR x de y", ou código de pareamento) → Conectada (perfil e "Concluir").
 */
export function CreateInstanceWizard(props: CreateInstanceWizardProps) {
    const { isVisible, panelProps } = useDialogPresence(props.open)
    if (!isVisible) return null
    return <WizardPanel {...props} panelProps={panelProps} />
}

function WizardPanel({ onOpenChange, instance: initial = null, panelProps }: CreateInstanceWizardProps & { panelProps: ReturnType<typeof useDialogPresence>["panelProps"] }) {
    const [chosenStep, setStep] = useState<InstanceWizardStep>(initial ? "modo" : "rotulo")
    const [instanceId, setInstanceId] = useState<string | null>(initial?.id ?? null)
    const [mode, setMode] = useState<ConnectMode>("qr")
    const create = useCreateWhatsAppWebInstance()
    const webhookAction = useWhatsAppWebInstanceAction()
    const live = useWhatsAppWebInstance(instanceId, { poll: chosenStep === "conectar" })
    const instance = live.data ?? initial
    // A conexão pode chegar a qualquer momento (webhook → tempo real ou consulta): a etapa mostrada deriva do estado.
    const step = stepForState(chosenStep, instance?.state)

    const close = () => onOpenChange(false)
    const createInstance = (input: { rotulo: string }) =>
        create.mutate(input, {
            onSuccess: (result) => {
                setInstanceId(result.instance.id)
                setStep("modo")
                toast.success("Instância criada.")
            },
            onError: (error) => {
                // Limite do plano: o aviso global já abre (evento `zaturno:plan-limit`).
                if (apiErrorCode(error) !== "PLAN_LIMIT_REACHED") toast.error(apiErrorMessage(error, "Não foi possível criar a instância."))
            },
        })
    const index = INSTANCE_WIZARD_STEPS.indexOf(step)

    return (
        <Dialog open onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[92vh] max-w-xl flex-col overflow-hidden rounded-2xl p-0">
                <motion.div {...panelProps} className="flex min-h-0 flex-col">
                    <DialogHeader className="shrink-0 space-y-3 border-b px-6 py-4 text-left">
                        <DialogTitle className="flex items-center gap-2 text-lg">
                            <Smartphone className="h-5 w-5 text-primary" aria-hidden /> {initial ? `Conectar ${initial.titulo}` : "Nova instância de WhatsApp Web"}
                        </DialogTitle>
                        <DialogDescription>{INSTANCE_WIZARD_DESCRIPTIONS[step]}</DialogDescription>
                        <WizardStepper
                            steps={STEPS}
                            current={index}
                            maxReachable={maxReachableStep(step, Boolean(instanceId))}
                            disabled={create.isPending}
                            onStepClick={(target) => setStep(INSTANCE_WIZARD_STEPS[target]!)}
                            aria-label="Etapas da nova instância"
                        />
                    </DialogHeader>
                    <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
                        <AnimatePresence mode="wait" initial={false}>
                            <motion.div key={step} variants={tabSwap} initial="hidden" animate="visible" exit="exit" data-step={step}>
                                {step === "rotulo" && <LabelStep pending={create.isPending} onSubmit={createInstance} />}
                                {step === "modo" && (
                                    <div className="space-y-4">
                                        {/* Logo após criar: sucesso do registro do webhook, ou a falha com "Tentar novamente". */}
                                        {instance && <WebhookStatusRow webhook={instance.webhook} canRetry retrying={webhookAction.isPending} onRetry={() => webhookAction.mutate({ instance, action: "webhook" })} />}
                                        <ModeStep
                                            onPick={(picked) => {
                                                setMode(picked)
                                                setStep("conectar")
                                            }}
                                        />
                                    </div>
                                )}
                                {step === "conectar" && (instance ? <ConnectStep instance={instance} mode={mode} onChangeMode={() => setMode(mode === "qr" ? "pairing" : "qr")} /> : <Skeleton className="h-56 w-full" />)}
                                {step === "conectada" && instance && <ConnectedStep instance={instance} />}
                            </motion.div>
                        </AnimatePresence>
                    </div>
                    <DialogFooter className="shrink-0 flex-row items-center justify-between gap-2 border-t px-6 py-3 sm:justify-between">
                        {step === "conectada" ? (
                            <span />
                        ) : (
                            <Button type="button" variant="ghost" onClick={step === "conectar" ? () => setStep("modo") : close} disabled={create.isPending}>
                                {step === "conectar" ? "Voltar" : instanceId ? "Conectar depois" : "Cancelar"}
                            </Button>
                        )}
                        {step === "conectada" && <Button onClick={close}>Concluir</Button>}
                    </DialogFooter>
                </motion.div>
            </DialogContent>
        </Dialog>
    )
}
