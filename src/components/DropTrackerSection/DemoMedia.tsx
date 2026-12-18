import { getImageProps } from 'next/image';
import { DemoVideo } from './DemoVideo';
import styles from './DemoMedia.module.css';

// The demo recording, its poster and its text description are one unit shared
// by every page that shows the demo. While the recording is a stand-in, the
// video and the description carry the placeholder marker.

// The poster is optimised at a size Next already generates. The first
// candidate of the source set is the 1x URL; the plain src is the 2x one.
export function demoPosterSrc(): string {
  const { props } = getImageProps({
    src: '/placeholders/poster.png',
    width: 1200,
    height: 675,
    quality: 75,
    alt: '',
  });
  return (props.srcSet ?? props.src).split(',')[0].trim().split(' ')[0];
}

export function DemoMedia({
  title,
  label,
  errorText,
  summary,
  description,
}: {
  title: string;
  label: string;
  errorText: string;
  summary: string;
  description: string;
}) {
  return (
    <>
      <DemoVideo
        src="/placeholders/demo.webm"
        posterSrc={demoPosterSrc()}
        title={title}
        label={label}
        errorText={errorText}
        placeholder
      />
      <details className={styles.description} data-placeholder="">
        <summary>{summary}</summary>
        <p>{description}</p>
      </details>
    </>
  );
}
