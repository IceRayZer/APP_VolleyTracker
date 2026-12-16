import type { ReactNode } from 'react';
import { ROADMAP } from '../app/roadmap';
import { Card, Chip, Eyebrow } from './ui';

/** Ce qui arrivera dans cet onglet, et à quelle étape du plan. */
export function ComingSoon({
  step,
  title,
  children,
  preview,
}: {
  step: number;
  title: string;
  children: ReactNode;
  preview?: ReactNode;
}) {
  const s = ROADMAP.find((r) => r.n === step);
  return (
    <>
      <Card tone="raised">
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="accent">Étape {step} sur 13</Chip>
          {s ? <span className="text-xs text-muted">{s.title}</span> : null}
        </div>
        <h2 className="m-0 font-display text-[19px] font-semibold">{title}</h2>
        <div className="flex flex-col gap-2 text-[15px] leading-relaxed text-soft">{children}</div>
      </Card>
      {preview ? (
        <div className="flex flex-col gap-2">
          <Eyebrow>Ce que tu pourras faire ici</Eyebrow>
          {preview}
        </div>
      ) : null}
    </>
  );
}

export function PreviewList({ items }: { items: string[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {items.map((it) => (
        <li key={it} className="rounded-xl border border-line bg-surface px-4 py-3 text-[15px] leading-snug text-soft">
          {it}
        </li>
      ))}
    </ul>
  );
}
