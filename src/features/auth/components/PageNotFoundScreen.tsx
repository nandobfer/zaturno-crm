"use client"

import type { ReactNode } from "react"
import { SearchX } from "lucide-react"
import { AccessBlockedScreen } from "./AccessBlockedScreen"

/**
 * Conteúdo da 404 genérica (ícone escolhido aqui: componentes de ícone não podem vir do servidor).
 * `signedOutChildren` só aparece para quem está desconectado; conectado, o cabeçalho leva ao início.
 */
export function PageNotFoundScreen({ signedOutChildren }: { signedOutChildren: ReactNode }) {
    return <AccessBlockedScreen icon={SearchX} title="Página não encontrada" description="Não encontramos o endereço solicitado." signedOutChildren={signedOutChildren} />
}
