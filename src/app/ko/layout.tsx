import { RootDocument } from "@/components/site/RootDocument";
import { siteMetadata } from "@/components/site/metadata";

export const metadata = siteMetadata("ko");

export default function RootLayout({ children }: LayoutProps<"/ko">) {
  return <RootDocument locale="ko">{children}</RootDocument>;
}
