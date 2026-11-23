import { describe, expect, it } from 'vitest'
import {
  ASSISTANT_AVATAR_LIMITS,
  DEFAULT_ASSISTANT_AVATAR,
  assistantAvatarCircleClass,
  avatarMarkHeight,
  avatarTone,
  normalizeAssistantAvatar,
} from '@/features/assistant/avatar'
import { assistantAvatarSchema, assistantFeatureSchema, DEFAULT_ASSISTANT_FEATURE, parseAssistantAvatarJson } from '@/features/ai/schemas'

describe('avatar das respostas do assistente (ZC-32)', () => {
  it('o padrão reproduz as medidas do avatar anterior, agora com a marca', () => {
    expect(DEFAULT_ASSISTANT_AVATAR).toEqual({ size: 28, markWidth: 85, gap: 10, offsetY: 2, background: 'soft', ring: 'subtle', opacity: 100 })
    // Círculo de 28 px e marca de 15 px de altura (≈ o ícone de 16 px que existia antes).
    expect(avatarMarkHeight(DEFAULT_ASSISTANT_AVATAR)).toBe(15)
    expect(assistantAvatarCircleClass(DEFAULT_ASSISTANT_AVATAR)).toBe('bg-primary/20 ring-1 ring-primary/40')
    expect(avatarTone(DEFAULT_ASSISTANT_AVATAR)).toBe('auto')
    // Sobre a cor primária cheia, a marca usa a versão clara.
    expect(avatarTone({ background: 'strong' })).toBe('negative')
    expect(assistantAvatarCircleClass({ background: 'strong', ring: 'none' })).toBe('bg-primary')
  })

  it('a marca acompanha o tamanho escolhido e nunca fica menor que 8 px', () => {
    expect(avatarMarkHeight({ size: 64, markWidth: 100 })).toBe(40)
    expect(avatarMarkHeight({ size: 24, markWidth: 40 })).toBe(8)
  })

  it('o schema aceita o padrão e recusa valor fora da faixa, opção inexistente e campo desconhecido', () => {
    expect(assistantAvatarSchema.safeParse(DEFAULT_ASSISTANT_AVATAR).success).toBe(true)
    expect(assistantFeatureSchema.safeParse(DEFAULT_ASSISTANT_FEATURE).success).toBe(true)
    for (const change of [
      { size: ASSISTANT_AVATAR_LIMITS.size.min - 1 },
      { size: ASSISTANT_AVATAR_LIMITS.size.max + 1 },
      { markWidth: ASSISTANT_AVATAR_LIMITS.markWidth.min - 1 },
      { markWidth: ASSISTANT_AVATAR_LIMITS.markWidth.max + 1 },
      { gap: ASSISTANT_AVATAR_LIMITS.gap.max + 1 },
      { offsetY: ASSISTANT_AVATAR_LIMITS.offsetY.min - 1 },
      { opacity: ASSISTANT_AVATAR_LIMITS.opacity.min - 1 },
      { background: 'azul' },
      { ring: 'grosso' },
      { extra: 1 },
    ]) {
      expect(assistantAvatarSchema.safeParse({ ...DEFAULT_ASSISTANT_AVATAR, ...change }).success).toBe(false)
    }
  })

  it('normaliza avatar ausente, parcial ou desconhecido sem derrubar o resto da configuração', () => {
    expect(normalizeAssistantAvatar(undefined)).toEqual(DEFAULT_ASSISTANT_AVATAR)
    expect(normalizeAssistantAvatar('x')).toEqual(DEFAULT_ASSISTANT_AVATAR)
    expect(normalizeAssistantAvatar({ size: 40, background: 'surface', extra: 'ignorado' })).toEqual({ ...DEFAULT_ASSISTANT_AVATAR, size: 40, background: 'surface' })
    // Valor não numérico ou fora da faixa cai no padrão/limite, para a prévia não quebrar enquanto digita.
    expect(normalizeAssistantAvatar({ size: Number.NaN, gap: 99 })).toEqual({ ...DEFAULT_ASSISTANT_AVATAR, gap: ASSISTANT_AVATAR_LIMITS.gap.max })
  })
})

describe('importação do avatar em JSON', () => {
  it('JSON inválido e raiz que não é objeto são recusados sem alterar nada', () => {
    expect(parseAssistantAvatarJson('{ size: 28 }')).toEqual({ ok: false, errors: ['JSON inválido: confira aspas, vírgulas e chaves.'] })
    expect(parseAssistantAvatarJson('[]').ok).toBe(false)
    expect(parseAssistantAvatarJson('null').ok).toBe(false)
  })

  it('chaves ausentes assumem o padrão', () => {
    const result = parseAssistantAvatarJson('{"size": 40, "background": "surface"}')
    expect(result).toEqual({ ok: true, avatar: { ...DEFAULT_ASSISTANT_AVATAR, size: 40, background: 'surface' } })
  })

  it('campo desconhecido e valor fora da faixa listam o erro por campo', () => {
    const unknown = parseAssistantAvatarJson('{"size": 40, "foo": 1}')
    expect(unknown.ok).toBe(false)
    expect(!unknown.ok && unknown.errors.some((error) => error.startsWith('Avatar:'))).toBe(true)
    const range = parseAssistantAvatarJson('{"size": 20}')
    expect(range.ok).toBe(false)
    expect(!range.ok && range.errors).toEqual(['Tamanho do avatar: Mínimo 24'])
    const background = parseAssistantAvatarJson('{"background": "azul"}')
    expect(background.ok).toBe(false)
    expect(!background.ok && background.errors[0]).toContain('Fundo do círculo')
  })
})
