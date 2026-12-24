"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import { usePathname } from "next/navigation"
import Script from "next/script"
import { api } from "@/lib/api"
import { productOperation } from "./operations"
import { trackUmami, UMAMI_DOMAIN, umamiScriptAttributes } from "./umami"

const subscribe = () => () => {}
const onProductionHost = () => window.location.hostname === UMAMI_DOMAIN

export function UmamiAnalytics() {
    const enabled = useSyncExternalStore(subscribe, onProductionHost, () => false)
    const [ready, setReady] = useState(false)
    const pathname = usePathname()

    useEffect(() => {
        if (ready) void trackUmami(pathname)
    }, [ready, pathname])

    useEffect(() => {
        if (!ready) return
        const id = api.interceptors.response.use((response) => {
            const { method, url } = response.config
            const operation = productOperation(method, url)
            if (operation && response.status >= 200 && response.status < 300 && response.data?.success === true) {
                void trackUmami(window.location.pathname, operation)
            }
            return response
        })
        return () => api.interceptors.response.eject(id)
    }, [ready])

    if (!enabled) return null
    return <Script id="umami-analytics" strategy="afterInteractive" {...umamiScriptAttributes()} onReady={() => setReady(true)} />
}
