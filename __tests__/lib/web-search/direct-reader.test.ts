import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DIRECT_READER_MAX_BYTES, htmlToText, isBlockedAddress, readPagesDirect } from '@/lib/web-search/direct/reader'

/** ZC-85: leitura direta pelo servidor (reserva da leitura do motor Nativo), com proteção contra SSRF. */

const fetchMock = vi.fn()
const publicDns = async () => ['93.184.216.34']

const html = (body: string, headers: Record<string, string> = {}, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', ...headers } })

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('leitura direta de páginas', () => {
  it('HTML vira texto com o título, sem script e estilo', async () => {
    fetchMock.mockResolvedValueOnce(html('<html><head><title>Loja &amp; Cia</title><style>p{}</style></head><body><script>alert(1)</script><h1>Contato</h1><p>WhatsApp: (11) 99999-0000</p></body></html>'))
    const result = await readPagesDirect({ urls: ['https://loja.com.br/contato'] }, publicDns)
    expect(result).toMatchObject({ ok: true, data: [{ url: 'https://loja.com.br/contato', titulo: 'Loja & Cia', texto: 'Contato\nWhatsApp: (11) 99999-0000' }] })
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ redirect: 'manual' })
  })

  it('recusa endereço interno, loopback, metadados e esquema fora de http', async () => {
    const result = await readPagesDirect({ urls: ['http://127.0.0.1/admin', 'http://169.254.169.254/latest', 'file:///etc/passwd', 'http://intranet.local/'] }, publicDns)
    expect(result.ok).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
    const viaDns = await readPagesDirect({ urls: ['https://parece-publico.com'] }, async () => ['10.0.0.5'])
    expect(viaDns.ok).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('redirecionamento para a rede interna é recusado antes de abrir', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'http://192.168.0.10/' } }))
    const result = await readPagesDirect({ urls: ['https://encurtador.com/x'] }, publicDns)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(result).toMatchObject({ ok: false })
  })

  it('página grande demais ou que não é HTML vira erro da página', async () => {
    const pages: Record<string, () => Response> = {
      'https://a.com/': () => html('a'.repeat(DIRECT_READER_MAX_BYTES + 10)),
      'https://b.com/': () => new Response('%PDF', { headers: { 'content-type': 'application/pdf' } }),
      'https://c.com/': () => html('<p>ok</p>'),
    }
    fetchMock.mockImplementation(async (url: URL) => pages[String(url)]!())
    const result = await readPagesDirect({ urls: ['https://a.com', 'https://b.com', 'https://c.com'] }, publicDns)
    expect(result.ok && result.data.map((page) => page.erro ?? page.texto)).toEqual(['Página grande demais', 'A página não é HTML nem texto', 'ok'])
  })

  it('endereços bloqueados por faixa', () => {
    for (const ip of ['10.1.2.3', '172.20.0.1', '192.168.1.1', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '224.0.0.1']) expect(isBlockedAddress(ip)).toBe(true)
    for (const ip of ['8.8.8.8', '2606:4700::1111']) expect(isBlockedAddress(ip)).toBe(false)
    expect(htmlToText('<p>a&#233;&nbsp;b</p>').texto).toBe('aé b')
  })
})
