"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { apiErrorCode, apiErrorDetails, apiErrorMessage } from "@/lib/api"
import { EMBEDDED_SIGNUP_ERROR, type EmbeddedSignupErrorDetails, type EmbeddedSignupStep } from "@/features/whatsapp/embedded-signup/types"
import type { WhatsAppNumberDto } from "@/features/whatsapp/numbers/types"
import { useConnectEmbeddedSignup, useReportEmbeddedSignupEvent } from "../../../hooks/useWhatsAppSettings"
import { EMBEDDED_SIGNUP_EXTRAS, parseEmbeddedSignupMessage, type EmbeddedSignupMessage } from "./embedded-signup-message"

/**
 * Fluxo do Cadastro incorporado no navegador (ZC-81): ouve o `postMessage` da Meta (WABA ID e Phone Number ID), abre o
 * `FB.login` no clique (`response_type: "code"`) e manda o code com os ids ao servidor. A Meta não garante a ordem entre
 * a mensagem e o callback, por isso o callback espera a mensagem por até {@link SESSION_WAIT_MS}.
 */

export const SESSION_WAIT_MS = 5_000
/** Sem code (a pessoa fechou a janela), a mensagem de cancelamento costuma chegar logo: espera curta. */
const CANCEL_WAIT_MS = 1_500

export type EmbeddedSignupState =
    | { fase: "inicio" }
    | { fase: "aguardando_meta" }
    | { fase: "conectando"; coexistencia: boolean }
    | { fase: "pin"; sessaoId: string }
    | { fase: "concluido"; number: WhatsAppNumberDto }
    | { fase: "falha"; mensagem: string; etapa: EmbeddedSignupStep | null }
    | { fase: "cancelado"; mensagem: string }
    | { fase: "so_waba" }

export const NO_NUMBER_MESSAGE = "A conta do WhatsApp Business foi criada, mas nenhum número foi adicionado. Adicione um número no fluxo e conecte de novo."
const MISSING_SESSION_MESSAGE = "A Meta não informou o número escolhido. Conecte de novo."
export const POPUP_FAILED_MESSAGE = "Não foi possível abrir a janela da Meta. Libere as janelas pop-up deste site e tente de novo."

function cancelMessage(info: EmbeddedSignupMessage | null): string {
    if (info?.kind === "error") return `A Meta informou um erro no cadastro${info.errorMessage ? `: ${info.errorMessage}` : "."} Tente de novo.`
    if (info?.kind === "cancel" && info.errorMessage) return `O cadastro foi interrompido: ${info.errorMessage}. Tente de novo.`
    if (info?.kind === "cancel" && info.currentStep) return `Você saiu do cadastro da Meta na etapa "${info.currentStep}". Nada foi conectado.`
    return "Você fechou a janela da Meta antes de concluir. Nada foi conectado."
}

export function useEmbeddedSignup(configId: string | null) {
    const [state, setState] = useState<EmbeddedSignupState>({ fase: "inicio" })
    const connect = useConnectEmbeddedSignup()
    const report = useReportEmbeddedSignupEvent()
    const sessionRef = useRef<EmbeddedSignupMessage | null>(null)
    const waiterRef = useRef<((info: EmbeddedSignupMessage | null) => void) | null>(null)

    useEffect(() => {
        const onMessage = (event: MessageEvent) => {
            const info = parseEmbeddedSignupMessage(event)
            if (!info) return
            sessionRef.current = info
            waiterRef.current?.(info)
            waiterRef.current = null
        }
        window.addEventListener("message", onMessage)
        return () => {
            window.removeEventListener("message", onMessage)
            waiterRef.current = null
        }
    }, [])

    const waitForSession = useCallback(
        (timeoutMs: number) =>
            new Promise<EmbeddedSignupMessage | null>((resolve) => {
                if (sessionRef.current) return resolve(sessionRef.current)
                const timer = setTimeout(() => {
                    waiterRef.current = null
                    resolve(sessionRef.current)
                }, timeoutMs)
                waiterRef.current = (info) => {
                    clearTimeout(timer)
                    resolve(info)
                }
            }),
        [],
    )

    /** Estado de uma tentativa: depois de "Cancelar"/fechar (`reset`) ou de outra tentativa, o callback tardio é descartado. */
    const attemptRef = useRef(0)
    const setFor = useCallback((attempt: number, next: EmbeddedSignupState) => {
        if (attemptRef.current === attempt) setState(next)
    }, [])

    const finishWithCode = useCallback(
        async (attempt: number, code: string) => {
            const info = await waitForSession(SESSION_WAIT_MS)
            if (attemptRef.current !== attempt) return
            if (info?.kind === "finish_only_waba") return setFor(attempt, { fase: "so_waba" })
            if (info?.kind !== "finish") return setFor(attempt, { fase: "falha", mensagem: MISSING_SESSION_MESSAGE, etapa: null })
            setFor(attempt, { fase: "conectando", coexistencia: info.evento === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING" })
            try {
                const number = await connect.mutateAsync({ code, wabaId: info.wabaId, phoneNumberId: info.phoneNumberId, evento: info.evento, rotulo: "" })
                setFor(attempt, { fase: "concluido", number })
            } catch (error) {
                const details = apiErrorDetails<EmbeddedSignupErrorDetails>(error)
                if (apiErrorCode(error) === EMBEDDED_SIGNUP_ERROR.pinRequired && details?.sessaoId) return setFor(attempt, { fase: "pin", sessaoId: details.sessaoId })
                setFor(attempt, { fase: "falha", mensagem: apiErrorMessage(error, "Não foi possível conectar o número. Tente de novo."), etapa: details?.etapa ?? null })
            }
        },
        [connect, setFor, waitForSession],
    )

    const finishWithoutCode = useCallback(
        async (attempt: number) => {
            const info = await waitForSession(CANCEL_WAIT_MS)
            if (attemptRef.current !== attempt) return
            if (info?.kind === "finish_only_waba") return setFor(attempt, { fase: "so_waba" })
            if (info?.kind === "cancel" || info?.kind === "error") {
                report.mutate({ evento: info.kind === "cancel" ? "CANCEL" : "ERROR", currentStep: info.kind === "cancel" ? info.currentStep : null, errorId: info.errorId, sessionId: info.sessionId })
            }
            setFor(attempt, { fase: "cancelado", mensagem: cancelMessage(info) })
        },
        [report, setFor, waitForSession],
    )

    /** Abre o fluxo da Meta. Precisa ser chamado direto no clique (o navegador bloqueia popup fora dele). */
    const launch = useCallback(() => {
        if (!window.FB || !configId) return
        const attempt = ++attemptRef.current
        sessionRef.current = null
        setState({ fase: "aguardando_meta" })
        try {
            // O SDK recusa callback `async`: a função é síncrona e o trabalho segue numa promise solta.
            window.FB.login(
                (response) => {
                    if (attemptRef.current !== attempt) return
                    const code = response?.authResponse?.code
                    void (code ? finishWithCode(attempt, code) : finishWithoutCode(attempt))
                },
                { config_id: configId, response_type: "code", override_default_response_type: true, extras: EMBEDDED_SIGNUP_EXTRAS },
            )
        } catch {
            setFor(attempt, { fase: "cancelado", mensagem: POPUP_FAILED_MESSAGE })
        }
    }, [configId, finishWithCode, finishWithoutCode, setFor])

    /** Cancela a tentativa em andamento (callback que chegar depois é ignorado) e volta ao início. */
    const reset = useCallback(() => {
        attemptRef.current += 1
        sessionRef.current = null
        setState({ fase: "inicio" })
    }, [])

    return { state, setState, launch, reset }
}
