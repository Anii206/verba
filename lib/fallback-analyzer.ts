import type {
  AnalyzeDraftResponse,
  ClientQuestion,
  DraftRequirement,
} from "./schemas";

const VAGUE_REGEX =
  /\b(modern|simple|quickly|asap|clean|nice|fast|soon|user[- ]friendly|responsive|affordable|budget[- ]friendly|cheap|reasonable|professional|flexible|eventually|maybe|probably|hopefully|tbd|etc\.?)\b|around\s*[₹$€£~]?\s*\d+/i;

const LIKE_REF_REGEX =
  /\b(?:look|looks|feel|feels|something|similar|site|website|app|design|style)?\s*\blike\s+([A-Z][\w.-]+|that|this)\b/;

const CONCRETE_PATTERNS: Array<{
  pattern: RegExp;
  category: string;
  title: string;
}> = [
  { pattern: /\b(upi\s+payment\s+link|upi\s+checkout|\bupi\b)\b/i, category: "Payments", title: "UPI payment link" },
  { pattern: /\b(whatsapp\s+reminders?|automated\s+whatsapp)\b/i, category: "Notifications", title: "Automated WhatsApp reminders" },
  { pattern: /\b(google\s+maps\s+embed|google\s+maps)\b/i, category: "Integrations", title: "Google Maps embed" },
  { pattern: /\b(slack\s+alert|slack\s+notification)\b/i, category: "Integrations", title: "Overdue invoice Slack alerts" },
  { pattern: /\b(minimum[- ]order\s+calculator|cart\s+calculator)\b/i, category: "Core Features", title: "Wholesale minimum-order calculator" },
  { pattern: /\b(auth|login|sign ?up|sso|accounts?)\b/i, category: "Authentication", title: "User authentication & accounts" },
  { pattern: /\b(stripe|paypal|razorpay|checkout|payment|billing|invoice|subscription)\b/i, category: "Payments", title: "Payment & billing integration" },
  { pattern: /\b(booking|calendar|appointment|schedul\w*)\b/i, category: "Core Features", title: "Booking & scheduling flow" },
  { pattern: /\b(dashboard|analytics|metrics|reporting|admin panel)\b/i, category: "Dashboard & Admin", title: "Analytics & management dashboard" },
  { pattern: /\b(landing page|marketing site|homepage|website|web app|portal|storefront)\b/i, category: "Web Platform", title: "Website / web platform" },
  { pattern: /\b(contact form|lead form|inquiry|newsletter|crm)\b/i, category: "Lead Capture", title: "Contact & lead capture form" },
  { pattern: /\b(profile page|instructor|directory|team page)\b/i, category: "Content & Pages", title: "Profile & directory pages" },
  { pattern: /\b(gallery|portfolio|media|photo showcase)\b/i, category: "Content & Media", title: "Media gallery & showcase" },
  { pattern: /\b(blog|cms|articles|content)\b/i, category: "Content", title: "Content & CMS pages" },
  { pattern: /\b(mobile|ios|android)\b/i, category: "Platform", title: "Mobile experience support" },
  { pattern: /\b(api|webhook|integration|sync|export|csv|pdf)\b/i, category: "Integrations", title: "External integrations & export" },
  { pattern: /\b(search|filter|catalog|inventory|product)\b/i, category: "Catalog & Search", title: "Product catalog & filtering" },
];

const TIMELINE_EXPLICIT_REGEX =
  /\b(\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{2,4}|\d+\s*(?:days?|weeks?|months?)|by\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s*\d{0,2}|q[1-4]\s*\d{0,4}|end of (?:this|next)\s+(?:week|month)|next\s+(?:monday|tuesday|wednesday|thursday|friday|month|quarter))\b/i;

const TARGET_USER_REGEX =
  /\bfor\s+([a-z0-9 ,&-]{3,45}?)(?=[.,;\n]|who|that|with|to|$)/i;

const CONTENT_OWNERSHIP_REGEX =
  /\b(we will provide|we'll provide|we have|client team will supply|client will supply|our (?:founder|designer|product designer) is (?:supplying|writing)|copy is ready|brand guide|figma|photos ready|assets ready|need copywriting|write the copy)\b/i;

const ACCEPTANCE_REGEX =
  /\b(acceptance criteria|definition of done|must pass|wcag|lighthouse|99\.9%|conversion|kpi|sign[- ]off(?:\s+(?:means|requires))?)\b/i;

function splitClauses(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 6);
}

