import type { SVGProps } from "react";

// Keep animation coordinates in the scene's viewBox as the artwork scales.
export function Art({ name, ...props }: SVGProps<SVGImageElement> & { name: string }) {
  return <image href={`/delights/art/${name}.webp`} preserveAspectRatio="none" {...props} />;
}
