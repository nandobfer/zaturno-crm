import { subscribe, unsubscribe } from "node:diagnostics_channel"
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import { logger } from "@/lib/logger"
import { Metrics, runtime } from "./metrics"
import { productOperation } from "./operations"

const PORT = 9464

function apiOperation(method: string | undefined, url: string) {
    const path = url.slice(4).split(/[?#]/, 1)[0] // remove /api
    const operation = productOperation(method, path)
    if (operation) return operation
    if (path.startsWith("/webhooks/")) return "webhook"
    if (path.startsWith("/auth/")) return "auth"
    if (path === "/mcp") return "mcp"
    return method === "GET" || method === "HEAD" ? "api_read" : "api_write"
}

/** Observa a resposta HTTP real, incluindo recusas anteriores ao handler e fechamento de streams. */
export function observeApi(metrics: Metrics, appPort: number) {
    const requests = "http.server.request.start"
    const onRequest = (message: unknown) => {
        const { request, response } = message as { request: IncomingMessage; response: ServerResponse }
        if (request.socket.localPort !== appPort || !request.url?.startsWith("/api/")) return
        const operation = apiOperation(request.method, request.url)
        const start = performance.now()
        response.once("close", () => {
            const status = response.statusCode
            const outcome = !response.writableFinished ? "aborted" : status >= 500 ? "error" : status >= 400 ? "rejected" : status >= 300 ? "redirect" : "success"
            metrics.observe(operation, outcome, (performance.now() - start) / 1000)
        })
    }
    subscribe(requests, onRequest)
    return () => unsubscribe(requests, onRequest)
}

export function metricsHandler(metrics: Metrics) {
    return (req: IncomingMessage, res: ServerResponse) => {
        const peer = req.socket.remoteAddress?.replace(/^::ffff:/i, "")
        if (peer !== "192.168.176.10") return res.writeHead(403).end()
        if (req.url !== "/metrics") return res.writeHead(404).end()
        if (req.method !== "GET") return res.writeHead(405, { Allow: "GET" }).end()
        res.writeHead(200, { "Content-Type": "text/plain; version=0.0.4; charset=utf-8", "Cache-Control": "no-store" })
        res.end(metrics.render())
    }
}

export function startPrometheus(): void {
    if (runtime.zaturnoMetrics) return
    const metrics = new Metrics()
    runtime.zaturnoMetrics = metrics
    const stopObserving = observeApi(metrics, Number(process.env.PORT))
    const server = createServer(metricsHandler(metrics))
    server.on("error", (err) => {
        logger.error({ err }, "[prometheus] Falha no servidor de métricas")
        if (!server.listening) {
            stopObserving()
            delete runtime.zaturnoMetrics
        }
    })
    server.listen(PORT, "0.0.0.0").unref()
}
