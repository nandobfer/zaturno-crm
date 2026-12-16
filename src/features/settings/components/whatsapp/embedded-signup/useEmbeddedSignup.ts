"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { apiErrorCode, apiErrorDetails, apiErrorMessage } from "@/lib/api"
import {
    EMBEDDED_SIGNUP_ERROR,
    EMBEDDED_SIGNUP_OPEN_PARAM,
    EMBEDDED_SIGNUP_OPEN_VALUE,
    type EmbeddedSignupErrorDetails,
    type EmbeddedSignupStep,
} from "@/features/whatsapp/embedded-signup/types"
import type { WhatsAppNumberDto } from "@/features/whatsapp/numbers/types"
import { useConnectEmbeddedSignup, useReportEmbeddedSignupEvent } from "../../../hooks/useWhatsAppSettings"
import {
    belongsToAttempt,
    EMBEDDED_SIGNUP_EXTRAS,
    embeddedSignupEndMessage,
    embeddedSignupReport,
    parseEmbeddedSignupMessage,
    type EmbeddedSignupMessage,
} from "./embedded-signup-message"

/**
 * Fluxo do Cadastro incorporado no navegador (ZC-81): ouve o `postMessage` da Meta (WABA ID e Phone Number ID), abre o
 * `FB.login` no clique (`response_type: "code"`) e manda o code com os ids ao servidor. A Meta não garante a ordem entre
 * a mensagem e o callback, por isso o callback espera a mensagem por até {@link SESSION_WAIT_MS}. Toda tentativa encerrada
 * sem code é registrada no servidor; a mensagem da Meta que chegar depois da espera curta, na mesma tentativa, ainda é
 * registrada (`tardio`) e atualiza o aviso.
 */

export const SESSION_WAIT_MS = 5_000
/** Sem code, a mensagem de cancelamento/erro da Meta costuma chegar logo: espera curta (a tardia é tratada à parte). */
const CANCEL_WAIT_MS = 1_500

export type EmbeddedSignupState =
    | { fase: "inicio" }
    | { fase: "aguardando_meta" }
    | { fase: "conectando"; coexistencia: boolean }
    | { fase: "pin"; sessaoId: string }
    | { fase: "concluido"; number: WhatsAppNumberDto }
    | { fase: "falha"; mensagem: string; etapa: EmbeddedSignupStep | null }
    | { fase: "cancelado"; mensagem: string; sessaoMeta?: string | null }
    | { fase: "so_waba" }
    | { fase: "reiniciar"; bloqueada?: boolean }
    | { fase: "nova_aba" }

export const NO_NUMBER_MESSAGE = "A conta do WhatsApp Business foi criada, mas nenhum número foi adicionado. Adicione um número no fluxo e conecte de novo."
const MISSING_SESSION_MESSAGE = "A Meta não informou o número escolhido. Conecte de novo."
export const RESTART_MESSAGE =
    "Não foi possível identificar a janela da Meta da tentativa anterior, e uma resposta atrasada dela poderia ser confundida com a próxima. Abra a conexão numa nova aba para conectar de novo com segurança."
export const RESTART_BLOCKED_MESSAGE = "O navegador bloqueou a nova aba. Libere as janelas pop-up deste site e tente de novo."
export const NEW_TAB_MESSAGE = "A conexão continua na nova aba. Conclua por lá; esta aba não recebe mais respostas da Meta."
export const POPUP_FAILED_MESSAGE = "Não foi possível abrir a janela da Meta. Libere as janelas pop-up deste site e tente de novo."

