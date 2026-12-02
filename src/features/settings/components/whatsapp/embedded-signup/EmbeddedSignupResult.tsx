"use client"

import { Badge } from "@/components/ui/badge"
import { COEXISTENCE_SYNC_LABELS, WHATSAPP_STATUS_LABELS, type WhatsAppNumberDto } from "@/features/whatsapp/numbers/types"
import { QUALITY_LABEL, STATUS_VARIANT, tierLabel } from "../number/number-format"

function Row({ label, value }: { label: string; value: string | null }) {
    return (
        <div className="flex justify-between gap-3 border-b py-1.5 text-xs last:border-0">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right font-medium">{value ?? "—"}</dd>
        </div>
    )
}

/** Número conectado pelo Cadastro incorporado: os dados lidos na Meta e, na coexistência, as sincronizações pedidas. */
export function EmbeddedSignupResult({ number }: { number: WhatsAppNumberDto }) {
    const coexistence = number.coexistencia
    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold">{number.titulo}</span>
                <Badge variant={STATUS_VARIANT[number.situacao]}>{WHATSAPP_STATUS_LABELS[number.situacao]}</Badge>
                {coexistence && <Badge variant="outline">Coexistência com o app WhatsApp Business</Badge>}
            </div>
            <dl>
                <Row label="Número" value={number.displayPhoneNumber} />
                <Row label="Nome verificado" value={number.verifiedName} />
                <Row label="Situação" value={WHATSAPP_STATUS_LABELS[number.situacao]} />
                <Row label="Qualidade" value={number.qualidade ? (QUALITY_LABEL[number.qualidade] ?? number.qualidade) : null} />
                <Row label="Limite de mensagens" value={tierLabel(number.limiteTier)} />
                {coexistence && <Row label="Contatos do app" value={coexistence.contatos ? COEXISTENCE_SYNC_LABELS[coexistence.contatos.situacao] : null} />}
                {coexistence && <Row label="Histórico do app" value={coexistence.historico ? COEXISTENCE_SYNC_LABELS[coexistence.historico.situacao] : null} />}
            </dl>
            <p className="text-xs text-muted-foreground">O número já envia e recebe pelo Atendimento e pelas campanhas.</p>
        </div>
    )
}
