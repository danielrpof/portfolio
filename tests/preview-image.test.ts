// @vitest-environment node
import { isValidElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { PALETTE } from '../src/lib/palette';
import {
  PREVIEW_BOXES,
  PREVIEW_RINGS,
  PREVIEW_SIZE,
  previewLayout,
} from '../src/lib/preview-image';

type Node = {
  type: unknown;
  props: { children?: ReactNode; style?: Record<string, unknown> } & Record<
    string,
    unknown
  >;
};

// Walks the element tree and calls `visit` for every element, in order.
function walk(node: ReactNode, visit: (element: Node) => void): void {
  if (Array.isArray(node)) {
    node.forEach((child) => walk(child, visit));
    return;
  }
  if (!isValidElement(node)) return;
  const element = node as unknown as Node;
  visit(element);
  walk(element.props.children, visit);
}

function textNodes(tree: ReactNode): string[] {
  const found: string[] = [];
  const collect = (node: ReactNode) => {
    if (Array.isArray(node)) node.forEach(collect);
    else if (typeof node === 'string' || typeof node === 'number')
      found.push(String(node));
    else if (isValidElement(node))
      collect((node as unknown as Node).props.children);
  };
  collect(tree);
  return found;
}

function elements(tree: ReactNode, type: string): Node[] {
  const found: Node[] = [];
  walk(tree, (element) => {
    if (element.type === type) found.push(element);
  });
  return found;
}

const FLAGS = { rings: false, sheen: true };

describe('previewLayout text', () => {
  it('draws the name words, headline and tag as its only text', () => {
    const tree = previewLayout(
      { name: 'Ana María Pérez', headline: 'H', tag: 'T' },
      FLAGS,
    );
    expect(textNodes(tree)).toEqual(['Ana', 'María', 'Pérez', 'H', 'T']);
  });

  it.each([
    ['one word', 'Solo'],
    ['two words', 'Ana Pérez'],
    ['a decomposed accent', 'María Lopez'],
  ])('draws only the sentinel strings for a name with %s', (_label, name) => {
    const sentinels = { name, headline: 'SENTINEL-HEAD', tag: 'SENTINEL-TAG' };
    const expectedWords = name.normalize('NFC').split(/\s+/);
    for (const options of [
      { rings: true, sheen: true },
      { rings: false, sheen: false },
    ]) {
      expect(textNodes(previewLayout(sentinels, options))).toEqual([
        ...expectedWords,
        'SENTINEL-HEAD',
        'SENTINEL-TAG',
      ]);
    }
  });

  it('puts each name word in its own box, one line apart', () => {
    const tree = previewLayout(
      { name: 'Ana Pérez', headline: 'H', tag: 'T' },
      FLAGS,
    );
    const boxes = elements(tree, 'div').filter((box) =>
      ['Ana', 'Pérez'].includes(String(box.props.children)),
    );
    expect(boxes).toHaveLength(2);
    expect(boxes.map((box) => box.props.style?.top)).toEqual([
      PREVIEW_BOXES.name.y,
      PREVIEW_BOXES.name.y + PREVIEW_BOXES.name.lineHeight,
    ]);
  });

  it('uses the layout boxes for the headline and the tag', () => {
    const tree = previewLayout(
      { name: 'Ana Pérez', headline: 'HEAD', tag: 'TAG' },
      FLAGS,
    );
    const byText = (text: string) =>
      elements(tree, 'div').find((box) => box.props.children === text)?.props
        .style;
    expect(byText('HEAD')).toMatchObject({
      left: PREVIEW_BOXES.headline.x,
      top: PREVIEW_BOXES.headline.y,
      width: PREVIEW_BOXES.headline.w,
      fontSize: 40,
      color: PALETTE.head,
    });
    expect(byText('TAG')).toMatchObject({
      left: PREVIEW_BOXES.tag.x,
      top: PREVIEW_BOXES.tag.y,
      fontSize: 26,
      color: PALETTE.muted,
    });
  });

  it('is a 1200 by 630 canvas on the background colour, in one font family', () => {
    const tree = previewLayout(
      { name: 'Ana Pérez', headline: 'H', tag: 'T' },
      FLAGS,
    ) as unknown as Node;
    expect(PREVIEW_SIZE).toEqual({ width: 1200, height: 630 });
    expect(tree.props.style).toMatchObject({
      width: 1200,
      height: 630,
      background: PALETTE.bg,
      display: 'flex',
    });
    const families = new Set<unknown>();
    walk(tree as unknown as ReactNode, (element) => {
      if (element.props.style?.fontFamily)
        families.add(element.props.style.fontFamily);
    });
    expect([...families]).toEqual(['Chillax']);
  });

  it('gives every div with more than one child a flex display', () => {
    const tree = previewLayout(
      { name: 'Ana Pérez', headline: 'H', tag: 'T' },
      { rings: true, sheen: true },
    );
    for (const box of elements(tree, 'div')) {
      const children = box.props.children;
      if (Array.isArray(children) && children.length > 1) {
        expect(box.props.style?.display).toBe('flex');
      }
    }
  });
});

describe('previewLayout rings', () => {
  const input = { name: 'Ana Pérez', headline: 'H', tag: 'T' };

  it('holds one svg of 20 circles from radius 164 to 848 when rings is on', () => {
    const svgs = elements(
      previewLayout(input, { rings: true, sheen: true }),
      'svg',
    );
    expect(svgs).toHaveLength(1);
    const circles = elements(svgs[0] as unknown as ReactNode, 'circle');
    expect(circles).toHaveLength(20);
    const radii = circles.map((circle) => Number(circle.props.r));
    expect(radii[0]).toBe(164);
    expect(radii[1]).toBe(200);
    expect(radii.at(-1)).toBe(848);
    expect(PREVIEW_RINGS.count).toBe(20);
    for (const circle of circles) {
      expect(circle.props).toMatchObject({
        cx: 1104,
        cy: 100,
        fill: 'none',
        stroke: PALETTE.line,
        strokeWidth: 2,
      });
    }
  });

  it('fades each ring a little more than the one inside it', () => {
    const circles = elements(
      previewLayout(input, { rings: true, sheen: true }),
      'circle',
    );
    const opacities = circles.map((circle) =>
      Number(circle.props.strokeOpacity),
    );
    expect(opacities[0]).toBe(1);
    expect(opacities[19]).toBeCloseTo(1 - 0.035 * 19, 10);
    expect([...opacities].sort((a, b) => b - a)).toEqual(opacities);
  });

  it('holds no svg when rings is off', () => {
    expect(
      elements(previewLayout(input, { rings: false, sheen: true }), 'svg'),
    ).toHaveLength(0);
  });
});

describe('previewLayout sheen', () => {
  const input = { name: 'Ana Pérez', headline: 'H', tag: 'T' };
  const nameStyles = (sheen: boolean) =>
    elements(previewLayout(input, { rings: false, sheen }), 'div')
      .filter((box) => ['Ana', 'Pérez'].includes(String(box.props.children)))
      .map((box) => box.props.style ?? {});

  it('fills the name from the three palette stops, clipped to the text', () => {
    for (const style of nameStyles(true)) {
      expect(style.backgroundClip).toBe('text');
      expect(style.color).toBe('transparent');
      expect(style.backgroundImage).toBe(
        `linear-gradient(180deg, ${PALETTE.text} 0%, ${PALETTE.head} 60%, ${PALETTE.muted} 100%)`,
      );
    }
  });

  it('uses the flat head colour and no clip when sheen is off', () => {
    for (const style of nameStyles(false)) {
      expect(style.color).toBe(PALETTE.head);
      expect(style).not.toHaveProperty('backgroundClip');
      expect(style).not.toHaveProperty('backgroundImage');
    }
  });
});
