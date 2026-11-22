/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/companies/hooks/useCompanies', () => ({ useUploadCompanyLogo: () => ({ mutate: vi.fn(), isPending: false }) }))

import { CompanyLogoField } from '@/features/companies/components/CompanyLogoField'

afterEach(cleanup)

describe('campo de logo na aba Tema (#189)', () => {
  it('com logo: mostra a imagem no campo e "Trocar", como a capa', () => {
    render(<CompanyLogoField target={{ cacheId: "c1", apiBase: "/companies/c1" }} logoUrl="https://s3/logo.png" />)
    expect(screen.getByRole('img', { name: 'Logo da empresa' }).getAttribute('src')).toBe('https://s3/logo.png')
    expect(screen.getByRole('button', { name: 'Trocar' })).toBeTruthy()
  })

  it('sem logo: área para arrastar ou escolher; só leitura não oferece troca', () => {
    render(<CompanyLogoField target={{ cacheId: "c1", apiBase: "/companies/c1" }} logoUrl={null} />)
    expect(screen.getByText('Arraste o logo aqui ou clique para escolher')).toBeTruthy()
    cleanup()
    render(<CompanyLogoField target={{ cacheId: "c1", apiBase: "/companies/c1" }} logoUrl="https://s3/logo.png" disabled />)
    expect(screen.queryByRole('button', { name: 'Trocar' })).toBeNull()
  })
})
