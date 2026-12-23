"use client";

import { useEffect, useState } from "react";
import { dialogue, pickLine, type Scene } from "@/lib/beansprout/dialogue";

export function BeansproutLine({ scene }: { scene: Scene }) {
  // Keep the server and hydration text identical, then choose once per scene.
  const [reply, setReply] = useState<{ scene: Scene; text: string }>();
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReply({ scene, text: pickLine(scene) }));
    return () => cancelAnimationFrame(frame);
  }, [scene]);

  return <span className="whitespace-pre-line">{reply?.scene === scene ? reply.text : dialogue[scene][0]}</span>;
}
