import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ExperimentShell } from "@/components/lab/ExperimentShell";
import { getExperiment, liveExperiments } from "@/lib/archive/experiments";
import { languageAlternates, type Locale } from "@/lib/i18n";

/**
 * 실험 페이지 공용 조각. ko/lab/[slug]/page.tsx 와 en/lab/[slug]/page.tsx 가 언어만 바꿔 쓴다.
 * (ensureStatic 같은 세그먼트 설정은 Next 가 파일에서 직접 읽으므로 각 page 파일에 둔다)
 */

export function labStaticParams() {
  return liveExperiments.map((e) => ({ slug: e.slug }));
}

export function labMetadata(slug: string, locale: Locale): Metadata {
  const experiment = getExperiment(slug, locale);
  if (!experiment) return {};
  return {
    title: experiment.title,
    description: experiment.summary,
    alternates: languageAlternates(`/lab/${slug}`, locale),
  };
}

export function LabPage({ slug, locale }: { slug: string; locale: Locale }) {
  const experiment = getExperiment(slug, locale);
  // 준비 중인 실험은 목록에만 보이고 열 수 없다
  if (!experiment || experiment.status !== "live") notFound();
  return <ExperimentShell experiment={experiment} />;
}
