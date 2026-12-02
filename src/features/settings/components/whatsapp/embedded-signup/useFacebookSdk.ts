"use client"

import { useEffect, useState } from "react"

/**
 * SDK do JavaScript da Meta (Cadastro incorporado, ZC-81): carregado de forma assíncrona só na tela que abre o fluxo, como
 * no trecho da Meta (`window.fbAsyncInit` + tag `facebook-jssdk`), com o App ID e a versão vindos da integração. O
 * script nunca é injetado duas vezes; outra configuração só refaz o `FB.init`.
 */

export const FACEBOOK_SDK_SCRIPT_ID = "facebook-jssdk"
export const FACEBOOK_SDK_URL = "https://connect.facebook.net/en_US/sdk.js"

export type FacebookSdkStatus = "inativo" | "carregando" | "pronto" | "erro"

let loading: Promise<void> | null = null
let initializedWith: string | null = null

function init(appId: string, version: string) {
    window.FB!.init({ appId, autoLogAppEvents: true, xfbml: true, version })
    initializedWith = `${appId}@${version}`
}

export function loadFacebookSdk(appId: string, version: string): Promise<void> {
    if (window.FB) {
        if (initializedWith !== `${appId}@${version}`) init(appId, version)
        return Promise.resolve()
    }
    if (loading) return loading
    loading = new Promise<void>((resolve, reject) => {
        window.fbAsyncInit = () => {
            init(appId, version)
            resolve()
        }
        if (document.getElementById(FACEBOOK_SDK_SCRIPT_ID)) return
        const script = document.createElement("script")
        script.id = FACEBOOK_SDK_SCRIPT_ID
        script.src = FACEBOOK_SDK_URL
        script.async = true
        script.defer = true
        script.crossOrigin = "anonymous"
        script.onerror = () => {
            loading = null
            script.remove()
            reject(new Error("Não foi possível carregar o SDK da Meta"))
        }
        const first = document.getElementsByTagName("script")[0]
        if (first?.parentNode) first.parentNode.insertBefore(script, first)
        else document.head.appendChild(script)
    })
    return loading
}

/** Só para testes: esquece o carregamento (o DOM é limpo pelo teste). */
export function resetFacebookSdk() {
    loading = null
    initializedWith = null
}

export function useFacebookSdk(appId: string | null, version: string): FacebookSdkStatus {
    const key = appId ? `${appId}@${version}` : null
    const [settled, setSettled] = useState<{ key: string; status: "pronto" | "erro" } | null>(null)
    useEffect(() => {
        if (!appId || !key) return
        let cancelled = false
        loadFacebookSdk(appId, version).then(
            () => !cancelled && setSettled({ key, status: "pronto" }),
            () => !cancelled && setSettled({ key, status: "erro" }),
        )
        return () => {
            cancelled = true
        }
    }, [appId, version, key])
    if (!key) return "inativo"
    return settled?.key === key ? settled.status : "carregando"
}
