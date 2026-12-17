import Link from "next/link";
import { KIND_LABEL, type Experiment, type ExperimentKind } from "@/lib/archive/experiments";
import { defineText, localePath, type Locale } from "@/lib/i18n";
import { HandGlyph } from "./HandGlyph";
import styles from "./archive.module.css";

/** 섹션 순서. 바로 해 볼 수 있는 게임을 먼저 둔다 */
const GROUPS: ExperimentKind[] = ["game", "experience", "research"];

const TEXT = defineText({
  ko: {
    note: {
      game: "바로 해 볼 수 있는 놀이입니다. 기록은 랭킹에 올라갑니다.",
      experience: "점수 없이 손으로 그리고, 빚고, 둘러보는 공간입니다.",
      research: "측정 방법과 판정 기준을 함께 남기는 실험입니다.",
    } as Record<ExperimentKind, string>,
    planned: "준비 중",
    live: "지금 해 볼 수 있어요",
  },
  en: {
    note: {
      game: "Ready to play. Your records go on the leaderboard.",
      experience: "Spaces to draw, shape and explore by hand, with no score.",
      research: "Experiments that keep their measuring methods and decision rules alongside.",
    },
    planned: "Coming soon",
    live: "Try it now",
  },
});

/** Archive: 게임·체험·연구를 섹션으로 나눈 실험 목록 */
export function ArchiveIndex({ experiments, locale }: { experiments: Experiment[]; locale: Locale }) {
  const t = TEXT[locale];
  return (
    <section className={styles.archive} aria-labelledby="archive-heading">
      <h2 id="archive-heading" className={styles.archiveTitle}>
        Archive
      </h2>

      {GROUPS.map((kind) => {
        // 다듬는 중(wip)인 실험은 섹션 맨 뒤로. 나머지 순서는 목록 그대로
        const items = experiments.filter((e) => e.kind === kind).sort((a, b) => Number(!!a.wip) - Number(!!b.wip));
        if (items.length === 0) return null;
        const headingId = `archive-${kind}`;
        return (
          <section key={kind} className={styles.group} aria-labelledby={headingId}>
            <div className={styles.groupHead}>
              <h3 id={headingId} className={styles.groupTitle}>
                {KIND_LABEL[kind]}
                <span className={styles.groupCount}>{items.length}</span>
              </h3>
              <p className={styles.groupNote}>{t.note[kind]}</p>
            </div>

            <ul className={styles.plates}>
              {items.map((e) => (
                <li key={e.slug} className={styles.plateCell}>
                  {e.status === "live" ? (
                    <Link href={localePath(locale, `/lab/${e.slug}`)} className={styles.plate}>
                      <PlateContent experiment={e} locale={locale} />
                    </Link>
                  ) : (
                    <div className={styles.plate} data-planned="">
                      <PlateContent experiment={e} locale={locale} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </section>
  );
}

function PlateContent({ experiment: e, locale }: { experiment: Experiment; locale: Locale }) {
  const t = TEXT[locale];
  const live = e.status === "live";
  return (
    <>
      <div className={styles.plateFigure}>
        <HandGlyph glyph={e.glyph} className={styles.plateGlyph} />
      </div>
      <div className={styles.plateMeta}>
        <span className={styles.plateNo}>{e.no}</span>
      </div>
      <h4 className={styles.plateTitle}>{e.title}</h4>
      <p className={styles.plateSummary}>{e.summary}</p>
      <p className={styles.plateState} data-live={(live && !e.wip) || undefined} data-wip={(live && e.wip) || undefined}>
        {!live ? t.planned : (e.wip ?? t.live)}
      </p>
    </>
  );
}
