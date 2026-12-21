"use client";

import { useState, useTransition } from "react";
import { Check, Copy, Link2, RefreshCw } from "lucide-react";
import { regenerateShareLinkAction } from "@/app/(app)/deliverables/actions";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

/** Read-only client share link for monthly plan approval (PLAN §5.3). */
export function ShareLink({
  clientId,
  path,
  canReset,
}: {
  clientId: string;
  path: string;
  canReset: boolean;
}) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const url = typeof window === "undefined" ? path : `${window.location.origin}${path}`;
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="share-link">
      <Link2 className="text-fg-subtle size-4" />
      <a
        href={path}
        target="_blank"
        rel="noreferrer"
        className="text-accent max-w-56 truncate font-mono text-xs hover:underline"
      >
        Client view link
      </a>
      <Button
        size="sm"
        variant="ghost"
        onClick={async () => {
          await navigator.clipboard?.writeText(url).catch(() => {});
          setCopied(true);
          toast({
            title: "Link copied",
            description: "Anyone with it can view this client's calendar.",
          });
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? <Check /> : <Copy />} Copy
      </Button>
      {canReset && (
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          title="Old link stops working"
          onClick={() =>
            start(async () => {
              const r = await regenerateShareLinkAction(clientId);
              toast({
                title: r.ok ? (r.message ?? "Reset") : r.error,
                tone: r.ok ? "success" : "error",
              });
            })
          }
        >
          <RefreshCw /> Reset
        </Button>
      )}
    </div>
  );
}
