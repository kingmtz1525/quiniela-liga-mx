// Nombres únicos por quiniela (Cesar, 2026-12-25): ningún nombre se
// puede registrar dos veces en la misma quiniela, para que no haya
// fallas ni confusiones. La comparación ignora mayúsculas, acentos y
// espacios de más: "Cesar", "CÉSAR" y " cesar " son el mismo nombre.

export const NAME_TAKEN_MESSAGE =
  'Ese nombre ya está registrado en esta quiniela. Usa otro nombre que no esté registrado, por ejemplo agregando tu apellido o un apodo.'

/** Forma comparable de un nombre: minúsculas, sin acentos, espacios simples. */
export function normalizeParticipantName(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

/** ¿El nombre ya lo usa otro participante de la quiniela? */
export function isNameTaken(name: string, existingNames: string[]): boolean {
  const target = normalizeParticipantName(name)
  if (!target) return false
  return existingNames.some((existing) => normalizeParticipantName(existing) === target)
}
