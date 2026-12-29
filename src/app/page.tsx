import type { Metadata } from "next";
import HomeClient from "./_components/HomeClient";
import { getSeoMeta, resolvePublicOgImageUrl } from "@/lib/seo-service";

export async function generateMetadata(): Promise<Metadata> {
  const ogImageUrl = await resolvePublicOgImageUrl("/");
  const meta = await getSeoMeta("/").catch(() => null);
  const title = meta?.title || "Tapfolio | Smart NFC Professional Profiles & Digital Cards";
  const description =
    meta?.description ||
    "Redefine your networking with Tapfolio. Share interactive profiles instantly via smart NFC cards, track analytics, and build professional connections.";
  const ogTitle = meta?.ogTitle || title;
  const ogDescription = meta?.ogDescription || description;

  return {
    title,
    description,
    keywords: ["NFC profile", "tap portfolio", "digital business card", "networking tracker", "Tapfolio"],
    metadataBase: new URL("https://www.tapfolio.me"),
    alternates: {
      canonical: meta?.canonicalUrl || "https://www.tapfolio.me",
    },
    robots: {
      index: meta?.isIndexed ?? true,
      follow: true,
    },
    openGraph: {
      title: ogTitle,
      description: ogDescription,
      url: "https://www.tapfolio.me",
      type: "website",
      siteName: "Tapfolio",
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: "Tapfolio Home",
        }
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description: ogDescription,
      images: [ogImageUrl],
    }
  };
}

export default function Home() {
  return <HomeClient />;
}
