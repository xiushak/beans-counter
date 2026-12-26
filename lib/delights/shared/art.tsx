"use client";

import type { SVGProps } from "react";
import type { Artwork } from "@/lib/themes/catalog";
import { useTheme } from "@/lib/themes/provider";

// Placement and movement belong to the scene, independent of the image pack.
export function Art({ name, ...props }: SVGProps<SVGImageElement> & { name: Artwork }) {
  const { art } = useTheme();
  return <image href={art[name]} preserveAspectRatio="none" {...props} />;
}
