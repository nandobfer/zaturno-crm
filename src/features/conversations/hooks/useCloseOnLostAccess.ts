"use client"

import { useEffect } from "react"
import axios from "axios"
import { toast } from "sonner"

/**
 * A conversa JÁ mostrada caiu em 404 (perdeu o acesso)? Em erro de nova consulta o TanStack Query
 * mantém os dados anteriores: dado presente + 404 = saiu do escopo de quem a vê.
 */
export function lostAccess(data: unknown, error: unknown): boolean {
    return Boolean(data) && axios.isAxiosError(error) && error.response?.status === 404
}

/**
 * Conversa aberta que sai do escopo de quem a vê (ex.: transferida para outro vendedor e fora da
 * carteira — GO-DEV-710): fecha com aviso, em vez de mostrar erro. A saída é animada pelo Atendimento.
 */
export function useCloseOnLostAccess(query: { data: unknown; error: unknown }, onClose: () => void): boolean {
    const lost = lostAccess(query.data, query.error)
    useEffect(() => {
        if (!lost) return
        toast.info("Esta conversa saiu da sua carteira e foi fechada.")
        onClose()
    }, [lost, onClose])
    return lost
}
