"use client";

import { useEffect, useId, useState } from "react";
import type mermaid from "mermaid";

let mermaidPromise: Promise<typeof mermaid> | null = null;

function loadMermaid() {
  mermaidPromise ??= import("mermaid").then((module) => {
    module.default.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "base",
      themeVariables: {
        background: "transparent",
        primaryColor: "#FCFDFF", // Paper (--color-paper)
        primaryTextColor: "#0D1526", // Ink (--color-ink)
        primaryBorderColor: "#B8C2D4", // Line, a step darker than --color-line
        lineColor: "#5D687C", // Stone (--color-stone)
        secondaryColor: "#F1F4F9", // Paper 2 (--color-paper-2)
        tertiaryColor: "#FCFDFF", // Paper (--color-paper)
        fontFamily: "var(--font-geist), sans-serif",
        fontSize: "13px",
        clusterBkg: "transparent",
        clusterBorder: "#B8C2D4",
        edgeLabelBackground: "#FCFDFF",
        nodeTextColor: "#0D1526",
        mainBkg: "#FCFDFF",
      },
    });

    return module.default;
  });

  return mermaidPromise;
}

export function MermaidDiagram({
  chart,
  title,
  description,
}: {
  chart: string;
  title: string;
  description: string;
}) {
  const rawId = useId();
  const id = `mermaid-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    loadMermaid()
      .then((renderer) => renderer.render(id, chart))
      .then((result) => {
        if (active) {
          setSvg(result.svg);
          setError("");
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Unable to render diagram.");
        }
      });

    return () => {
      active = false;
    };
  }, [chart, id]);

  return (
    <figure
      className="m-0"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
    >
      <figcaption className="mb-6">
        <h3 id={`${id}-title`} className="text-2xl text-ink">
          {title}
        </h3>
        <p
          id={`${id}-description`}
          className="mt-2 text-base leading-6 text-stone"
        >
          {description}
        </p>
      </figcaption>
      <div className="min-h-48 rounded-xl border border-line bg-paper p-6 md:p-8">
        {svg ? (
          <div
            className="mermaid-output"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        ) : error ? (
          <pre
            role="alert"
            className="overflow-x-auto rounded-lg border border-line bg-bone p-4 text-xs text-ink-2"
          >
            {error}
          </pre>
        ) : (
          <div
            role="status"
            aria-live="polite"
            className="flex h-72 items-center justify-center font-mono-label text-stone"
          >
            Rendering diagram…
          </div>
        )}
      </div>
    </figure>
  );
}
