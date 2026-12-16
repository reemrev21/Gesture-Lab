import { RootDocument } from "@/components/site/RootDocument";
import { siteMetadata } from "@/components/site/metadata";

export const metadata = siteMetadata("en");

export default function RootLayout({ children }: LayoutProps<"/en">) {
  return <RootDocument locale="en">{children}</RootDocument>;
}
