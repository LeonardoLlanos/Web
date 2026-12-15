import type { MemberUser } from '../types/portal';

const esCollator = new Intl.Collator('es', { sensitivity: 'base' });

export function calculateExactAge(birthDateIso?: string, referenceDate = new Date()): number | null {
  if (!birthDateIso) return null;
  const m = birthDateIso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  const refY = referenceDate.getFullYear();
  const refM = referenceDate.getMonth() + 1;
  const refD = referenceDate.getDate();
  let age = refY - year;
  if (refM < month || (refM === month && refD < day)) {
    age -= 1;
  }
  return age;
}

export function isMemberActive(member: MemberUser): boolean {
  return member.activityState ? member.activityState === 'activo' : member.status === 'activo';
}

export function deduplicateAndSortMembers(list: MemberUser[]): MemberUser[] {
  const seen = new Map<string, MemberUser>();
  for (const m of list) {
    if (m.isUnverifiedRecord) continue;
    const key = m.demolayCard ? `card:${m.demolayCard.trim().toUpperCase()}` : `uid:${m.uid}`;
    if (!seen.has(key)) {
      seen.set(key, m);
    }
  }
  return Array.from(seen.values()).sort((a, b) => esCollator.compare(a.displayName, b.displayName));
}

export function getChapterActiveBrothers(members: MemberUser[], chapterId: string): MemberUser[] {
  return deduplicateAndSortMembers(
    members.filter(
      (m) =>
        !m.isUnverifiedRecord &&
        m.activeChapterId === chapterId &&
        m.directoryKind === 'hermano' &&
        isMemberActive(m)
    )
  );
}

export function getChapterAdvisors(members: MemberUser[], chapterId: string): MemberUser[] {
  return deduplicateAndSortMembers(
    members.filter(
      (m) => !m.isUnverifiedRecord && m.activeChapterId === chapterId && m.directoryKind === 'consejo'
    )
  );
}

export function getChapterMembersGrouped(members: MemberUser[], chapterId: string) {
  const chapterOnly = members.filter((m) => !m.isUnverifiedRecord && m.activeChapterId === chapterId);
  const activeBrothers = deduplicateAndSortMembers(
    chapterOnly.filter((m) => m.directoryKind === 'hermano' && isMemberActive(m))
  );
  const advisors = deduplicateAndSortMembers(
    chapterOnly.filter((m) => m.directoryKind === 'consejo')
  );
  const historical = deduplicateAndSortMembers(
    chapterOnly.filter((m) => m.directoryKind === 'hermano' && !isMemberActive(m))
  );
  return { activeBrothers, advisors, historical };
}

/**
 * Divide un nombre completo hispano (ej. "Luis Fernando Rojas Quiroga") en
 * { nombres, apellidoPaterno, apellidoMaterno } respetando partículas comunes ("de", "del", "la", "los", "las").
 */
export function splitFullNameSpanish(fullName: string): {
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
} {
  const rawTokens = fullName.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
  if (rawTokens.length === 0) {
    return { nombres: '', apellidoPaterno: '', apellidoMaterno: '' };
  }
  if (rawTokens.length === 1) {
    return { nombres: rawTokens[0], apellidoPaterno: '', apellidoMaterno: '' };
  }
  if (rawTokens.length === 2) {
    return { nombres: rawTokens[0], apellidoPaterno: rawTokens[1], apellidoMaterno: '' };
  }

  const particles = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'san', 'santa', 'mc', 'mac']);
  const groups: string[] = [];
  let i = 0;
  while (i < rawTokens.length) {
    let chunk = rawTokens[i];
    while (
      i + 1 < rawTokens.length &&
      particles.has(rawTokens[i].toLowerCase())
    ) {
      i += 1;
      chunk += ' ' + rawTokens[i];
    }
    groups.push(chunk);
    i += 1;
  }

  if (groups.length === 1) {
    return { nombres: groups[0], apellidoPaterno: '', apellidoMaterno: '' };
  }
  if (groups.length === 2) {
    return { nombres: groups[0], apellidoPaterno: groups[1], apellidoMaterno: '' };
  }
  const apellidoMaterno = groups[groups.length - 1];
  const apellidoPaterno = groups[groups.length - 2];
  const nombres = groups.slice(0, groups.length - 2).join(' ');
  return { nombres, apellidoPaterno, apellidoMaterno };
}
