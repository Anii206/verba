export interface SampleSignal {
  label: string;
  tone: "amber" | "maroon" | "neutral";
}

export interface SampleRequest {
  id: string;
  label: string;
  channel: string;
  badge: string;
  warningLabel: string;
  metaTag: string;
  snippet: string;
  signals: SampleSignal[];
  summary: string;
  text: string;
  sampleReply: string;
}

export const GENERIC_SAMPLE_REPLY = `Confirmed updates:
- Target launch date is 25 Feb 2027 (fixed deadline, not flexible).
- Client team will supply all written copy, brand logos, and imagery one week before kickoff.
- Acceptance criteria: all core user flows pass on mobile and desktop browsers with zero console errors.
- Please also include an admin CSV export button.`;

export const SAMPLE_REQUESTS: SampleRequest[] = [
  {
    id: "whatsapp",
    label: "Vague WhatsApp Message",
    channel: "WhatsApp",
    badge: "WhatsApp",
    warningLabel: "10 unclear words",
    metaTag: "WhatsApp · Dental clinic · Subjective terms",
    snippet: "“Hey! We need a modern, clean website for our dental clinic ASAP...”",
    signals: [
      { label: "10 vague terms", tone: "amber" },
      { label: "missing timeline", tone: "neutral" },
    ],
    summary: "Short casual chat packed with subjective terms & missing specs",
    text: `Hey! We need a modern, clean website for our dental clinic ASAP. Something simple and user-friendly like Airbnb's booking feel, with a contact form, gallery, etc. Needs to look professional on mobile and load fast. Can we get this live soon?`,
    sampleReply: `Sure, let's clarify everything! For "modern/clean" we want a warm white and navy aesthetic with appointment booking by dentist and date (skipping Airbnb's map search). Pages needed: Home, Doctors, Treatments, Contact Form, and Before/After Gallery — nothing else for v1. Target launch is 15 Feb 2027, we'll provide all doctor bios and clinic photos by next Monday, and sign-off requires mobile Lighthouse >= 90 plus working booking emails. Also please add Google Maps embed on the Contact page.`,
  },
  {
    id: "startup-email",
    label: "Rushed Startup Email",
    channel: "Email",
    badge: "Startup Email",
    warningLabel: "Missing copy owner",
    metaTag: "Startup email · SaaS · Missing ownership",
    snippet: "“Launching our B2B invoice tool... figure out copy along the way.”",
    signals: [
      { label: "5 vague terms", tone: "amber" },
      { label: "unclear copy owner", tone: "neutral" },
    ],
    summary: "Concrete features mixed with ambiguous quality & delivery targets",
    text: `Hi team — we're launching our B2B invoice tool for freelance designers and need a responsive web app built quickly. Must-haves: Stripe checkout for monthly subscriptions, a client portal with login, and an analytics dashboard showing unpaid invoices. Keep the UI clean and fast, similar to Stripe's style. Let's aim to ship within 4 weeks if possible, and we'll figure out copy and onboarding emails along the way.`,
    sampleReply: `Quick answers from our founders: Launch date is locked for 4 weeks from kickoff (27 Jan 2027). Our product designer is writing all UI copy and onboarding email templates this Friday. Acceptance criteria: Stripe test-mode recurring billing, login/reset password flow, and unpaid-invoice CSV export all verified on Chrome and Safari mobile. Please also add an automated Slack alert when an invoice becomes overdue.`,
  },
  {
    id: "freelance-brief",
    label: "Incomplete Freelance Brief",
    channel: "Project Note",
    badge: "Agency Brief",
    warningLabel: "6 unclear items",
    metaTag: "Agency brief · Vague scope · Missing sign-off",
    snippet: "“Looking for an affordable redesign... nice, modern aesthetic like Blue Bottle...”",
    signals: [
      { label: "6 vague terms", tone: "amber" },
      { label: "missing sign-off", tone: "neutral" },
    ],
    summary: "Partial deliverables with unclear ownership & sign-off criteria",
    text: `Looking for an affordable redesign of our boutique coffee roastery storefront. Target users are wholesale cafe buyers and direct subscribers. Deliverables: homepage redesign, wholesale inquiry form, product catalog with roast filters, and Shopify checkout integration. We want a nice, modern aesthetic like Blue Bottle, mobile responsive, etc. We already have product photography ready, and we'd like to launch before October 15. Contact me at +91 98765 43210 or maya@roastery.co.`,
    sampleReply: `Thanks for the questions! Budget is capped at $6,500, and our target launch is 15 October 2027. Besides the existing product photography, our founder is supplying all roast descriptions and wholesale pricing copy by Oct 1. By "etc." we only mean a roast-guide FAQ section — no blog for v1. Sign-off criteria: wholesale inquiry notifications and Shopify subscription checkout working smoothly on iOS Safari and desktop Chrome. Also add a wholesale minimum-order calculator on the cart page.`,
  },
  {
    id: "messy-whatsapp-inr",
    label: "Messy WhatsApp + ₹ Budget",
    channel: "WhatsApp Export",
    badge: "WhatsApp · ₹45k",
    warningLabel: "₹45k · 1 conflict",
    metaTag: "WhatsApp · ₹45k · Timeline conflict",
    snippet: "“Live next Friday, though honestly flexible on launch date if copy takes longer.”",
    signals: [
      { label: "6 vague terms", tone: "amber" },
      { label: "1 conflict", tone: "maroon" },
      { label: "₹ budget", tone: "neutral" },
    ],
    summary: "Timestamps, emoji, ₹ budget, smart quotes & timeline contradiction",
    text: `[12/29, 7:15 PM] Rohan (Client): Hey! 🚀 Need a “modern”, user-friendly booking portal for our yoga studio — budget is around ₹45k.\n[12/29, 7:16 PM] Rohan (Client): Must have online class booking, Razorpay checkout, and a clean instructor profile page like Mindbody.\n[12/29, 7:17 PM] Rohan (Client): Ideally need it live next Friday, though honestly flexible on launch date if copy takes longer.`,
    sampleReply: `[12/30, 10:12 AM] Rohan (Client): Confirmed! Budget is locked at ₹45,000 all-inclusive and our firm launch date is 25 Jan 2027.\n[12/30, 10:13 AM] Rohan (Client): By Mindbody I meant an online class booking calendar with automated WhatsApp reminders, plus a simple UPI payment link.\n[12/30, 10:14 AM] Rohan (Client): We will provide all studio photos and instructor bios by Jan 5, and sign-off means class booking and payment work end-to-end on mobile.`,
  },
];
