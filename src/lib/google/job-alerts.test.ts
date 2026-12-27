import { describe, expect, it } from "vitest";

import { cleanAlertUrl, detectAlertPortal, parseJobAlertEmail } from "./job-alerts";

describe("Gmail job-alert parser for Indian portals", () => {
  it("identifies supported alert senders and ignores non-alert mail", () => {
    expect(detectAlertPortal("Naukri Alerts <alerts@naukri.com>", "New jobs matching React Developer")).toBe("Naukri");
    expect(detectAlertPortal("LinkedIn Job Alerts <jobalerts-noreply@linkedin.com>", "10 new jobs for Frontend Engineer")).toBe("LinkedIn");
    expect(detectAlertPortal("Indeed <alert@indeed.co.in>", "New job alert: Node.js Developer")).toBe("Indeed");
    expect(detectAlertPortal("Instahyre <jobs@instahyre.com>", "Top job matches for you")).toBe("Instahyre");
    expect(detectAlertPortal("Foundit <alerts@foundit.in>", "Recommended jobs in Bengaluru")).toBe("Foundit");

    // Non-alert / OTP mail from the same domains is ignored.
    expect(detectAlertPortal("Naukri <noreply@naukri.com>", "Your verification OTP is 123456")).toBeNull();
    expect(detectAlertPortal("Recruiter <hr@example.com>", "Interview schedule")).toBeNull();
  });

  it("strips tracking query parameters while keeping job URLs intact", () => {
    expect(cleanAlertUrl("https://www.linkedin.com/jobs/view/123456789?utm_source=email&trk=em-jobs&midToken=abc")).toBe(
      "https://www.linkedin.com/jobs/view/123456789",
    );
    expect(cleanAlertUrl("javascript:alert(1)")).toBe("");
  });

  it("parses Naukri HTML job alert emails with company, location, and LPA salary", () => {
    const html = `
      <div>
        <div>
          <a href="https://www.naukri.com/job-listings-senior-react-developer-bengaluru-1234567890?src=jobAlert&utm_source=mail">Senior React Developer</a>
          <br />Acme Tech · Bengaluru
          <br />₹18-25 LPA
        </div>
        <div>
          <a href="https://www.naukri.com/unsubscribe?id=1">Unsubscribe</a>
        </div>
      </div>`;
    const parsed = parseJobAlertEmail({
      from: "Naukri Job Alerts <alerts@naukri.com>",
      subject: "Job alert: Senior React Developer",
      html,
    });
    expect(parsed).toEqual([
      {
        portal: "Naukri",
        title: "Senior React Developer",
        company: "Acme Tech",
        place: "Bengaluru",
        salary: "₹18-25 LPA",
        url: "https://www.naukri.com/job-listings-senior-react-developer-bengaluru-1234567890",
      },
    ]);
  });

  it("parses LinkedIn, Indeed India, Instahyre, and Foundit alerts and deduplicates by link", () => {
    const linkedin = parseJobAlertEmail({
      from: "LinkedIn <jobalerts-noreply@linkedin.com>",
      subject: "Your job alert for Software Engineer",
      html: `
        <table><tr><td>
          <a href="https://www.linkedin.com/comm/jobs/view/987654321?trk=foo">Software Engineer</a>
          <div>Flipkart · Bengaluru, Karnataka</div>
        </td></tr></table>
        <table><tr><td>
          <a href="https://www.linkedin.com/comm/jobs/view/987654321?trk=bar">Software Engineer</a>
          <div>Flipkart · Bengaluru, Karnataka</div>
        </td></tr></table>`,
    });
    expect(linkedin).toHaveLength(1);
    expect(linkedin[0]).toMatchObject({ portal: "LinkedIn", title: "Software Engineer", company: "Flipkart", place: "Bengaluru, Karnataka" });

    const indeed = parseJobAlertEmail({
      from: "Indeed <alert@indeed.co.in>",
      subject: "New jobs matching Backend Engineer",
      html: `<div><a href="https://in.indeed.com/viewjob?jk=abcd1234&utm_campaign=alert">Backend Engineer</a><br />Razorpay · Bengaluru</div>`,
    });
    expect(indeed).toEqual([
      {
        portal: "Indeed",
        title: "Backend Engineer",
        company: "Razorpay",
        place: "Bengaluru",
        salary: "",
        url: "https://in.indeed.com/viewjob?jk=abcd1234",
      },
    ]);

    const instahyre = parseJobAlertEmail({
      from: "Instahyre <jobs@instahyre.com>",
      subject: "New opportunity matched",
      html: `<div><a href="https://www.instahyre.com/job-54321-full-stack-engineer-at-zerodha/">Full Stack Engineer</a><br />Zerodha · Bengaluru</div>`,
    });
    expect(instahyre[0]).toMatchObject({ portal: "Instahyre", title: "Full Stack Engineer", company: "Zerodha" });

    const foundit = parseJobAlertEmail({
      from: "Foundit <alerts@foundit.in>",
      subject: "Jobs matching DevOps",
      html: `<div><a href="https://www.foundit.in/job/devops-engineer-hyderabad-777888">DevOps Engineer</a><br />Swiggy · Hyderabad</div>`,
    });
    expect(foundit[0]).toMatchObject({ portal: "Foundit", title: "DevOps Engineer", company: "Swiggy", place: "Hyderabad" });
  });

  it("falls back to plain-text job alert lines when HTML is absent", () => {
    const parsed = parseJobAlertEmail({
      from: "LinkedIn <jobalerts-noreply@linkedin.com>",
      subject: "Job alert: Staff Engineer",
      text: "Staff Engineer\nhttps://www.linkedin.com/jobs/view/1122334455?trk=txt\nStripe · Bengaluru",
    });
    expect(parsed).toEqual([
      {
        portal: "LinkedIn",
        title: "Staff Engineer",
        company: "Stripe",
        place: "Bengaluru",
        salary: "",
        url: "https://www.linkedin.com/jobs/view/1122334455",
      },
    ]);
  });
});
