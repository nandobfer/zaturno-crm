"use client"

import { Building2 } from "lucide-react"
import { AccessBlockedScreen } from "./AccessBlockedScreen"

/**
 * Início sem nenhum CRM liberado (#190): o aviso e Sair. A Administração (para quem acessa alguma tela
 * dela) e o "Visualizar como" ficam no cabeçalho (#225).
 */
export function NoCompanyAccess() {
    return <AccessBlockedScreen icon={Building2} title="Nenhum CRM liberado" description="Você ainda não tem acesso a nenhum CRM. Fale com o administrador do grupo." />
}