function deriveVagueNounTitle(clause: string): { title: string; category: string } {
  if (/\b(asap|soon|quickly|live|launch|deadline)\b/i.test(clause)) {
    return { title: "Launch timeline expectations", category: "Timeline" };
  }
  if (/\b(fast|speed|load|performance)\b/i.test(clause)) {
    return { title: "Performance & page speed target", category: "Performance" };
  }
  if (/\b(responsive|mobile)\b/i.test(clause)) {
    return { title: "Responsive layout breakpoints", category: "Platform & UX" };
  }
  if (/\b(affordable|budget|cost|price)\b/i.test(clause)) {
    return { title: "Budget & pricing constraints", category: "Budget & Scope" };
  }
  if (/\b(simple|user[- ]friendly|easy|intuitive)\b/i.test(clause)) {
    return { title: "Usability & UX simplicity", category: "Design & UX" };
  }
  if (/\b(etc\.?)\b/i.test(clause)) {
    return { title: "Unspecified additional features", category: "Scope Boundaries" };
  }
  if (/\b(modern|clean|nice|professional)\b/i.test(clause) || LIKE_REF_REGEX.test(clause)) {
    return { title: "Visual aesthetic & reference style", category: "Design & UX" };
  }
  return { title: "General scope expectations", category: "Design & Expectations" };
}

function stripChatPrefix(clause: string): string {
  return clause
    .replace(/^\[[^\]]+\]\s*[^:]{1,40}:\s*/i, "")
    .replace(/^[-•*\d.)\s]+/, "")
    .replace(/[.!?]+$/, "")
    .trim();
}

function summarizeGoal(text: string, matchedTitles: string[]): string {
  const substantive = splitClauses(text)
    .map(stripChatPrefix)
    .find(
      (c) =>
        c.length >= 16 &&
        !/^(hi|hey|hello|hi team|thanks|thank you)\b/i.test(c)
    );

  if (matchedTitles.length > 0 && substantive && substantive.length > 90) {
    return `Deliver ${matchedTitles.slice(0, 2).join(" and ").toLowerCase()}`;
  }
  if (substantive) {
    return substantive;
  }
  if (matchedTitles.length > 0) {
    return `Deliver ${matchedTitles.slice(0, 2).join(" and ").toLowerCase()}`;
  }
  return "To be confirmed";
}

