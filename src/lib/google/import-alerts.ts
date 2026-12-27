import "server-only";

import { createHash } from "node:crypto";

import { companyKey } from "@/lib/dedupe";
import { linkKey } from "@/lib/job-search/search";
import { ADDED_SOURCE } from "@/lib/job-search/sources";
import { savePosting } from "@/lib/postings";
import { prisma } from "@/lib/prisma";

import { loadGoogleAccount } from "./account";
import { GoogleError } from "./errors";
import { getMessage, searchMessages } from "./gmail";
import { GMAIL_ALERTS_QUERY, MAX_ALERT_POSTINGS, parseJobAlertEmail } from "./job-alerts";

export type AlertImportResult = {
  emailsScanned: number;
  imported: number;
  skippedExisting: number;
};

/**
 * Fetches recent Naukri, LinkedIn, Indeed, Instahyre, and Foundit job-alert
 * emails from Gmail and saves new postings into Positions → Saved without
 * calling any AI model or scraping external websites.
 */
export async function importJobAlertsFromGmail({ maxMessages = 30, signal }: { maxMessages?: number; signal?: AbortSignal } = {}): Promise<AlertImportResult> {
  const account = await loadGoogleAccount();
  if (!account) throw new GoogleError("not-connected", "Connect your Google account in Settings → Google first.");

  const ids = await searchMessages(GMAIL_ALERTS_QUERY, { max: maxMessages, signal });
  let emailsScanned = 0;
  let imported = 0;
  let skippedExisting = 0;
  const seen = new Set<string>();

  for (const id of ids) {
    if (signal?.aborted || imported >= MAX_ALERT_POSTINGS) break;
    const mail = await getMessage(id, signal);
    if (!mail) continue;
    emailsScanned++;

    const alerts = parseJobAlertEmail(mail);
    for (const alert of alerts) {
      if (imported >= MAX_ALERT_POSTINGS) break;
      const same = alert.url ? `link ${linkKey(alert.url)}` : `named ${[alert.title, alert.company, alert.place].map((part) => part.toLowerCase()).join(" | ")}`;
      const externalId = createHash("sha256").update(same).digest("hex").slice(0, 32);
      if (seen.has(externalId)) continue;
      seen.add(externalId);

      const exists = (await prisma.posting.count({ where: { source: ADDED_SOURCE, externalId } })) > 0;
      if (exists) {
        skippedExisting++;
        continue;
      }

      const saved = await savePosting({
        source: ADDED_SOURCE,
        externalId,
        title: alert.title,
        company: alert.company,
        place: alert.place,
        remote: /\bremote\b/i.test(alert.place) ? true : null,
        salary: alert.salary,
        postedAt: mail.date.toISOString(),
        url: alert.url,
        via: `${alert.portal} (Gmail alert)`,
        description: "",
        complete: false,
      });
      await prisma.posting.update({ where: { id: saved.id }, data: { matchCompany: companyKey(alert.company) } });
      imported++;
    }
  }

  return { emailsScanned, imported, skippedExisting };
}
