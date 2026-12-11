import { getTranslations } from 'next-intl/server';
import { ProofLink } from '@/components/ProofLink/ProofLink';
import {
  hintTarget,
  proofTargets,
  proofUrl,
  PULL_REQUEST,
  pullRequestUrl,
  type ProofTargetId,
} from '@/lib/proof-links';
import styles from './HowIWork.module.css';

type Point = {
  key: 'pullRequest' | 'gates' | 'records';
  numeral: 'i' | 'ii' | 'iii';
  target: 'pullRequest' | ProofTargetId;
};

// The life of one change: opened as a pull request, checked by the pipeline,
// recorded as a design record. A fixed tuple of three, so a fourth entry, or a
// point with no target, fails the type check and no point renders without a
// link. The order is the same in both locales. The wording of the points and
// the pull request they open are provisional, so each point carries the
// placeholder marker until the owner signs them off.
const points = [
  { key: 'pullRequest', numeral: 'i', target: 'pullRequest' },
  { key: 'gates', numeral: 'ii', target: 'ciPipeline' },
  { key: 'records', numeral: 'iii', target: 'designRecords' },
] as const satisfies readonly [Point, Point, Point];

export async function HowIWork() {
  const [t, p] = await Promise.all([
    getTranslations('HowIWork'),
    getTranslations('Proof'),
  ]);

  return (
    <ol className={styles.points} role="list">
      {points.map(({ key, numeral, target }) => {
        const href =
          target === 'pullRequest' ? pullRequestUrl() : proofUrl(target);
        const where =
          target === 'pullRequest'
            ? p('where', {
                target: 'pullRequest',
                number: PULL_REQUEST.number,
              })
            : p('where', { target: hintTarget(proofTargets[target].repo) });

        return (
          <li
            key={key}
            className={styles.point}
            data-entrance-item
            data-placeholder=""
          >
            <span className={styles.step} aria-hidden="true">
              {numeral}
            </span>
            <p className={styles.pointTitle}>
              <ProofLink href={href} hint={`${where} ${p('newTab')}`}>
                {t(`points.${key}.title`)}
              </ProofLink>
            </p>
            <p className={styles.pointText}>{t(`points.${key}.text`)}</p>
          </li>
        );
      })}
    </ol>
  );
}
