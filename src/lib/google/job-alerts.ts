import { parse } from "node-html-parser";

import { linkKey, safeLink } from "@/lib/job-search/search";

// Parser for daily job-alert emails from Indian and global portals (Naukri,
// LinkedIn, Indeed India, Instahyre, Foundit/Monster). Runs locally on Gmail
// messages already fetched through Google OAuth—no scraping, no CAPTCHAs.

export type AlertPortal = "Naukri" | "LinkedIn" | "Indeed" | "Instahyre" | "Foundit";

export type ParsedJobAlert = {
  portal: AlertPortal;
  title: string;
  company: string;
  place: string;
  salary: string;
  url: string;
};

type PortalRule = {
  portal: AlertPortal;
  from: RegExp;
  /** Matches a job-detail URL (as opposed to unsubscribe, logo, privacy, or settings links). */
  jobUrl: RegExp;
  /** Optional subject filter so OTP/marketing mail from the same domain is skipped. */
  subject?: RegExp;
};

const PORTAL_RULES: readonly PortalRule[] = [
  {
    portal: "Naukri",
    from: /@.*naukri\.com$/i,
    jobUrl: /naukri\.com\/job-listings-|naukri\.com\/.*jobid=/i,
    subject: /job|role|alert|opening|match|opportunit|hiring|recommended/i,
  },
  {
    portal: "LinkedIn",
    from: /@.*linkedin\.com$/i,
    jobUrl: /linkedin\.com\/(?:comm\/)?jobs\/view\/\d+/i,
    subject: /job|alert|hiring|role|recommended/i,
  },
  {
    portal: "Indeed",
    from: /@.*indeed\.(?:com|co\.in)$/i,
    jobUrl: /indeed\.(?:com|co\.in)\/(?:viewjob|rc\/clk|pagead\/clk|job\/)/i,
    subject: /job|alert|hiring|role|recommended|new/i,
  },
  {
    portal: "Instahyre",
    from: /@.*instahyre\.com$/i,
    jobUrl: /instahyre\.com\/job-\d+/i,
    subject: /job|role|opportunit|match|hiring|interview/i,
  },
  {
    portal: "Foundit",
    from: /@.*(?:foundit\.in|monsterindia\.com)$/i,
    jobUrl: /(?:foundit\.in|monsterindia\.com)\/job\//i,
    subject: /job|alert|role|hiring|match|recommended/i,
  },
];

/** Gmail search query matching recent job-alert emails from supported portals. */
export const GMAIL_ALERTS_QUERY =
  "newer_than:14d (from:naukri.com OR from:linkedin.com OR from:indeed.com OR from:indeed.co.in OR from:instahyre.com OR from:foundit.in OR from:monsterindia.com)";

/** Maximum postings kept from one manual import run. */
export const MAX_ALERT_POSTINGS = 50;

const SKIP_TITLE = /^(view|see|apply|unsubscribe|manage|settings|edit|update|privacy|help|download|learn more|click here|show all|see all|view all|view job|apply now)/i;
const SALARY_PATTERN = /(?:₹|rs\.?|inr)\s*[\d.,]+\s*(?:-\s*[\d.,]+\s*)?(?:lpa|cpa|lakhs?|lacs?|crores?|cr|\/\s?(?:month|mo|year|yr)|per\s+(?:annum|year|month)|p\.a\.)|\b\d+(?:\.\d+)?\s*(?:-\s*|–\s*)?\d*(?:\.\d+)?\s*(?:lpa|lakhs?|lacs?|crores?)\b/i;

function extractEmail(from: string): string {
  const angle = /<([^>]+)>/.exec(from);
  return (angle ? angle[1] : from).trim().toLowerCase();
}

/** Identifies which job portal sent an alert email, or null if it isn't a job alert. */
export function detectAlertPortal(from: string, subject: string): AlertPortal | null {
  const address = extractEmail(from);
  for (const rule of PORTAL_RULES) {
    if (!rule.from.test(address)) continue;
    if (rule.subject && !rule.subject.test(subject)) return null;
    return rule.portal;
  }
  return null;
}

/** Cleans tracking parameters off known job URLs while keeping job-identifying query params. */
export function cleanAlertUrl(rawUrl: string): string {
  const safe = safeLink(rawUrl.trim());
  if (!safe) return "";
  try {
    const parsed = new URL(safe);
    for (const key of [...parsed.searchParams.keys()]) {
      if (/^(utm_|trk|midToken|midSig|lipi|eid|refId|trackingId|src|xp|from|alertId|campaign)/i.test(key)) {
        parsed.searchParams.delete(key);
      }
    }
    return parsed.toString();
  } catch {
    return safe;
  }
}

