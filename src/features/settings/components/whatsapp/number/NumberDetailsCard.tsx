"use client"

import { AnimatePresence, motion } from "framer-motion"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { AlertTriangle, Phone, RotateCw } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useRefreshWhatsAppNumber, useRequestCoexistenceSync } from "../../../hooks/useWhatsAppSettings"
import { COEXISTENCE_SYNC_LABELS, WHATSAPP_ORIGIN_LABELS, WHATSAPP_STATUS_LABELS, type CoexistenceSyncDto, type WhatsAppNumberDto } from "@/features/whatsapp/numbers/types"
import { CLOUD_API_OUTCOME_LABEL, QUALITY_LABEL, STATUS_VARIANT, tierLabel } from "./number-format"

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
const syncLabel = (sync: CoexistenceSyncDto | null) =>
    sync ? `${COEXISTENCE_SYNC_LABELS[sync.situacao]}${sync.progresso !== null && sync.situacao === "recebendo" ? ` (${sync.progresso}%)` : ""}` : null

/** Coexistência com o app WhatsApp Business (ZC-81): situação da cópia de contatos e histórico e "Sincronizar de novo" (24 h). */
function CoexistenceSection({ number, canEdit }: { number: WhatsAppNumberDto; canEdit: boolean }) {
    const sync = useRequestCoexistenceSync()
    const coexistence = number.coexistencia
    if (!coexistence) return null
    const failed = [coexistence.contatos, coexistence.historico].find((item) => item?.situacao === "falhou" || item?.situacao === "recusada")
    return (
        <>
            <h3 className="pt-1 text-xs font-semibold uppercase text-muted-foreground">Coexistência com o app WhatsApp Business</h3>
            <dl>
                <Row label="Conectado em" value={dateTime(coexistence.conectadoEm)} />
                <Row label="Contatos do app" value={syncLabel(coexistence.contatos)} />
                <Row label="Histórico do app" value={syncLabel(coexistence.historico)} />
            </dl>
            {failed?.motivo && <p className="text-xs text-destructive">{failed.motivo}</p>}
            {!coexistence.podeSincronizar ? null : canEdit ? (
                <Button size="sm" variant="outline" onClick={() => sync.mutate(number.id)} disabled={sync.isPending}>
                    <RotateCw className={sync.isPending ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} aria-hidden /> Sincronizar de novo
                </Button>
            ) : (
                <p className="text-xs text-muted-foreground">Você pode ver, mas não pedir a sincronização do app WhatsApp Business.</p>
            )}
            {!coexistence.podeSincronizar && (
                <p className="text-[11px] text-muted-foreground">A Meta só permite sincronizar nas 24 horas seguintes à conexão.</p>
            )}
        </>
    )
}

/** Dados de um número da empresa (lidos da Meta no cadastro e em "Atualizar dados"); os segredos nunca aparecem. */
export function NumberDetailsCard({ number, canEdit }: { number: WhatsAppNumberDto; canEdit: boolean }) {
    const refresh = useRefreshWhatsAppNumber()
    const registration = number.cloudApiRegistration

    return (
        <section className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                        <Phone className="h-4 w-4 text-primary" aria-hidden />
                        <span className="text-sm font-semibold">{number.titulo}</span>
                        <Badge variant={STATUS_VARIANT[number.situacao]}>{WHATSAPP_STATUS_LABELS[number.situacao]}</Badge>
                        {!number.ativo && <Badge variant="outline">Desativado</Badge>}
                    </div>
                    <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                        {number.displayPhoneNumber ?? number.phoneNumberId} · WABA {number.wabaId} · Phone ID {number.phoneNumberId}
                    </p>
                    {number.situacaoMotivo && <p className="text-xs text-destructive">{number.situacaoMotivo}</p>}
                </div>
                <div className="flex items-center gap-1">
                    <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Atualizar dados" title="Atualizar dados com a Meta" onClick={() => refresh.mutate(number.id)} disabled={refresh.isPending}>
                        <RotateCw className={refresh.isPending ? "h-4 w-4 animate-spin" : "h-4 w-4"} aria-hidden />
                    </Button>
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
                <Row label="Rótulo" value={number.rotulo} />
                <Row label="Número" value={number.displayPhoneNumber} />
                <Row label="Nome verificado" value={number.verifiedName} />
                <Row label="Situação" value={WHATSAPP_STATUS_LABELS[number.situacao]} />
                <Row label="Qualidade" value={number.qualidade ? (QUALITY_LABEL[number.qualidade] ?? number.qualidade) : null} />
                <Row label="Limite de mensagens" value={tierLabel(number.limiteTier)} />
                <Row label="Origem" value={WHATSAPP_ORIGIN_LABELS[number.origem]} />
            </dl>
            <CoexistenceSection number={number} canEdit={canEdit} />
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