export function useEmbeddedSignup(configId: string | null) {
    const [state, setState] = useState<EmbeddedSignupState>({ fase: "inicio" })
    const connect = useConnectEmbeddedSignup()
    const report = useReportEmbeddedSignupEvent()
    const sessionRef = useRef<EmbeddedSignupMessage | null>(null)
    const waiterRef = useRef<((info: EmbeddedSignupMessage | null) => void) | null>(null)
    /** Mensagem da Meta que chega sem ninguém esperando (depois da espera curta): tratada por {@link onLateRef}. */
    const onLateRef = useRef<((info: EmbeddedSignupMessage) => void) | null>(null)
    /**
     * Janela da Meta da tentativa atual (capturada no `window.open` do SDK) e as das tentativas encerradas: a mensagem
     * de uma janela antiga não alimenta a tentativa atual (nem o aviso nem o registro) e nem fica guardada. Tentativa
     * encerrada sem janela identificada torna ambígua toda mensagem de origem desconhecida (`ambiguousRef`).
     */
    const popupRef = useRef<Window | null>(null)
    const stalePopupsRef = useRef(new WeakSet<object>())
    const ambiguousRef = useRef(false)
    /** A tentativa atual chegou a chamar o `FB.login` (pode ter aberto uma janela da Meta). */
    const launchedRef = useRef(false)

    useEffect(() => {
        const onMessage = (event: MessageEvent) => {
            const info = parseEmbeddedSignupMessage(event)
            if (!info) return
            if (!belongsToAttempt(event.source, { popup: popupRef.current, stale: stalePopupsRef.current, ambiguous: ambiguousRef.current })) return
            sessionRef.current = info
            const waiter = waiterRef.current
            waiterRef.current = null
            if (waiter) waiter(info)
            else onLateRef.current?.(info)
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
    /** Tentativa encerrada sem evento da Meta, ainda à espera de uma mensagem tardia (uma só vez). */
    const lateAttemptRef = useRef<number | null>(null)
    /** Encerra a janela da tentativa anterior: dela em diante, as mensagens que ela mandar são ignoradas. */
    const retirePopup = useCallback(() => {
        if (popupRef.current) stalePopupsRef.current.add(popupRef.current)
        else if (launchedRef.current) ambiguousRef.current = true
        popupRef.current = null
        launchedRef.current = false
    }, [])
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
            report.mutate(embeddedSignupReport(info, { tardio: false, ocorridoEm: new Date() }))
            if (info?.kind === "finish_only_waba") return setFor(attempt, { fase: "so_waba" })
            if (!info) lateAttemptRef.current = attempt
            setFor(attempt, { fase: "cancelado", ...embeddedSignupEndMessage(info) })
        },
        [report, setFor, waitForSession],
    )

    useEffect(() => {
        onLateRef.current = (info) => {
            const attempt = lateAttemptRef.current
            if (attempt === null || attempt !== attemptRef.current) return
            if (info.kind !== "cancel" && info.kind !== "error") return
            lateAttemptRef.current = null
            report.mutate(embeddedSignupReport(info, { tardio: true, ocorridoEm: new Date() }))
            setFor(attempt, { fase: "cancelado", ...embeddedSignupEndMessage(info) })
        }
    }, [report, setFor])

    /** Abre o fluxo da Meta. Precisa ser chamado direto no clique (o navegador bloqueia popup fora dele). */
    const launch = useCallback(() => {
        if (!window.FB || !configId) return
        retirePopup()
        // Vínculo perdido (tentativa anterior sem janela identificada): só uma página nova garante que a próxima mensagem é desta tentativa.
        if (ambiguousRef.current) {
            attemptRef.current += 1
            lateAttemptRef.current = null
            return setState({ fase: "reiniciar" })
        }
        const attempt = ++attemptRef.current
        lateAttemptRef.current = null
        sessionRef.current = null
        setState({ fase: "aguardando_meta" })
        const open = window.open
        // O SDK abre a janela da Meta dentro do `FB.login` (síncrono, no gesto): a referência identifica as mensagens dela.
        window.open = (...args: Parameters<typeof window.open>) => {
            const popup = open.apply(window, args)
            if (attemptRef.current === attempt && popup) popupRef.current = popup
            return popup
        }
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
            launchedRef.current = attemptRef.current === attempt
        } catch {
            setFor(attempt, { fase: "cancelado", mensagem: POPUP_FAILED_MESSAGE })
        } finally {
            window.open = open
        }
    }, [configId, finishWithCode, finishWithoutCode, retirePopup, setFor])

    /** Cancela a tentativa em andamento (callback que chegar depois é ignorado) e volta ao início. */
    const reset = useCallback(() => {
        attemptRef.current += 1
        lateAttemptRef.current = null
        retirePopup()
        sessionRef.current = null
        setState({ fase: "inicio" })
    }, [retirePopup])

    /**
     * Recuperação explícita: abre a tela com `?conectar=meta` numa aba nova. A janela da Meta da tentativa anterior só
     * conhece esta aba (o `opener` dela), então nenhuma resposta atrasada dela chega à aba nova. Esta aba fica encerrada
     * para o fluxo (não reabre a Meta e ignora as mensagens ambíguas).
     */
    const restart = useCallback(() => {
        const url = new URL(window.location.href)
        url.searchParams.set(EMBEDDED_SIGNUP_OPEN_PARAM, EMBEDDED_SIGNUP_OPEN_VALUE)
        const tab = window.open(url.toString(), "_blank")
        if (!tab) return setState({ fase: "reiniciar", bloqueada: true })
        tab.opener = null
        attemptRef.current += 1
        setState({ fase: "nova_aba" })
    }, [])

    return { state, setState, launch, reset, restart }
}
