/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

/**
 * As cinco telas de memórias de agente (ZC-36): cada uma monta o universo com o escopo certo e repassa a permissão
 * (`readOnly`/`allowCreate`). O card é substituído por um registro das props.
 */

const mocks = vi.hoisted(() => ({
  cards: [] as Array<Record<string, unknown>>,
  permissions: new Set<string>(),
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/engramind/components/AgentMemoryUniverseCard', () => ({
  AgentMemoryUniverseCard: (props: Record<string, unknown>) => {
    mocks.cards.push(props)
    return <div data-testid="universe-card" />
  },
}))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => mocks.permissions.has(key) }) }))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ data: { empresas: [{ slug: 'acme', id: 'aaaaaaaaaaaaaaaaaaaaaaaa', nome: 'Acme' }] } }) }))
vi.mock('@/features/companies/hooks/useCompanies', () => ({ useCompanies: () => ({ data: [{ id: 'bbbbbbbbbbbbbbbbbbbbbbbb', nome: 'Beta' }], isLoading: false, isError: false }) }))
vi.mock('@/features/users/hooks/useUsersAdmin', () => ({ useAdminUsers: () => ({ data: [{ id: 'cccccccccccccccccccccccc', nome: 'Maria', email: 'maria@x.com' }], isLoading: false, isError: false }) }))
vi.mock('@/components/zaturno/select', () => ({
  Select: ({ id, options, onValueChange }: { id: string; options: { value: string; label: string }[]; onValueChange: (value: string) => void }) => (
    <div data-testid={id}>
      {options.map((option) => (
        <button key={option.value} type="button" onClick={() => onValueChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  ),
}))
// Aba do Agente Atendente na integração de IA.
vi.mock('@/features/ai/hooks/useAi', () => ({
  useAiFeature: () => ({ isLoading: false, isError: false, data: { settings: {} } }),
  useSaveAiFeature: () => ({ mutate: vi.fn(), isPending: false }),
  useAiProviderStatuses: () => ({ providers: [] }),
}))
vi.mock('@/features/ai/components/useFeatureForm', () => ({
  useFeatureForm: () => ({ form: { register: () => ({}), watch: () => undefined }, dirty: false, modelValue: null, setModel: vi.fn(), modelErrors: {}, errorOf: () => undefined }),
}))
vi.mock('@/features/ai/components/FeatureFormShell', () => ({ FeatureFormShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
vi.mock('@/features/ai/components/ProviderModelCard', () => ({ ProviderModelCard: () => null }))
vi.mock('@/features/ai/components/sales-agent/JevDecisionCard', () => ({ JevDecisionCard: () => null }))
vi.mock('@/features/ai/components/sales-agent/RobotCheckCard', () => ({ RobotCheckCard: () => null }))
// Configurações › Agente Atendente.
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/features/sales-agent/hooks/useSalesAgent', () => ({
  useSalesAgentSettings: () => ({ isLoading: false, isError: false, data: { config: { conhecimento: {} }, atributos: [], segmentos: [], estoque: null, ia: { available: true, reason: null } } }),
  useSalesAgentRealtime: vi.fn(),
  useKnowledgeCards: () => ({ data: { fichas: [] } }),
}))
vi.mock('@/features/layout/tabs/useTabRoute', () => ({
  useTabRoute: () => ({ active: 'memorias', go: vi.fn() }),
  useGuardedTab: () => ({ select: vi.fn(), pendingTab: null, confirmDiscard: vi.fn(), cancelDiscard: vi.fn() }),
}))
vi.mock('@/features/integrations/components/tabs/IntegrationTabs', () => ({ IntegrationTabs: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
vi.mock('@/features/sales-agent/components/settings/AgentToggleCard', () => ({ AgentToggleCard: () => null }))

import { SalesAgentFeatureTab } from '@/features/ai/components/sales-agent/SalesAgentFeatureTab'
import { SalesAgentSettingsTab } from '@/features/sales-agent/components/settings/SalesAgentSettingsTab'
import { AssistantMemoriesSection } from '@/features/assistant/components/settings/AssistantMemoriesSection'
import { ClientAgentMemories } from '@/features/sales-agent/components/memories/ClientAgentMemories'
import { ContactMemoriesSection } from '@/features/sales-agent/components/conversation/ContactMemoriesSection'

const last = () => mocks.cards.at(-1)!

beforeEach(() => {
  mocks.cards = []
  mocks.permissions = new Set()
})
afterEach(cleanup)

describe('telas com o universo do agente (ZC-36)', () => {
  it('memórias globais da integração: escopo vendedor; só leitura segue o readOnly da aba', () => {
    render(<SalesAgentFeatureTab onDirtyChange={vi.fn()} readOnly />)
    expect(last()).toMatchObject({ scopeRef: { area: 'admin', scope: { kind: 'vendedor' } }, agent: 'vendedor', readOnly: true, allowCreate: false })
    cleanup()
    render(<SalesAgentFeatureTab onDirtyChange={vi.fn()} readOnly={false} />)
    expect(last()).toMatchObject({ readOnly: false, allowCreate: true })
  })

  it('memórias da empresa: escopo da empresa do slug, com criação', () => {
    render(<SalesAgentSettingsTab />)
    expect(last()).toMatchObject({ scopeRef: { area: 'empresa', slug: 'acme', scope: { kind: 'empresa' } }, agent: 'vendedor', allowCreate: true })
    expect(last().readOnly).toBeFalsy()
  })

  it('assistente: global, empresa e pessoa escolhidas pelo nome; readOnly sem edição', () => {
    render(<AssistantMemoriesSection readOnly={false} />)
    expect(last()).toMatchObject({ scopeRef: { area: 'admin', scope: { kind: 'assistente-global' } }, agent: 'assistente', allowCreate: true, readOnly: false })
    fireEvent.click(screen.getByRole('radio', { name: 'Por empresa' }))
    fireEvent.click(screen.getByRole('button', { name: 'Beta' }))
    expect(last()).toMatchObject({ scopeRef: { area: 'admin', scope: { kind: 'assistente-empresa', companyId: 'bbbbbbbbbbbbbbbbbbbbbbbb' } } })
    fireEvent.click(screen.getByRole('radio', { name: 'Por pessoa' }))
    fireEvent.click(screen.getByRole('button', { name: 'Maria' }))
    expect(last()).toMatchObject({ scopeRef: { area: 'admin', scope: { kind: 'assistente-usuario', userId: 'cccccccccccccccccccccccc' } } })
    cleanup()
    render(<AssistantMemoriesSection readOnly />)
    expect(last()).toMatchObject({ readOnly: true, allowCreate: false })
  })

  it('ficha do cliente: escopo do cliente, some sem memórias, sem criação; edição pela permissão do contato', () => {
    render(<ClientAgentMemories clientId="dddddddddddddddddddddddd" />)
    expect(last()).toMatchObject({ scopeRef: { area: 'empresa', slug: 'acme', scope: { kind: 'cliente', clientId: 'dddddddddddddddddddddddd' } }, hideWhenEmpty: true, readOnly: true, variant: 'section' })
    expect(last().allowCreate).toBeFalsy()
    cleanup()
    mocks.permissions = new Set(['conversations.contact_memories'])
    render(<ClientAgentMemories clientId="dddddddddddddddddddddddd" />)
    expect(last()).toMatchObject({ readOnly: false })
    expect(last().allowCreate).toBeFalsy()
  })

  it('Atendimento: escopo da conversa, sem criação; edição pela permissão do contato', () => {
    render(<ContactMemoriesSection conversationId="eeeeeeeeeeeeeeeeeeeeeeee" />)
    expect(last()).toMatchObject({ scopeRef: { area: 'empresa', slug: 'acme', scope: { kind: 'conversa', conversationId: 'eeeeeeeeeeeeeeeeeeeeeeee' } }, readOnly: true, variant: 'section' })
    expect(last().allowCreate).toBeFalsy()
    expect(last().hideWhenEmpty).toBeFalsy()
    cleanup()
    mocks.permissions = new Set(['conversations.contact_memories'])
    render(<ContactMemoriesSection conversationId="eeeeeeeeeeeeeeeeeeeeeeee" />)
    expect(last()).toMatchObject({ readOnly: false })
  })
})
