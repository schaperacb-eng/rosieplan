import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "RosiePlan",
    short_name: "RosiePlan",
    description:
      "Know exactly where your money is going without complicated spreadsheets.",
    id: "/",
    start_url: "/dashboard/home",
    scope: "/",
    display: "standalone",
    background_color: "#faf7f2",
    theme_color: "#d9568a",
    lang: "en",
    categories: ["finance"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
