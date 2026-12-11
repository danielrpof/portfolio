import { getTranslations } from 'next-intl/server';
import { ProofLink } from '@/components/ProofLink/ProofLink';
import { hintTarget, proofTargets, proofUrl } from '@/lib/proof-links';
import { skillGroups } from '@/lib/skills';
import styles from './Skills.module.css';

// Four groups of credits. Each item is one link to the code that shows it, so
// the whole list is evidence, not a claim. Tool names are never translated;
// only the concept labels are messages.
export async function Skills() {
  const [t, p] = await Promise.all([
    getTranslations('Skills'),
    getTranslations('Proof'),
  ]);

  return (
    <div className={styles.credits}>
      {skillGroups.map(({ key, items }) => (
        <div key={key} className={styles.group} data-entrance-item>
          <h3 className={styles.heading}>{t(`groups.${key}`)}</h3>
          <ul className={styles.skillList}>
            {items.map((item) => (
              <li key={item.id}>
                <ProofLink
                  href={proofUrl(item.id)}
                  hint={`${p('where', {
                    target: hintTarget(proofTargets[item.id].repo),
                  })} ${p('newTab')}`}
                >
                  {'messageKey' in item ? (
                    t(`items.${item.messageKey}`)
                  ) : (
                    <span translate="no">{item.label}</span>
                  )}
                </ProofLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
