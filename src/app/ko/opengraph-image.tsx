import { homeOgImage, OG_TEXT } from "@/components/site/og-images";
import { OG_CONTENT_TYPE, OG_SIZE } from "@/lib/og";

export const alt = OG_TEXT.ko.homeAlt;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return homeOgImage("ko");
}
