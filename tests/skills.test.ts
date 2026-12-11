// @vitest-environment node
import { describe, expect, it } from 'vitest';
import en from '../src/messages/en.json';
import es from '../src/messages/es.json';
import { proofTargets, proofUrl } from '../src/lib/proof-links.ts';
import { skillGroups, type SkillItem } from '../src/lib/skills.ts';

const items: readonly SkillItem[] = skillGroups.flatMap(
  (group): readonly SkillItem[] => group.items,
);

describe('skill groups', () => {
  it('lists the four groups in the approved order', () => {
    expect(skillGroups.map((group) => group.key)).toEqual([
      'frontend',
      'backend',
      'data',
      'cloud',
    ]);
  });

  it('sizes the groups 4, 3, 3 and 4, with no filler in Backend', () => {
    expect(skillGroups.map((group) => group.items)).toHaveLength(4);
    expect(skillGroups.map((group) => group.items.length)).toEqual([
      4, 3, 3, 4,
    ]);
  });

  it('keeps the approved item order inside each group', () => {
    expect(skillGroups.map((group) => group.items.map((i) => i.id))).toEqual([
      ['react', 'typescript', 'css', 'vitest'],
      ['go', 'restApis', 'auth'],
      ['postgresql', 'migrations', 'sqlc'],
      ['docker', 'githubActions', 'terraform', 'azure'],
    ]);
  });

  it('points every item at a proof target, once', () => {
    const ids = items.map((item) => item.id);
    for (const id of ids) expect(proofTargets).toHaveProperty(id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(14);
  });

  it('sends CSS to the portfolio repo and every other skill to drop-tracker', () => {
    for (const { id } of items) {
      expect(proofTargets[id].repo, id).toBe(
        id === 'css' ? 'portfolio' : 'drop-tracker',
      );
    }
  });

  it('opens 14 distinct links', () => {
    const urls = items.map((item) => proofUrl(item.id));
    expect(new Set(urls).size).toBe(14);
  });

  it('gives every item exactly one of a label or a message key', () => {
    for (const item of items) {
      expect('label' in item !== 'messageKey' in item, item.id).toBe(true);
    }
  });

  it('has every concept label in both locales', () => {
    const keys = items.flatMap((item) =>
      'messageKey' in item ? [item.messageKey] : [],
    );
    expect(keys).toEqual(['restApis', 'auth', 'migrations']);
    for (const messages of [en, es]) {
      for (const key of keys) {
        expect(messages.Skills.items[key].trim(), key).not.toBe('');
      }
      for (const { key } of skillGroups) {
        expect(messages.Skills.groups[key].trim(), key).not.toBe('');
      }
    }
  });
});