export function runDeterministicFallback(text: string): AnalyzeDraftResponse {
  const rounds = text
    .split(/\n{2,}/)
    .map((r) => r.trim())
    .filter(Boolean);
  const latestRound = rounds[rounds.length - 1] ?? text;

  const clauses = splitClauses(text);
  const requirements: DraftRequirement[] = [];
  const deliverables: string[] = [];
  const seenIndex = new Map<string, number>();

  for (const clause of clauses) {
    const matchedConcreteList = CONCRETE_PATTERNS.filter((c) => c.pattern.test(clause));
    const hasVague = VAGUE_REGEX.test(clause) || LIKE_REF_REGEX.test(clause);

    if (matchedConcreteList.length > 0) {
      for (const matchedConcrete of matchedConcreteList) {
        const dedupeKey = matchedConcrete.title.toLowerCase();
        const existingIdx = seenIndex.get(dedupeKey);
        const nextStatus: DraftRequirement["status"] = hasVague
          ? "Unclear"
          : "Confirmed";
        const nextNote = hasVague
          ? "Concrete feature named, but paired with vague quality or timeline terms."
          : "Explicitly requested in the client message.";

        if (existingIdx !== undefined) {
          // Allow later clear/confirmed clauses to upgrade earlier Unclear items
          if (
            requirements[existingIdx].status !== "Confirmed" &&
            nextStatus === "Confirmed"
          ) {
            requirements[existingIdx] = {
              title: matchedConcrete.title,
              category: matchedConcrete.category,
              status: "Confirmed",
              quote: clause,
              note: "Clarified and confirmed in follow-up client message.",
            };
          }
          continue;
        }

        seenIndex.set(dedupeKey, requirements.length);
        requirements.push({
          title: matchedConcrete.title,
          category: matchedConcrete.category,
          status: nextStatus,
          quote: clause,
          note: nextNote,
        });
        deliverables.push(matchedConcrete.title);
      }
    } else if (hasVague) {
      const { title, category } = deriveVagueNounTitle(clause);
      const dedupeKey = title.toLowerCase();
      if (seenIndex.has(dedupeKey)) continue;
      seenIndex.set(dedupeKey, requirements.length);

      requirements.push({
        title,
        category,
        status: "Unclear",
        quote: clause,
        note: "Contains subjective or unmeasurable phrasing that requires concrete criteria.",
      });
    }
  }

  if (requirements.length === 0 && clauses.length > 0) {
    requirements.push({
      title: "Initial project request",
      category: "Core Request",
      status: "Unclear",
      quote: clauses[0],
      note: "High-level request without detailed functional specifications.",
    });
  }

  const latestTimelineMatch = latestRound.match(TIMELINE_EXPLICIT_REGEX);
  const latestHasHedging =
    /\b(flexible|eventually|if possible|maybe|tbd|soon|asap)\b/i.test(
      latestRound
    );
  const fallbackTimelineMatch = text.match(TIMELINE_EXPLICIT_REGEX);
  const fallbackHasHedging =
    /\b(flexible|eventually|if possible|maybe|tbd|soon|asap)\b/i.test(text);

  const timelineMatch =
    latestTimelineMatch && !latestHasHedging
      ? latestTimelineMatch
      : fallbackTimelineMatch && !fallbackHasHedging
      ? fallbackTimelineMatch
      : null;

  const targetMatch = text.match(TARGET_USER_REGEX);
  const contentMatch =
    latestRound.match(CONTENT_OWNERSHIP_REGEX) ??
    text.match(CONTENT_OWNERSHIP_REGEX);
  const acceptanceMatch =
    latestRound.match(ACCEPTANCE_REGEX) ?? text.match(ACCEPTANCE_REGEX);

  const uniqueDeliverables = Array.from(new Set(deliverables));

  const confirmedClauses = requirements
    .filter((r) => r.status === "Confirmed")
    .map((r) => r.title);

  const goal = summarizeGoal(text, uniqueDeliverables);

  const scope =
    confirmedClauses.length > 0
      ? confirmedClauses.join("; ")
      : "To be confirmed";

  const timeline = timelineMatch ? timelineMatch[0].trim() : "To be confirmed";
  const target_users = targetMatch ? targetMatch[1].trim() : "To be confirmed";
  const content_ownership = contentMatch
    ? `Client note: "${contentMatch[0].trim()}"`
    : "To be confirmed";
  const acceptance_criteria = acceptanceMatch
    ? `Mentioned: "${acceptanceMatch[0].trim()}"`
    : "To be confirmed";

  if (timeline === "To be confirmed") {
    requirements.push({
      title: "Concrete launch timeline & milestones",
      category: "Timeline",
      status: "Missing",
      quote: "",
      note: "No specific target date or sprint duration was provided.",
    });
  } else if (rounds.length > 1) {
    requirements.push({
      title: "Concrete launch timeline & milestones",
      category: "Timeline",
      status: "Confirmed",
      quote: timeline,
      note: "Explicit target date confirmed in client reply.",
    });
  }
  if (content_ownership === "To be confirmed") {
    requirements.push({
      title: "Copy, imagery & brand asset ownership",
      category: "Content & Assets",
      status: "Missing",
      quote: "",
      note: "Unclear whether the client provides final copy/media or needs creation.",
    });
  }
  if (acceptance_criteria === "To be confirmed") {
    requirements.push({
      title: "Measurable acceptance & sign-off criteria",
      category: "Quality & Sign-off",
      status: "Missing",
      quote: "",
      note: "No objective testing, performance, or launch sign-off criteria stated.",
    });
  }

  const questions: ClientQuestion[] = [];

  if (timeline === "To be confirmed") {
    questions.push({
      priority: "High",
      question:
        "What is your exact target launch date, and are there interim milestones we need to hit?",
      reason: "Timeline is currently unconfirmed or relies on relative terms like 'ASAP'/'soon'.",
    });
  }
  if (content_ownership === "To be confirmed") {
    questions.push({
      priority: "High",
      question:
        "Who will supply the final written copy, product images, logos, and brand guidelines?",
      reason: "Content delays are the most common blocker when ownership is undefined.",
    });
  }
  if (acceptance_criteria === "To be confirmed") {
    questions.push({
      priority: "Medium",
      question:
        "What must be true for you to sign off on the finished project (key user flows, browser/mobile checks, or performance targets)?",
      reason: "Defines clear completion criteria before development begins.",
    });
  }
  if (target_users === "To be confirmed") {
    questions.push({
      priority: "Medium",
      question:
        "Who are the primary end users and internal admins, and what is their main goal on the site?",
      reason: "Target audience details were not explicitly specified.",
    });
  }
  if (VAGUE_REGEX.test(text) || LIKE_REF_REGEX.test(text)) {
    questions.push({
      priority: "Medium",
      question:
        "Could you share 2–3 reference links and specify what you want to adopt vs. avoid from each?",
      reason: "Resolves subjective styling and benchmark phrases found in your message.",
    });
  }
  if (/\betc\.?\b/i.test(text)) {
    questions.push({
      priority: "High",
      question:
        "You mentioned 'etc.' — could you list every remaining feature or page you expect in v1?",
      reason: "Prevents unstated scope assumptions from turning into unpaid change requests.",
    });
  }

  return {
    requirements,
    brief: {
      goal,
      target_users,
      scope,
      deliverables:
        uniqueDeliverables.length > 0 ? uniqueDeliverables : ["To be confirmed"],
      timeline,
      content_ownership,
      acceptance_criteria,
    },
    client_questions: questions,
  };
}
