import { once } from 'node:events'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { describe, expect, it, vi } from 'vitest'
import { Metrics } from '@/lib/analytics/metrics'
import { metricsHandler, observeApi } from '@/lib/analytics/prometheus'

function scrape(remoteAddress?: string, url = '/metrics', method = 'GET') {
    const req = { socket: { remoteAddress }, url, method, headers: { 'x-forwarded-for': '192.168.176.10', 'x-real-ip': '192.168.176.10' } }
    const res = { writeHead: vi.fn().mockReturnThis(), end: vi.fn() }
    metricsHandler(new Metrics())(req as IncomingMessage, res as unknown as ServerResponse)
    return { status: res.writeHead.mock.calls[0][0], body: res.end.mock.calls[0][0] }
}

describe('Prometheus privado', () => {
    it('autoriza somente o IP do socket, incluindo IPv4 mapeado, e somente GET /metrics', () => {
        expect(scrape('192.168.176.10').body).toContain('zaturno_process_cpu_seconds_total')
        expect(scrape('::ffff:192.168.176.10').status).toBe(200)
        expect(scrape('192.168.176.10', '/metrics?token=x').status).toBe(404)
        expect(scrape('192.168.176.10', '/metrics', 'POST').status).toBe(405)
        for (const address of [undefined, '127.0.0.1', '::ffff:192.168.176.100', '192.168.176.11']) {
            expect(scrape(address)).toEqual({ status: 403, body: undefined })
        }
    })

    it('acumula histograma, soma, contagem e recursos reais do processo', () => {
        const metrics = new Metrics()
        metrics.observe('api_read', 'success', 0.5)
        metrics.observe('api_read', 'error', 1.5)
        const text = metrics.render()
        expect(text).toContain('zaturno_operation_duration_seconds_bucket{operation="api_read",le="0.5"} 1\n')
        expect(text).toContain('zaturno_operation_duration_seconds_bucket{operation="api_read",le="+Inf"} 2\n')
        expect(text).toContain('zaturno_operation_duration_seconds_sum{operation="api_read"} 2\n')
        expect(text).toContain('zaturno_operation_duration_seconds_count{operation="api_read"} 2\n')
        expect(text).toMatch(/zaturno_process_resident_memory_bytes [1-9]\d+/)
        expect(text).toMatch(/zaturno_heap_used_bytes [1-9]\d+/)
    })

    it('conversões (ZC-95): categorias fixas, retentativa só nas tentativas e atraso em histograma', () => {
        const metrics = new Metrics()
        metrics.countConversionFact('simulado')
        metrics.countConversionFact('duplicado')
        metrics.countConversionAttempt('falha')
        metrics.countConversionAttempt('simulado')
        metrics.observeConversionDelay(90)
        const text = metrics.render()
        expect(text).toContain('zaturno_ads_conversao_fatos_total{resultado="simulado"} 1\n')
        expect(text).toContain('zaturno_ads_conversao_fatos_total{resultado="falha"} 0\n')
        expect(text).toContain('zaturno_ads_conversao_fatos_total{resultado="duplicado"} 1\n')
        expect(text).toContain('zaturno_ads_conversao_tentativas_total{modo="simulacao",resultado="falha"} 1\n')
        expect(text).toContain('zaturno_ads_conversao_atraso_seconds_bucket{le="60"} 0\n')
        expect(text).toContain('zaturno_ads_conversao_atraso_seconds_bucket{le="120"} 1\n')
    })

    it('referência do WhatsApp (ZC-97): categorias fixas e atraso em histograma', () => {
        const metrics = new Metrics()
        metrics.countReference('emitida')
        metrics.countReference('rejeicao', 'vencida')
        metrics.countReference('tentativa', 'sem_vinculo')
        metrics.observeReferenceDelay(90)
        const text = metrics.render()
        expect(text).toContain('zaturno_ads_referencia_emitidas_total 1\n')
        expect(text).toContain('zaturno_ads_referencia_resgatadas_total 0\n')
        expect(text).toContain('zaturno_ads_referencia_rejeicoes_total{motivo="vencida"} 1\n')
        expect(text).toContain('zaturno_ads_referencia_tentativas_total{resultado="sem_vinculo"} 1\n')
        expect(text).toContain('zaturno_ads_referencia_atraso_seconds_bucket{le="120"} 1\n')
    })

    it('Google Ads (ZC-98): fatos, tentativas e chamadas HTTP são contados à parte', () => {
        const metrics = new Metrics()
        metrics.countGoogle('fatos', 'processado')
        metrics.countGoogle('tentativas', 'falha')
        metrics.countGoogle('tentativas', 'processado')
        metrics.countGoogle('chamadas', 'envio:success')
        metrics.countGoogle('recuperacoes', 'processado')
        metrics.countGoogle('processamentos', 'processado')
        metrics.observeGoogleDelay(120)
        const text = metrics.render()
        expect(text).toContain('zaturno_ads_google_fatos_total{resultado="processado"} 1\n')
        expect(text).toContain('zaturno_ads_google_fatos_total{resultado="falha"} 0\n')
        expect(text).toContain('zaturno_ads_google_tentativas_total{resultado="falha"} 1\n')
        expect(text).toContain('zaturno_ads_google_recuperacoes_total 1\n')
        expect(text).toContain('zaturno_ads_google_processamentos_total{resultado="processado"} 1\n')
        expect(text).toContain('zaturno_ads_google_atraso_seconds_sum 120\n')
        expect(text).toContain('zaturno_ads_google_chamadas_total{tipo="envio",resultado="success"} 1\n')
    })

    it('mede o ciclo HTTP com recusas e falhas, sem expor caminhos nem contar solicitações fora da API', async () => {
        const metrics = new Metrics()
        const server = createServer((req, res) => res.writeHead(Number(req.headers.status)).end())
        server.listen(0, '127.0.0.1')
        await once(server, 'listening')
        const { port } = server.address() as AddressInfo
        const stop = observeApi(metrics, port)
        try {
            for (const status of ['201', '403', '500']) {
                await fetch(`http://127.0.0.1:${port}/api/acme/campaigns/id123/start?token=segredo`, { method: 'POST', headers: { status } })
            }
            await fetch(`http://127.0.0.1:${port}/metrics`, { headers: { status: '200' } })
            const text = metrics.render()
            for (const outcome of ['success', 'rejected', 'error']) {
                expect(text).toContain(`zaturno_operations_total{operation="campaign_start",outcome="${outcome}"} 1\n`)
            }
            expect(text).toContain('zaturno_operation_duration_seconds_count{operation="campaign_start"} 3\n')
            expect(text).not.toMatch(/acme|id123|segredo|api_read|token/)
        } finally {
            stop()
            server.close()
        }
    })
})
