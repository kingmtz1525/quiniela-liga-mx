import { describe, expect, it } from 'vitest'
import { isNameTaken, normalizeParticipantName } from './names'

describe('normalizeParticipantName', () => {
  it('ignora mayúsculas, acentos y espacios de más', () => {
    expect(normalizeParticipantName('  CÉSAR  ')).toBe('cesar')
    expect(normalizeParticipantName('Juan   Pablo')).toBe('juan pablo')
    expect(normalizeParticipantName('María José')).toBe('maria jose')
  })
})

describe('isNameTaken', () => {
  const existing = ['CÉSAR', 'Gildardo', 'Raul alterado']

  it('detecta el mismo nombre con otra capitalización o acento', () => {
    expect(isNameTaken('Cesar', existing)).toBe(true)
    expect(isNameTaken('cesar', existing)).toBe(true)
    expect(isNameTaken(' GILDARDO ', existing)).toBe(true)
    expect(isNameTaken('Raúl alterado', existing)).toBe(true)
  })

  it('deja pasar nombres distintos', () => {
    expect(isNameTaken('Cesar Mtz', existing)).toBe(false)
    expect(isNameTaken('Raul', existing)).toBe(false)
    expect(isNameTaken('', existing)).toBe(false)
  })
})
