"use client"

import { ShieldOff } from "lucide-react"
import { AccessBlockedScreen } from "./AccessBlockedScreen"

/**
 * Sessão válida, mas sem perfil ativo no CRM: orienta e permite sair (sem loop no login).
 * É client porque o ícone é um componente e não pode ser passado do servidor para o `AccessBlockedScreen`.
 */
export function AccessNotGranted() {
    return <AccessBlockedScreen icon={ShieldOff} title="Acesso não liberado" description="Seu acesso ao CRM ainda não foi liberado. Fale com o administrador." />
}
