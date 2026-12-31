import { afterEach, describe, expect, it, vi } from "vitest"
import { Metrics, observeDashboard, runtime } from "@/lib/analytics/metrics"

afterEach(() => { delete runtime.zaturnoMetrics })

describe("Telemetria de Marketing", () => {
    it("separa aberturas, atualizações e recuperações das execuções semanais", () => {
        runtime.zaturnoMetrics = new Metrics()
        for (const result of ["abertura", "automatica", "elegivel", "recuperada"] as const) {
            observeDashboard("ads_painel", result, Date.now())
        }
        observeDashboard("ads_reconciliacao", "parcial", Date.now())
        const output = runtime.zaturnoMetrics.render()
        expect(output).toContain('zaturno_ads_painel_total{resultado="abertura"} 1\n')
        expect(output).toContain('zaturno_ads_painel_total{resultado="recuperada"} 1\n')
        expect(output).toContain('zaturno_ads_reconciliacao_total{resultado="parcial"} 1\n')
        expect(output).toContain('ads_painel",outcome="success"} 2\n')
    })
    it("não interrompe o processamento se o coletor falhar", () => {
        runtime.zaturnoMetrics = new Metrics()
        vi.spyOn(runtime.zaturnoMetrics, "observe").mockImplementation(() => { throw new Error("indisponível") })
        expect(() => observeDashboard("ads_reconciliacao", "erro", Date.now())).not.toThrow()
    })
})
