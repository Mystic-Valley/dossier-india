"use client";

import { ExternalLink, Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { buildIndianPortalLinks } from "@/lib/job-search/india-links";
import type { SearchQuery } from "@/lib/job-search/search";

import { importGmailJobAlerts } from "./actions";

/**
 * One-click launchers opening pre-filled searches on major Indian job portals
 * (Naukri, Indeed India, LinkedIn, Foundit, Instahyre, Cutshort, Wellfound),
 * plus an optional "Import Gmail alerts" button when Google is connected.
 */
export function IndianPortalsBar({
  query,
  gmailConnected = false,
  defaultOpen = false,
}: {
  query: SearchQuery;
  gmailConnected?: boolean;
  defaultOpen?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [pending, startTransition] = useTransition();
  const links = buildIndianPortalLinks(query);

  const importAlerts = () =>
    startTransition(async () => {
      const result = toastResult(await importGmailJobAlerts({}));
      if (result.ok) router.refresh();
    });

  return (
    <div className="flex flex-col gap-2 rounded-control border border-line bg-card/60 px-3.5 py-2.5 text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          className="inline-flex items-center gap-1.5 font-medium text-ink hover:underline"
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
        >
          <span>Search Indian portals</span>
          <span className="text-[12px] font-normal text-muted">
            {open ? "(hide)" : "(Naukri, Indeed, LinkedIn, Foundit, Instahyre…)"}
          </span>
        </button>
        {gmailConnected && (
          <Button variant="secondary" size="sm" aria-disabled={pending || undefined} onClick={() => !pending && importAlerts()}>
            <Mail size={13} aria-hidden="true" />
            {pending ? "Importing alerts…" : "Import Gmail alerts"}
          </Button>
        )}
      </div>
      {open && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {links.map((portal) => (
            <a
              key={portal.id}
              href={portal.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-pill border border-line bg-bg px-2.5 py-1 text-[12px] font-medium text-ink transition-colors hover:border-ink/40 hover:bg-card"
            >
              {portal.label}
              <ExternalLink size={11} className="text-muted" aria-hidden="true" />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
