import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { DIRECT_READER_MAX_BYTES, htmlToText, isBlockedAddress, readPagesDirect } from '@/lib/web-search/direct/reader'

/**
 * ZC-85: leitura direta pelo servidor (reserva da leitura do motor Nativo), com proteção contra SSRF NA CONEXÃO: um
 * servidor HTTP real em 127.0.0.1 faz o papel de "rede interna" ou de "site público" conforme a regra de bloqueio do caso.
 */

const hits: string[] = []
let port = 0
const routes: Record<string, (res: http.ServerResponse) => void> = {}
const server = http.createServer((req, res) => {
  hits.push(`${req.headers.host?.split(':')[0]}${req.url}`)
  const route = routes[req.url ?? '/']
  if (route) return route(res)
  res.writeHead(404).end()
})

const html = (body: string) => (res: http.ServerResponse) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body)
/** Nomes de teste resolvem para o servidor local; `bloqueado` decide se 127.0.0.1 conta como rede interna no caso. */
const resolveTo = (address: string) => async () => [address]
const allowLoopback = () => false

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  port = (server.address() as AddressInfo).port
})
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))
beforeEach(() => {
  hits.length = 0
  for (const key of Object.keys(routes)) delete routes[key]
})

describe('leitura direta de páginas', () => {
  it('HTML vira texto com o título, sem script e estilo', async () => {
    routes['/contato'] = html('<html><head><title>Loja &amp; Cia</title><style>p{}</style></head><body><script>alert(1)</script><h1>Contato</h1><p>WhatsApp: (11) 99999-0000</p></body></html>')
    const result = await readPagesDirect({ urls: [`http://loja.test:${port}/contato`] }, { resolve: resolveTo('127.0.0.1'), isBlocked: allowLoopback })
    expect(result).toMatchObject({ ok: true, data: [{ url: `http://loja.test:${port}/contato`, titulo: 'Loja & Cia', texto: 'Contato\nWhatsApp: (11) 99999-0000' }] })
  })

  it('nome que resolve para a rede interna não chega a conectar (a checagem é a da própria conexão)', async () => {
    routes['/admin'] = html('<p>segredo</p>')
    const result = await readPagesDirect({ urls: [`http://parece-publico.test:${port}/admin`] }, { resolve: resolveTo('127.0.0.1') })
    expect(result.ok).toBe(false)
    expect(hits).toEqual([])
  })

  it('uma única resolução por conexão: a conexão vai ao endereço validado, mesmo que o DNS mude depois', async () => {
    routes['/'] = html('<p>público</p>')
    const answers = ['127.0.0.1', '10.0.0.5']
    let calls = 0
    const rebinding = async () => [answers[Math.min(calls++, 1)]!]
    // Regra do caso: só o 10.0.0.5 é "interno"; o 127.0.0.1 faz o papel do endereço público validado.
    const result = await readPagesDirect({ urls: [`http://rebind.test:${port}/`] }, { resolve: rebinding, isBlocked: (address) => address === '10.0.0.5' })
    expect(result).toMatchObject({ ok: true, data: [{ texto: 'público' }] })
    expect(calls).toBe(1)
    expect(hits).toEqual(['rebind.test/'])
  })

  it('redirecionamento para a rede interna é recusado na nova conexão, sem abrir o destino', async () => {
    routes['/x'] = (res) => res.writeHead(302, { location: `http://interno.test:${port}/segredo` }).end()
    routes['/segredo'] = html('<p>segredo</p>')
    // O destino interno resolve para um endereço bloqueado; se a conexão fosse feita, nem chegaria a este servidor.
    const resolved: string[] = []
    const resolve = async (hostname: string) => {
      resolved.push(hostname)
      return [hostname === 'interno.test' ? '127.0.0.9' : '127.0.0.1']
    }
    const result = await readPagesDirect({ urls: [`http://encurtador.test:${port}/x`] }, { resolve, isBlocked: (address) => address === '127.0.0.9' })
    expect(result).toMatchObject({ ok: false })
    expect(resolved).toEqual(['encurtador.test', 'interno.test'])
    expect(hits).toEqual(['encurtador.test/x'])
  })

  it('recusa IP interno literal, metadados, nomes internos e esquema fora de http, sem conectar', async () => {
    const result = await readPagesDirect({ urls: [`http://127.0.0.1:${port}/admin`, 'http://169.254.169.254/latest', 'file:///etc/passwd', 'http://intranet.local/'] }, { resolve: resolveTo('8.8.8.8') })
    expect(result.ok).toBe(false)
    expect(hits).toEqual([])
  })

  it('página grande demais ou que não é HTML vira erro da página', async () => {
    routes['/a'] = html('a'.repeat(DIRECT_READER_MAX_BYTES + 10))
    routes['/b'] = (res) => res.writeHead(200, { 'content-type': 'application/pdf' }).end('%PDF')
    routes['/c'] = html('<p>ok</p>')
    const urls = ['/a', '/b', '/c'].map((path) => `http://site.test:${port}${path}`)
    const result = await readPagesDirect({ urls }, { resolve: resolveTo('127.0.0.1'), isBlocked: allowLoopback })
    expect(result.ok && result.data.map((page) => page.erro ?? page.texto)).toEqual(['Página grande demais', 'A página não é HTML nem texto', 'ok'])
  })

  it('endereços bloqueados por faixa', () => {
    for (const ip of ['10.1.2.3', '172.20.0.1', '192.168.1.1', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '224.0.0.1']) expect(isBlockedAddress(ip)).toBe(true)
    for (const ip of ['8.8.8.8', '2606:4700::1111']) expect(isBlockedAddress(ip)).toBe(false)
    expect(htmlToText('<p>a&#233;&nbsp;b</p>').texto).toBe('aé b')
  })
})
