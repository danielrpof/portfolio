import { getImageProps } from 'next/image';
import { demoMedia } from '@/lib/demo-media';
import { DemoVideo } from './DemoVideo';
import styles from './DemoMedia.module.css';

// The demo recording, its poster and its text description are one unit shared
// by every page that shows the demo. While the recording is a stand-in, the
// video and the description carry the placeholder marker.

// The poster is optimised at a size Next already generates. The first
// candidate of the source set is the 1x URL; the plain src is the 2x one.
export function demoPosterSrc(): string {
  const { props } = getImageProps({
    src: demoMedia.poster.src,
    width: demoMedia.poster.width,
    height: demoMedia.poster.height,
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
        sources={demoMedia.sources}
        posterSrc={demoPosterSrc()}
        title={title}
        label={label}
        errorText={errorText}
        placeholder={demoMedia.placeholder}
      />
      <details
        className={styles.description}
        data-placeholder={demoMedia.placeholder ? '' : undefined}
      >
        <summary>{summary}</summary>
        <p>{description}</p>
      </details>
    </>
  );
}
