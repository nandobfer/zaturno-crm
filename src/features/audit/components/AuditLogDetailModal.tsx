"use client"

import { useState } from "react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { toast } from "sonner"
import { IconButton } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { cn } from "@/lib/zaturno/utils"
import type { AuditLogDto } from "../types"
import { ActionChip, EntityChip, OriginChip } from "./AuditLogChips"

interface AuditLogDetailModalProps {
    log: AuditLogDto | null
    open: boolean
    onOpenChange: (open: boolean) => void
}

export function AuditLogDetailModal({ log, open, onOpenChange }: AuditLogDetailModalProps) {
    if (!log) return null
    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            size="lg"
            title="Detalhes do registro de auditoria"
            description={
                <span className="flex items-center gap-100 pt-050">
                    <ActionChip action={log.acao} />
                    <span className="text-subtlest">•</span>
                    <EntityChip entity={log.entidade} />
                    <OriginChip origem={log.origem} />
                </span>
            }
        >
            <div className="space-y-400 pb-300">
                <div className="grid grid-cols-1 gap-300 md:grid-cols-2 lg:grid-cols-3">
                    <InfoField label="Data/Hora" value={format(new Date(log.timestamp), "dd/MM/yyyy HH:mm:ss", { locale: ptBR })} />
                    <InfoField label="Empresa" value={log.companyId ? (log.empresaNome ?? log.companyId) : "Global"} />
                    <InfoField label="Usuário" value={log.usuarioNome ?? "Usuário removido"} />
                    <InfoField label="ID do documento" value={log.entidadeId} isMono showCopy />
                    <InfoField label="ID do usuário" value={log.userId || "N/A"} isMono showCopy />
                </div>
                <div className="grid grid-cols-1 gap-200 lg:grid-cols-2">
                    <DiffColumn title="Estado anterior" dot="bg-danger-bold" data={log.dadosAnteriores} compareWith={log.dadosNovos} type="old" />
                    <DiffColumn title="Novo estado / detalhes" dot="bg-success-bold" data={log.dadosNovos} compareWith={log.dadosAnteriores} type="new" />
                </div>
            </div>
        </Modal>
    )
}

function InfoField({ label, value, isMono = false, showCopy = false }: { label: string; value: string; isMono?: boolean; showCopy?: boolean }) {
    const [copied, setCopied] = useState(false)
    const handleCopy = () => {
        void navigator.clipboard.writeText(value)
        setCopied(true)
        toast.success(`${label} copiado`)
        setTimeout(() => setCopied(false), 2000)
    }
    return (
        <div className="space-y-1">
            <p className="eyebrow text-subtlest">{label}</p>
            <div className="group flex items-center gap-100">
                <p className={cn("break-all text-body", isMono ? "rounded-100 bg-neutral px-075 py-025 font-code text-code" : "font-medium")}>{value}</p>
                {showCopy && value !== "N/A" && (
                    <IconButton
                        icon={copied ? "check" : "copy"}
                        label={`Copiar ${label}`}
                        size="sm"
                        className="opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                        onClick={handleCopy}
                    />
                )}
            </div>
        </div>
    )
}

type Json = Record<string, unknown> | undefined

function DiffColumn({ title, dot, data, compareWith, type }: { title: string; dot: string; data: Json; compareWith: Json; type: "old" | "new" }) {
    return (
        <div className="flex h-full flex-col space-y-3">
            <p className="eyebrow flex items-center gap-100 px-050 text-subtlest">
                <span className={cn("size-1.5 rounded-circle", dot)} />
                {title}
            </p>
            <JsonDiffViewer data={data} compareWith={compareWith} type={type} />
        </div>
    )
}

function JsonDiffViewer({ data, compareWith, type }: { data: Json; compareWith: Json; type: "old" | "new" }) {
    if (!data) return <div className="rounded-md border border-dashed border-default bg-surface-sunken p-200 text-body-small italic text-subtlest">Nenhum dado disponível</div>
    const lines = JSON.stringify(data, null, 2).split("\n")
    const compareLines = compareWith ? JSON.stringify(compareWith, null, 2).split("\n") : []
    return (
        // Bloco de código sempre escuro (data-theme="dark"): os tokens resolvem no tema escuro, em qualquer tema da pessoa.
        <div data-theme="dark" className="max-h-[400px] overflow-x-auto rounded-md border border-default bg-surface-sunken py-100 font-code text-[11px] text-subtle">
            {lines.map((line, i) => {
                const changed = compareLines[i] !== line
                return (
                    <div
                        key={i}
                        className={cn(
                            "flex min-w-full hover:bg-neutral-subtle-hovered",
                            changed && type === "new" && "border-l-2 border-[var(--sp-background-warning-bold)] bg-warning text-warning",
                            changed && type === "old" && "bg-neutral text-subtlest",
                        )}
                    >
                        <span className="mr-200 inline-block w-8 shrink-0 select-none border-r border-default pr-100 text-right text-subtlest">{i + 1}</span>
                        <span className="whitespace-pre px-2">{line}</span>
                    </div>
                )
            })}
        </div>
    )
}
