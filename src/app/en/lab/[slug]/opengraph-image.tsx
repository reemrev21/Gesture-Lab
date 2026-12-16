import { labStaticParams } from "@/components/site/lab-page";
import { experimentOgImage, OG_TEXT } from "@/components/site/og-images";
import { OG_CONTENT_TYPE, OG_SIZE } from "@/lib/og";

export const alt = OG_TEXT.en.experimentAlt;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export function generateStaticParams() {
  return labStaticParams();
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  return experimentOgImage((await params).slug, "en");
}
