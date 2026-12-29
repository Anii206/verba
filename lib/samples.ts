export interface SampleRequest {
  id: string;
  label: string;
  channel: string;
  summary: string;
  text: string;
}

export const SAMPLE_REQUESTS: SampleRequest[] = [
  {
    id: "whatsapp",
    label: "Vague WhatsApp Message",
    channel: "WhatsApp",
    summary: "Short casual chat packed with subjective terms & missing specs",
    text: `Hey! We need a modern, clean website for our dental clinic ASAP. Something simple and user-friendly like Airbnb's booking feel, with a contact form, gallery, etc. Needs to look professional on mobile and load fast. Can we get this live soon?`,
  },
  {
    id: "startup-email",
    label: "Rushed Startup Email",
    channel: "Email",
    summary: "Concrete features mixed with ambiguous quality & delivery targets",
    text: `Hi team — we're launching our B2B invoice tool for freelance designers and need a responsive web app built quickly. Must-haves: Stripe checkout for monthly subscriptions, a client portal with login, and an analytics dashboard showing unpaid invoices. Keep the UI clean and fast, similar to Stripe's style. Let's aim to ship within 4 weeks if possible, and we'll figure out copy and onboarding emails along the way.`,
  },
  {
    id: "freelance-brief",
    label: "Incomplete Freelance Brief",
    channel: "Project Note",
    summary: "Partial deliverables with unclear ownership & sign-off criteria",
    text: `Looking for an affordable redesign of our boutique coffee roastery storefront. Target users are wholesale cafe buyers and direct subscribers. Deliverables: homepage redesign, wholesale inquiry form, product catalog with roast filters, and Shopify checkout integration. We want a nice, modern aesthetic like Blue Bottle, mobile responsive, etc. We already have product photography ready, and we'd like to launch before October 15.`,
  },
  {
    id: "messy-whatsapp-inr",
    label: "Messy WhatsApp + ₹ Budget",
    channel: "WhatsApp Export",
    summary: "Timestamps, emoji, ₹ budget, smart quotes & timeline contradiction",
    text: `[12/29, 7:15 PM] Rohan (Client): Hey! 🚀 Need a “modern”, user-friendly booking portal for our yoga studio — budget is around ₹45k.\n[12/29, 7:16 PM] Rohan (Client): Must have online class booking, Razorpay checkout, and a clean instructor profile page like Mindbody.\n[12/29, 7:17 PM] Rohan (Client): Ideally need it live next Friday, though honestly flexible on launch date if copy takes longer.`,
  },
];
