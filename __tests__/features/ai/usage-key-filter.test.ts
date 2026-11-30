import { describe, expect, it } from 'vitest'
import { isUsageKeyValue, resolveUsageKey, usageKeyMatch, usageKeyOptions } from '@/features/ai/usage-key-filter'
import { newApiKeyId } from '@/lib/integrations/key-ring'
import { AI_API_KEY_PROVIDER_IDS, isAiApiKeyProviderId } from '@/features/ai/api-keys'
import { AI_PROVIDER_IDS } from '@/lib/ai/providers'

describe('provedores com chaveiro', () => {
  it('ZC-75: são os provedores por API key do módulo /ia e os customizados; o OpenCode de sessão fica fora', () => {
    for (const id of AI_PROVIDER_IDS.filter((id) => id !== 'opencode')) expect(isAiApiKeyProviderId(id), id).toBe(true)
    expect([...AI_API_KEY_PROVIDER_IDS].sort()).toEqual(AI_PROVIDER_IDS.filter((id) => id !== 'opencode').sort())
    expect(isAiApiKeyProviderId('opencode')).toBe(false)
    expect(isAiApiKeyProviderId('custom-meu-llm')).toBe(true)
  })
})

const key = (id: string, name: string, active = false) => ({ id, name, active, createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z' })
const KEYS = [key('key_aaaaaaaaaaaaaaaaaa', 'Principal', true), key('key_bbbbbbbbbbbbbbbbbb', 'Reserva')]

describe('filtro por chave de API do consumo', () => {
  it('opções na ordem: Todas → chaves (a em uso marcada) → sem chave identificada → removidas', () => {
    expect(usageKeyOptions(KEYS).map((option) => option.label)).toEqual(['Todas as chaves', 'Principal (em uso)', 'Reserva', 'Sem chave identificada (histórico)', 'Chaves removidas'])
  })

  it('várias chaves em uso: cada uma ganha a marca "(em uso)" e continua filtrável separadamente', () => {
    const both = [key('key_aaaaaaaaaaaaaaaaaa', 'Principal', true), key('key_bbbbbbbbbbbbbbbbbb', 'Reserva', true)]
    expect(usageKeyOptions(both).slice(1, 3)).toEqual([
      { value: 'key_aaaaaaaaaaaaaaaaaa', label: 'Principal (em uso)' },
      { value: 'key_bbbbbbbbbbbbbbbbbb', label: 'Reserva (em uso)' },
    ])
    expect(usageKeyMatch('key_bbbbbbbbbbbbbbbbbb', both.map((item) => item.id))).toEqual({ apiKeyId: 'key_bbbbbbbbbbbbbbbbbb' })
  })

  it('id inexistente ou lixo na URL volta para "Todas"', () => {
    expect(resolveUsageKey('key_cccccccccccccccccc', KEYS)).toBe('all')
    expect(resolveUsageKey('<script>', KEYS)).toBe('all')
    expect(resolveUsageKey(null, KEYS)).toBe('all')
    expect(resolveUsageKey('key_bbbbbbbbbbbbbbbbbb', KEYS)).toBe('key_bbbbbbbbbbbbbbbbbb')
    expect(resolveUsageKey('removed', KEYS)).toBe('removed')
  })

  it('o padrão aceito casa com os ids gerados pelo chaveiro', () => {
    expect(isUsageKeyValue(newApiKeyId())).toBe(true)
    expect(isUsageKeyValue('key_')).toBe(false)
  })

  it('cada valor vira o $match certo', () => {
    expect(usageKeyMatch('all', ['k'])).toEqual({})
    expect(usageKeyMatch(undefined, ['k'])).toEqual({})
    expect(usageKeyMatch('none', ['k'])).toEqual({ apiKeyId: null })
    expect(usageKeyMatch('removed', ['k1', 'k2'])).toEqual({ apiKeyId: { $nin: [null, 'k1', 'k2'] } })
    expect(usageKeyMatch('key_aaaaaaaaaaaaaaaaaa', [])).toEqual({ apiKeyId: 'key_aaaaaaaaaaaaaaaaaa' })
  })
})
