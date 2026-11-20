"use client"

import type { ClientDetailDto } from "../types"
import { ClientFormDialog } from "./ClientFormDialog"

interface QuickClientDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** Chamado com o cliente criado (ex.: vincular contato não identificado). */
    onCreated?: (client: ClientDetailDto) => void
    /** Pré-preenche o primeiro contato (ex.: celular de um contato não identificado). */
    initialContact?: { nome?: string; celular?: string }
}

/**
 * Cadastro rápido de cliente (FR-017), usado na tela de clientes, no funil e no atendimento
 * sem sair da tela. Cria só o CLIENTE; o lead nasce por mensagem, pelo "+" do funil ou importação.
 */
export function QuickClientDialog(props: QuickClientDialogProps) {
    return <ClientFormDialog {...props} />
}
