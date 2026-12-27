import type { ExperienceLevel, SearchQuery } from "./search";

// Pre-filled search launchers for Indian job portals that don't expose open
// public APIs (Naukri, Indeed India, LinkedIn India, Foundit, Instahyre,
// Cutshort, Wellfound). Clicking a link opens the user's own browser tab on
// the portal—no scraping, no bot bypasses, no third-party keys needed.

export type IndianPortalLink = {
  id: "naukri" | "indeed" | "linkedin" | "foundit" | "instahyre" | "cutshort" | "wellfound";
  label: string;
  url: string;
};

/** Rough minimum years of experience per Dossier level, for Naukri's `experience` query param. */
const NAUKRI_YEARS: Partial<Record<ExperienceLevel, string>> = {
  intern: "0",
  junior: "0",
  mid: "3",
  senior: "5",
  lead: "9",
};

/** Turns "Senior React Developer" into "senior-react-developer" for Naukri URL paths. */
function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Builds one-click search URLs for major Indian hiring platforms from a Dossier search query. */
export function buildIndianPortalLinks(query: Pick<SearchQuery, "keywords" | "place" | "remoteOnly" | "experience">): IndianPortalLink[] {
  const keywords = query.keywords.trim();
  const place = query.place.trim();
  const locationOrIndia = place || "India";
  const keywordSlug = slugify(keywords);
  const placeSlug = slugify(place);

  // Naukri uses SEO path slugs plus `k` / `l` / `experience` query params.
  const naukriBase = keywordSlug && placeSlug
    ? `https://www.naukri.com/${keywordSlug}-jobs-in-${placeSlug}`
    : keywordSlug
      ? `https://www.naukri.com/${keywordSlug}-jobs`
      : placeSlug
        ? `https://www.naukri.com/jobs-in-${placeSlug}`
        : "https://www.naukri.com/jobs-in-india";
  const naukri = new URL(naukriBase);
  if (keywords) naukri.searchParams.set("k", keywords);
  if (place) naukri.searchParams.set("l", place);
  const expYears = query.experience ? NAUKRI_YEARS[query.experience] : undefined;
  if (expYears !== undefined) naukri.searchParams.set("experience", expYears);
  if (query.remoteOnly) naukri.searchParams.set("wfhType", "2");

  // Indeed India
  const indeed = new URL("https://in.indeed.com/jobs");
  if (keywords) indeed.searchParams.set("q", keywords);
  indeed.searchParams.set("l", query.remoteOnly && !place ? "Remote" : locationOrIndia);

  // LinkedIn India (f_WT=2 filters to Remote)
  const linkedin = new URL("https://www.linkedin.com/jobs/search/");
  if (keywords) linkedin.searchParams.set("keywords", keywords);
  linkedin.searchParams.set("location", locationOrIndia);
  if (query.remoteOnly) linkedin.searchParams.set("f_WT", "2");

  // Foundit (formerly Monster India)
  const foundit = new URL("https://www.foundit.in/srp/results");
  if (keywords) foundit.searchParams.set("query", keywords);
  if (place) foundit.searchParams.set("locations", place);
  if (query.remoteOnly) foundit.searchParams.set("workFromHome", "true");

  // Instahyre
  const instahyre = new URL("https://www.instahyre.com/search-jobs/");
  if (keywords) instahyre.searchParams.set("designation", keywords);
  if (place) instahyre.searchParams.set("location", place);
  if (query.remoteOnly) instahyre.searchParams.set("remote", "true");

  // Cutshort
  const cutshort = new URL("https://cutshort.io/jobs");
  if (keywords) cutshort.searchParams.set("keywords", keywords);
  if (place) cutshort.searchParams.set("locations", place);
  if (query.remoteOnly) cutshort.searchParams.set("remote", "true");

  // Wellfound
  const wellfound = new URL("https://wellfound.com/jobs");
  if (keywords) wellfound.searchParams.set("query", keywords);

  return [
    { id: "naukri", label: "Naukri", url: naukri.toString() },
    { id: "indeed", label: "Indeed India", url: indeed.toString() },
    { id: "linkedin", label: "LinkedIn", url: linkedin.toString() },
    { id: "foundit", label: "Foundit", url: foundit.toString() },
    { id: "instahyre", label: "Instahyre", url: instahyre.toString() },
    { id: "cutshort", label: "Cutshort", url: cutshort.toString() },
    { id: "wellfound", label: "Wellfound", url: wellfound.toString() },
  ];
}
