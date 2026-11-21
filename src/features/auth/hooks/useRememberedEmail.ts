"use client"

import { useEffect, useState, useSyncExternalStore } from "react"

/** Onde o e-mail de "Lembrar meu acesso" fica guardado neste navegador (nunca a senha). */
export const REMEMBERED_EMAIL_KEY = "zaturno:lembrar-acesso"

function read(): string | null {
    try {
        return window.localStorage.getItem(REMEMBERED_EMAIL_KEY)
    } catch {
        return null
    }
}

function subscribe(onChange: () => void) {
    window.addEventListener("storage", onChange)
    return () => window.removeEventListener("storage", onChange)
}

/**
 * "Lembrar meu acesso": com e-mail guardado, a entrada abre com o campo preenchido e a opção marcada; depois
 * de uma entrada que deu certo, guarda o e-mail (opção marcada) ou apaga o guardado (desmarcada). A senha nunca
 * é guardada e a duração da sessão não muda. Sem armazenamento disponível, a opção só não tem efeito.
 */
export function useRememberedEmail(onLoaded: (email: string) => void) {
    const stored = useSyncExternalStore(subscribe, read, () => null)
    const [choice, setChoice] = useState<boolean | null>(null)
    const remember = choice ?? stored !== null

    useEffect(() => {
        if (stored) onLoaded(stored)
        // Só quando o e-mail guardado aparece (na montagem): não reescreve o que a pessoa digitar depois.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [stored])

    const persist = (email: string) => {
        try {
            if (remember) window.localStorage.setItem(REMEMBERED_EMAIL_KEY, email.trim())
            else window.localStorage.removeItem(REMEMBERED_EMAIL_KEY)
        } catch {
            // Sem armazenamento: nada a guardar.
        }
    }

    return { remember, setRemember: setChoice, persist }
}
