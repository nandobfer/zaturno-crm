"use client"

import { AnimatePresence, motion } from "framer-motion"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { AlertTriangle, KeyRound, Phone, RotateCw, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useRefreshWhatsAppNumber } from "../../../hooks/useWhatsAppSettings"
import { WHATSAPP_ORIGIN_LABELS, WHATSAPP_STATUS_LABELS, type WhatsAppNumberDto } from "@/features/whatsapp/numbers/types"
import { CLOUD_API_OUTCOME_LABEL, numberTitle, QUALITY_LABEL, STATUS_VARIANT, tierLabel } from "./number-format"

function Row({ label, value }: { label: string; value: string | null }) {
    return (
        <div className="flex justify-between gap-3 border-b py-1.5 text-xs last:border-0">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right font-medium">{value ?? "—"}</dd>
        </div>
    )
}

const dateTime = (value: string | null) => (value ? format(new Date(value), "dd/MM/yyyy HH:mm", { locale: ptBR }) : null)
const configured = (value: boolean) => (value ? "Configurado" : "Não configurado")

interface NumberDetailsCardProps {
    number: WhatsAppNumberDto
    canEdit: boolean
    onEdit: () => void
    onRemove: () => void
}

/** Dados do número da empresa (lidos da Meta no cadastro e em "Atualizar dados"); os segredos nunca aparecem. */
export function NumberDetailsCard({ number, canEdit, onEdit, onRemove }: NumberDetailsCardProps) {
    const refresh = useRefreshWhatsAppNumber()
    const registration = number.cloudApiRegistration

    return (
        <section className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                        <Phone className="h-4 w-4 text-primary" aria-hidden />
                        <span className="text-sm font-semibold">{numberTitle(number)}</span>
                        <Badge variant={STATUS_VARIANT[number.situacao]}>{WHATSAPP_STATUS_LABELS[number.situacao]}</Badge>
                    </div>
                    <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                        {number.displayPhoneNumber ?? number.phoneNumberId} · WABA {number.wabaId} · Phone ID {number.phoneNumberId}
                    </p>
                    {number.situacaoMotivo && <p className="text-xs text-destructive">{number.situacaoMotivo}</p>}
                </div>
                <div className="flex items-center gap-1">
                    <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Atualizar dados" title="Atualizar dados com a Meta" onClick={() => refresh.mutate()} disabled={refresh.isPending}>
                        <RotateCw className={refresh.isPending ? "h-4 w-4 animate-spin" : "h-4 w-4"} aria-hidden />
                    </Button>
                    {canEdit && (
                        <>
                            <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Trocar número ou credenciais" title="Trocar número ou credenciais" onClick={onEdit}>
                                <KeyRound className="h-4 w-4" aria-hidden />
                            </Button>
                            <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Remover número" title="Remover número" onClick={onRemove}>
                                <Trash2 className="h-4 w-4 text-destructive" aria-hidden />
                            </Button>
                        </>
                    )}
                </div>
            </div>
            <AnimatePresence initial={false}>
                {registration?.warning && (
                    <motion.p
                        key="warning"
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.18 }}
                        role="status"
                        className="flex items-start gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
                    >
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                        {registration.warning}
                    </motion.p>
                )}
            </AnimatePresence>
            <dl>
                <Row label="Número" value={number.displayPhoneNumber} />
                <Row label="Nome verificado" value={number.verifiedName} />
                <Row label="Situação" value={WHATSAPP_STATUS_LABELS[number.situacao]} />
                <Row label="Qualidade" value={number.qualidade ? (QUALITY_LABEL[number.qualidade] ?? number.qualidade) : null} />
                <Row label="Limite de mensagens" value={tierLabel(number.limiteTier)} />
                <Row label="Origem" value={WHATSAPP_ORIGIN_LABELS[number.origem]} />
            </dl>
            <h3 className="pt-1 text-xs font-semibold uppercase text-muted-foreground">Cloud API</h3>
            <dl>
                <Row label="Registro" value={registration ? CLOUD_API_OUTCOME_LABEL[registration.outcome] : null} />
                <Row label="Registrado em" value={dateTime(registration?.registeredAt ?? null)} />
                <Row label="PIN de duas etapas" value={registration ? (registration.twoStepPinStored ? "Guardado" : "Não guardado") : null} />
            </dl>
            <h3 className="pt-1 text-xs font-semibold uppercase text-muted-foreground">Meta App</h3>
            <dl>
                <Row label="App ID" value={number.appId} />
                <Row label="App Secret" value={configured(number.appSecretConfigurado)} />
                <Row label="Token de acesso" value={configured(number.accessTokenConfigurado)} />
            </dl>
            <p className="text-[11px] text-muted-foreground">{number.verificadoEm ? `Verificado na Meta em ${dateTime(number.verificadoEm)}` : "Ainda não verificado na Meta."}</p>
        </section>
    )
}
