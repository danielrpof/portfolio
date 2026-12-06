import { getTranslations } from 'next-intl/server';
import { sections } from '@/lib/sections';
import { NowViewingBarClient } from './NowViewingBarClient';

// The floating "Now viewing" bar. All text is resolved here and passed down as
// props, so the client island needs no message namespace of its own. The name
// is composed from the same pieces the UI shows, so it always matches them.
export async function NowViewingBar() {
  const t = await getTranslations('NowViewing');
  const s = await getTranslations('Sections');
  const total = sections.length;

  const items = sections.map(({ id, key }, i) => {
    const title = s(`${key}.title`);
    const values = { current: i + 1, total };
    return {
      id,
      title,
      number: i + 1,
      count: t('count', values),
      name:
        t('prefix') +
        t('afterPrefix') +
        title +
        t('afterName') +
        t('position', values),
    };
  });

  return (
    <NowViewingBarClient
      prefix={t('prefix')}
      listLabel={t('listLabel')}
      items={items}
    />
  );
}
