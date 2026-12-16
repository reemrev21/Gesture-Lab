import type { Metadata } from "next";
import { LabPage, labMetadata, labStaticParams } from "@/components/site/lab-page";

// 목록에 없는 slug 도 앱 셸을 먼저 보내지 않고 완성된 결과를 기다리게 한다.
// 그래야 notFound() 가 응답 헤더보다 먼저 결정돼 HTTP 404 로 나간다.
// (cacheComponents 에서는 dynamicParams = false 를 쓸 수 없다)
export const ensureStatic = "navigation";

export function generateStaticParams() {
  return labStaticParams();
}

export async function generateMetadata({ params }: PageProps<"/en/lab/[slug]">): Promise<Metadata> {
  return labMetadata((await params).slug, "en");
}

export default async function Page({ params }: PageProps<"/en/lab/[slug]">) {
  return <LabPage slug={(await params).slug} locale="en" />;
}
