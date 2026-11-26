"use client"

import { useEffect } from "react"

export const SERVICE_WORKER_PATH = "/sw.js"

/**
 * Registra o service worker do app instalável (ZC-49), só no navegador e só em produção. A versão (build + carimbo do
 * tema) vai na URL: um deploy ou uma troca no Tema muda a URL, e o navegador instala o service worker novo. Fora de
 * produção, remove o que tenha sobrado (ex.: depois de um `next start` local), para não atrapalhar o `next dev`.
 */
export function ServiceWorkerRegistrar({ version }: { version: string }) {
    useEffect(() => {
        if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return
        const container = navigator.serviceWorker
        if (process.env.NODE_ENV !== "production") {
            container
                .getRegistrations()
                .then((registrations) => registrations.filter((registration) => registration.active?.scriptURL.includes(SERVICE_WORKER_PATH)).forEach((registration) => void registration.unregister()))
                .catch(() => undefined)
            return
        }
        // Sem service worker o app continua funcionando no navegador; só não fica instalável nem mostra a página offline.
        container.register(`${SERVICE_WORKER_PATH}?v=${encodeURIComponent(version)}`, { scope: "/", updateViaCache: "none" }).catch(() => undefined)
    }, [version])
    return null
}
