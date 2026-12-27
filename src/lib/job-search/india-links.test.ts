import { describe, expect, it } from "vitest";

import { buildIndianPortalLinks } from "./india-links";

describe("Indian job portal search launchers", () => {
  it("builds encoded deep links for all major Indian hiring platforms", () => {
    const links = buildIndianPortalLinks({
      keywords: "Senior React Developer",
      place: "Bengaluru",
      remoteOnly: true,
      experience: "senior",
    });

    const byId = Object.fromEntries(links.map((item) => [item.id, item.url]));
    expect(links.map((item) => item.id)).toEqual(["naukri", "indeed", "linkedin", "foundit", "instahyre", "cutshort", "wellfound"]);

    expect(byId.naukri).toContain("https://www.naukri.com/senior-react-developer-jobs-in-bengaluru");
    expect(byId.naukri).toContain("experience=5");
    expect(byId.naukri).toContain("wfhType=2");
    expect(byId.indeed).toContain("https://in.indeed.com/jobs?");
    expect(byId.indeed).toContain("q=Senior+React+Developer");
    expect(byId.indeed).toContain("l=Bengaluru");
    expect(byId.linkedin).toContain("f_WT=2");
    expect(byId.foundit).toContain("workFromHome=true");
    expect(byId.instahyre).toContain("remote=true");
    expect(byId.cutshort).toContain("locations=Bengaluru");
    expect(byId.wellfound).toContain("query=Senior+React+Developer");
  });

  it("defaults safely when keywords and place are empty", () => {
    const links = buildIndianPortalLinks({ keywords: "", place: "", remoteOnly: false });
    const naukri = links.find((item) => item.id === "naukri")!.url;
    const linkedin = links.find((item) => item.id === "linkedin")!.url;
    const indeed = links.find((item) => item.id === "indeed")!.url;

    expect(naukri).toBe("https://www.naukri.com/jobs-in-india");
    expect(linkedin).toContain("location=India");
    expect(indeed).toContain("l=India");
  });
});
