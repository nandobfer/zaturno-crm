"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { GEOLOCATION_TIMEOUT_MS } from "../constants"
import type { CoordinatesData } from "../schemas"

/**
 * Localização do aparelho para o check-in (issue #51): pede ao montar (o formulário do check-in só monta com o
 * diálogo aberto); negada ou indisponível → o check-in pede a foto. "Tentar de novo" pede outra vez.
 */

export type GeolocationState = { status: "locating" } | { status: "located"; coords: CoordinatesData } | { status: "denied" } | { status: "unavailable" }

const supported = () => typeof navigator !== "undefined" && Boolean(navigator.geolocation)

export function useGeolocation() {
    const [state, setState] = useState<GeolocationState>(() => (supported() ? { status: "locating" } : { status: "unavailable" }))
    const attempt = useRef(0)

    const locate = useCallback(() => {
        if (!supported()) return
        const current = ++attempt.current
        navigator.geolocation.getCurrentPosition(
            (position) => {
                if (current !== attempt.current) return
                setState({ status: "located", coords: { latitude: position.coords.latitude, longitude: position.coords.longitude, precisao: Math.round(position.coords.accuracy) } })
            },
            (error) => {
                if (current !== attempt.current) return
                setState({ status: error.code === error.PERMISSION_DENIED ? "denied" : "unavailable" })
            },
            { enableHighAccuracy: true, timeout: GEOLOCATION_TIMEOUT_MS, maximumAge: 60_000 },
        )
    }, [])

    useEffect(() => {
        locate()
        return () => {
            attempt.current += 1
        }
    }, [locate])

    const retry = useCallback(() => {
        if (!supported()) return
        setState({ status: "locating" })
        locate()
    }, [locate])

    return { state, retry }
}
