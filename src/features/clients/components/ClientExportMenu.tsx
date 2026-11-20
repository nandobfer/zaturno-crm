"use client"

import { FileSpreadsheet, Megaphone } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { ActionMenu } from "@/components/zaturno/action-menu"
import { AUDIENCE_LIST_MAX } from "@/features/campaigns/constants"
import type { ClientExportFormat } from "../schemas"

interface ClientExportMenuProps {
    /** Quantos clientes saem: os selecionados ou todos os do filtro. */
    count: number
    /** Há linhas marcadas (o rótulo diz "selecionados"). */
    selected: boolean
    pending: boolean
    onExport: (formato: ClientExportFormat) => void
}

const number = (value: number) => value.toLocaleString("pt-BR")

/**
 * Botão "Exportar ▾" da lista de clientes (GO-DEV-873, `clients.export`): planilha completa ou lista no
 * formato da campanha, com os selecionados ou, sem seleção, todos os do filtro.
 */
export function ClientExportMenu({ count, selected, pending, onExport }: ClientExportMenuProps) {
    const target = selected ? `${number(count)} ${count === 1 ? "cliente selecionado" : "clientes selecionados"}` : `${number(count)} ${count === 1 ? "cliente do filtro" : "clientes do filtro"}`
    const campaignTooBig = count > AUDIENCE_LIST_MAX
    return (
        <ActionMenu
            header={`Exportar ${target}`}
            width="18rem"
            trigger={
                <Button iconBefore="download" iconAfter="chevron-down" isLoading={pending} loadingLabel="Exportando" disabled={pending || count === 0}>
                    Exportar
                </Button>
            }
            items={[
                { label: "Planilha completa", icon: FileSpreadsheet, description: "Cadastro, contato principal, compras e campos personalizados", onSelect: () => onExport("completa") },
                {
                    label: "Lista para campanha",
                    icon: Megaphone,
                    description: campaignTooBig ? `Até ${number(AUDIENCE_LIST_MAX)} clientes: refine os filtros` : "No formato da lista de clientes da campanha, pronta para importar",
                    disabled: campaignTooBig,
                    onSelect: () => onExport("campanha"),
                },
            ]}
        />
    )
}
