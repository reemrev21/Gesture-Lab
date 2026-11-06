import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ExperimentShell } from "@/components/lab/ExperimentShell";
import { getExperiment, liveExperiments } from "@/lib/archive/experiments";

// 목록에 없는 slug 도 앱 셸을 먼저 보내지 않고 완성된 결과를 기다리게 한다.
// 그래야 notFound() 가 응답 헤더보다 먼저 결정돼 HTTP 404 로 나간다.
// (cacheComponents 에서는 dynamicParams = false 를 쓸 수 없다)
export const ensureStatic = "navigation";

export function generateStaticParams() {
  return liveExperiments.map((e) => ({ slug: e.slug }));
}

export async function generateMetadata({ params }: PageProps<"/lab/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const experiment = getExperiment(slug);
  return experiment ? { title: experiment.title, description: experiment.summary } : {};
}

export default async function Page({ params }: PageProps<"/lab/[slug]">) {
  const { slug } = await params;
  const experiment = getExperiment(slug);
  // 준비 중인 실험은 목록에만 보이고 열 수 없다
  if (!experiment || experiment.status !== "live") notFound();
  return <ExperimentShell experiment={experiment} />;
}
