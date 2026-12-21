"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

interface CommandBlockProps {
  /** One shell line per entry. Lines starting with `#` are shown as comments. */
  lines: string[];
  /** What the copy button is called for screen readers, e.g. "Copy install commands". */
  copyLabel: string;
}

export default function CommandBlock({ lines, copyLabel }: CommandBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
    } catch {
      toast.error("Could not copy");
      return;
    }
    setCopied(true);
    toast.success("Copied");
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="rounded-sm border border-gray-modern-800 bg-gray-modern-900">
      <div className="flex items-center justify-between border-b border-gray-modern-800 py-1.5 pl-4 pr-1.5">
        <span className="text-gray-modern-500 font-sans text-base leading-4 uppercase">
          Shell
        </span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={copyLabel}
          className="flex size-8 cursor-pointer items-center justify-center rounded-sm border border-gray-modern-700 text-gray-modern-300 transition-colors hover:border-gold-500 hover:text-gold-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aqua-marine-500/70"
        >
          {copied ? (
            <Check aria-hidden="true" className="size-4 text-aqua-marine-500" />
          ) : (
            <Copy aria-hidden="true" className="size-4" />
          )}
        </button>
      </div>

      <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-6 text-gray-modern-100">
        <code>
          {lines.map((line, index) => (
            <span
              key={index}
              className={
                line.startsWith("#") ? "block text-gray-modern-500" : "block"
              }
            >
              {line === "" ? " " : line}
            </span>
          ))}
        </code>
      </pre>
    </div>
  );
}
