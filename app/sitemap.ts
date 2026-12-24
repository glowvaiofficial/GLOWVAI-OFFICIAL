import { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";
import { SITE_URL } from "@/lib/site-url";
import { statSync } from "fs";
import path from "path";

export const dynamic = "force-static";

function sourceDate(relPath: string): Date {
  try {
    return statSync(path.join(process.cwd(), relPath)).mtime;
  } catch {
    return new Date("2026-10-09T00:00:00.000Z");
  }
}

// Only the pages that are open (config/closed-pages.js).
const page = (route: string, file: string, priority: number, changeFrequency: "daily" | "weekly" | "monthly" | "yearly" = "monthly") => ({
  url: `${SITE_URL}${route}`,
  lastModified: sourceDate(file),
  changeFrequency,
  priority,
});

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    page("", "app/page.tsx", 1, "daily"),
    page("/get-app", "app/get-app/page.tsx", 0.9, "weekly"),
    page("/delivery", "app/delivery/page.tsx", 0.7),
    page("/contact", "app/contact/page.tsx", 0.6),
    page("/returns", "app/returns/page.tsx", 0.6),
    page("/help", "app/help/page.tsx", 0.5),
    page("/help/orders", "app/help/[topic]/page.tsx", 0.4),
    page("/help/payments", "app/help/[topic]/page.tsx", 0.4),
    page("/help/face-scan", "app/help/[topic]/page.tsx", 0.4),
    page("/grievance", "app/grievance/page.tsx", 0.5),
    ...(siteConfig.LEGAL_APPROVED ? [page("/privacy", "app/privacy/page.tsx", 0.3, "yearly"), page("/terms", "app/terms/page.tsx", 0.3, "yearly")] : []),
  ];
}
