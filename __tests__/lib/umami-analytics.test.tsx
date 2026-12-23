/** @vitest-environment happy-dom */
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/lib/api'
import { UmamiAnalytics } from '@/lib/analytics/UmamiAnalytics'
import { UMAMI_WEBSITE_ID } from '@/lib/analytics/umami'

vi.mock('next/navigation', () => ({ usePathname: () => window.location.pathname }))
vi.mock('next/script', () => ({ default: ({ onReady }: { onReady: () => void }) => <button onClick={onReady}>Script pronto</button> }))

afterEach(() => {
    cleanup()
    delete window.umami
    document.title = ''
})

describe('UmamiAnalytics', () => {
    it('não carrega o script fora do domínio de produção', () => {
        window.happyDOM.setURL('https://preview.zaturno.com.br/')
        render(<UmamiAnalytics />)
        expect(screen.queryByRole('button')).toBeNull()
    })

    it('envia uma visualização por navegação e só eventos confirmados, sem propriedades herdadas', async () => {
        window.happyDOM.setURL('https://zaturno.com.br/sign-up?token=particular')
        const track = vi.fn()
        window.umami = { track }
        document.title = 'Nome de cliente'
        const view = render(<UmamiAnalytics />)
        expect(track).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('button'))
        const common = { website: UMAMI_WEBSITE_ID, hostname: 'zaturno.com.br' }
        expect(track).toHaveBeenCalledWith({ ...common, url: '/sign-up' })
        window.happyDOM.setURL('https://zaturno.com.br/acme/funil/lead123?q=nome#segredo')
        view.rerender(<UmamiAnalytics />)
        window.happyDOM.setURL('https://zaturno.com.br/acme/funil/lead123?q=email')
        view.rerender(<UmamiAnalytics />)
        expect(track).toHaveBeenCalledTimes(2)
        expect(track).toHaveBeenLastCalledWith({ ...common, url: '/crm/funil/detalhe' })

        const post = (url: string, success: boolean) => api.post(url, { nome: 'Ana' }, {
            adapter: async (config) => ({ config, status: 201, statusText: '', headers: {}, data: { success, data: { id: 'secreto' } } }),
        })
        await post('/acme/leads', false)
        await post('/acme/leads/export', true)
        await post('/acme/leads/lead123/proposals?token=segredo', true)
        expect(track).toHaveBeenCalledTimes(3)
        expect(track).toHaveBeenLastCalledWith({ ...common, name: 'proposal_issue', url: '/crm/funil/detalhe' })
        track.mockRejectedValueOnce(new Error('coletor indisponível'))
        await expect(post('/acme/leads', true)).resolves.toMatchObject({ status: 201 })
        view.unmount()
        await post('/acme/leads', true)
        expect(track).toHaveBeenCalledTimes(4)
    })
})