function tidy(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/**
 * Extracts job-card metadata (`company`, `place`, `salary`) from the text lines
 * near an alert link inside an email's HTML block.
 */
function metadataNear(anchorText: string, containerLines: string[]): { company: string; place: string; salary: string } {
  const cleanTitle = tidy(anchorText).toLowerCase();
  const lines = containerLines
    .map(tidy)
    .filter((line) => line.length >= 2 && line.length <= 140 && line.toLowerCase() !== cleanTitle && !SKIP_TITLE.test(line) && !/^https?:\/\//i.test(line));

  let salary = "";
  const rest: string[] = [];
  for (const line of lines) {
    const salMatch = SALARY_PATTERN.exec(line);
    if (salMatch && !salary) {
      salary = tidy(salMatch[0]);
      const remainder = tidy(line.replace(salMatch[0], "").replace(/^[\s·•|,-]+|[\s·•|,-]+$/g, ""));
      if (remainder) rest.push(remainder);
    } else {
      rest.push(line);
    }
  }

  // Split common single-line formats: "Acme Corp · Bengaluru, India" or "Acme Corp - Pune"
  const expanded = rest.flatMap((line) => line.split(/\s*[·•|]\s*/).map(tidy).filter(Boolean));
  const company = expanded[0] ?? "";
  const place = expanded.slice(1).find((part) => part.toLowerCase() !== company.toLowerCase()) ?? "";
  return { company: company.slice(0, 200), place: place.slice(0, 200), salary: salary.slice(0, 120) };
}

/**
 * Parses a job-alert email from Naukri, LinkedIn, Indeed, Instahyre, or Foundit
 * into structured job postings. Returns an empty array for non-alert emails.
 */
export function parseJobAlertEmail(mail: { from: string; subject: string; html?: string; text?: string }): ParsedJobAlert[] {
  const portal = detectAlertPortal(mail.from, mail.subject);
  if (!portal) return [];
  const rule = PORTAL_RULES.find((entry) => entry.portal === portal)!;
  const results: ParsedJobAlert[] = [];
  const seen = new Set<string>();

  if (mail.html) {
    const root = parse(mail.html);
    for (const anchor of root.querySelectorAll("a[href]")) {
      const href = anchor.getAttribute("href") ?? "";
      const cleaned = cleanAlertUrl(href);
      if (!cleaned || !rule.jobUrl.test(cleaned)) continue;

      const title = tidy(anchor.textContent);
      if (title.length < 3 || title.length > 200 || SKIP_TITLE.test(title)) continue;

      const key = linkKey(cleaned) || cleaned;
      if (seen.has(key)) continue;

      // Walk up one or two small container elements (td/div/li) to pick up company/location/salary.
      let container = anchor.parentNode;
      for (let depth = 0; depth < 2 && container && container.rawText.length < 180; depth++) {
        const tag = (container as unknown as { rawTagName?: string }).rawTagName?.toLowerCase();
        const parent = container.parentNode;
        const parentTag = (parent as unknown as { rawTagName?: string } | null)?.rawTagName?.toLowerCase();
        if (!parent || !parentTag || tag === "table" || tag === "body" || parentTag === "body") break;
        container = parent;
      }
      const containerHtml = (container as unknown as { innerHTML?: string })?.innerHTML ?? container?.rawText ?? "";
      const rawLines = parse(containerHtml.replace(/<br\s*\/?>|<\/(?:div|p|tr|td|li|h[1-6])>/gi, "\n")).textContent
        .split(/[\r\n]+/)
        .map(tidy)
        .filter(Boolean);
      const { company, place, salary } = metadataNear(title, rawLines);

      seen.add(key);
      results.push({ portal, title, company, place, salary, url: cleaned });
      if (results.length >= MAX_ALERT_POSTINGS) break;
    }
  }

  // Fallback for plain-text alerts that include direct job URLs next to a title line.
  if (results.length === 0 && mail.text) {
    const lines = mail.text.split(/[\r\n]+/).map(tidy).filter(Boolean);
    for (let i = 0; i < lines.length; i++) {
      const match = /https?:\/\/\S+/i.exec(lines[i]);
      if (!match) continue;
      const cleaned = cleanAlertUrl(match[0].replace(/[).,;]+$/, ""));
      if (!cleaned || !rule.jobUrl.test(cleaned)) continue;
      const key = linkKey(cleaned) || cleaned;
      if (seen.has(key)) continue;
      const title = tidy(lines[i].replace(match[0], "")) || lines[i - 1] || "";
      if (title.length < 3 || title.length > 200 || SKIP_TITLE.test(title)) continue;
      const meta = metadataNear(title, lines.slice(Math.max(0, i - 1), Math.min(lines.length, i + 3)));
      seen.add(key);
      results.push({ portal, title, ...meta, url: cleaned });
      if (results.length >= MAX_ALERT_POSTINGS) break;
    }
  }

  return results;
}
