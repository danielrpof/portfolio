import { getTranslations } from 'next-intl/server';
import { ProofLink } from '@/components/ProofLink/ProofLink';
import { repoUrl, type ProofRepo } from '@/lib/proof-links';
import styles from './OtherProjects.module.css';

type Project = {
  name: string;
  repo: ProofRepo;
  descriptionKey: 'runner.description';
  // A plain string is a tool name and is never translated; a key is a message.
  tags: readonly (string | { key: 'runner.tagRest' | 'runner.tagAuth' })[];
};

// An array, so a second card is a data change and the grid needs no edit.
const projects = [
  {
    name: 'go-automation-runner',
    repo: 'go-automation-runner',
    descriptionKey: 'runner.description',
    tags: [
      'Go',
      'Docker',
      { key: 'runner.tagRest' },
      { key: 'runner.tagAuth' },
    ],
  },
] as const satisfies readonly Project[];

export async function OtherProjects() {
  const [t, d, p] = await Promise.all([
    getTranslations('OtherProjects'),
    getTranslations('DropTracker'),
    getTranslations('Proof'),
  ]);

  return (
    <ul className={styles.projects}>
      {projects.map(({ name, repo, descriptionKey, tags }) => (
        <li key={name} className={styles.project} data-entrance-item>
          <h3 className={styles.name} translate="no">
            {name}
          </h3>
          <p className={styles.description}>{t(descriptionKey)}</p>
          <ul className={styles.tags} aria-label={d('tagsLabel')}>
            {tags.map((tag) =>
              typeof tag === 'string' ? (
                <li key={tag} translate="no">
                  {tag}
                </li>
              ) : (
                <li key={tag.key}>{t(tag.key)}</li>
              ),
            )}
          </ul>
          <div className={styles.repo}>
            <ProofLink
              href={repoUrl(repo)}
              hint={`${p('repoAt', { repo: name })} ${p('newTab')}`}
            >
              {t('repo')}
            </ProofLink>
          </div>
        </li>
      ))}
    </ul>
  );
}
