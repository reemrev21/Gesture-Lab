"use client";

import Link from "next/link";
import { useState } from "react";
import { KIND_LABEL, type Experiment, type ExperimentKind } from "@/lib/archive/experiments";
import { HandGlyph } from "./HandGlyph";
import styles from "./archive.module.css";

type Filter = "all" | ExperimentKind;

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "game", label: "게임" },
  { key: "research", label: "연구" },
];

/** Archive: 종류별로 걸러 보는 실험 목록 */
export function ArchiveIndex({ experiments }: { experiments: Experiment[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const visible = filter === "all" ? experiments : experiments.filter((e) => e.kind === filter);
  const count = (f: Filter) => (f === "all" ? experiments.length : experiments.filter((e) => e.kind === f).length);

  return (
    <section className={styles.archive} aria-labelledby="archive-heading">
      <div className={styles.archiveHead}>
        <h2 id="archive-heading" className={styles.archiveTitle}>
          Archive
        </h2>
        <div className={styles.filters} role="group" aria-label="종류로 거르기">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              className={styles.filter}
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
              <span className={styles.filterCount}>{count(f.key)}</span>
            </button>
          ))}
        </div>
      </div>

      <ul className={styles.plates}>
        {visible.map((e) => (
          <li key={e.slug} className={styles.plateCell}>
            {e.status === "live" ? (
              <Link href={`/lab/${e.slug}`} className={styles.plate}>
                <PlateContent experiment={e} />
              </Link>
            ) : (
              <div className={styles.plate} data-planned="">
                <PlateContent experiment={e} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function PlateContent({ experiment: e }: { experiment: Experiment }) {
  const live = e.status === "live";
  return (
    <>
      <div className={styles.plateFigure}>
        <HandGlyph glyph={e.glyph} className={styles.plateGlyph} />
      </div>
      <div className={styles.plateMeta}>
        <span className={styles.plateNo}>{e.no}</span>
        <span>{KIND_LABEL[e.kind]}</span>
      </div>
      <h3 className={styles.plateTitle}>{e.title}</h3>
      <p className={styles.plateSummary}>{e.summary}</p>
      <p className={styles.plateState} data-live={live || undefined}>
        {live ? "지금 해 볼 수 있어요" : "준비 중"}
      </p>
    </>
  );
}
