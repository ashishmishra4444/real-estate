export interface KnowledgeArticle {
  id: string;
  title: string;
  category:
    | "Leases"
    | "Pricing & Deposits"
    | "Payments"
    | "Applications"
    | "Search & Map"
    | "Managers";
  tags: string[];
  content: string;
}

export interface KnowledgeSearchResult {
  id: string;
  title: string;
  category: KnowledgeArticle["category"];
  content: string;
  score: number;
}

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "can",
  "do",
  "does",
  "for",
  "from",
  "get",
  "how",
  "i",
  "in",
  "is",
  "it",
  "me",
  "my",
  "of",
  "on",
  "or",
  "our",
  "should",
  "the",
  "their",
  "this",
  "to",
  "was",
  "we",
  "what",
  "when",
  "where",
  "which",
  "who",
  "why",
  "will",
  "with",
  "would",
  "you",
  "your",
]);

const KNOWLEDGE_BASE: KnowledgeArticle[] = [
  {
    id: "lease-11-months",
    title: "11-Month Indian Residential Leases & Agreement PDFs",
    category: "Leases",
    tags: [
      "lease",
      "11",
      "month",
      "months",
      "eleven",
      "duration",
      "tenure",
      "agreement",
      "pdf",
      "download",
      "contract",
      "registration",
      "stamp",
      "duty",
      "start",
      "end",
      "date",
    ],
    content: [
      "Standard Rentora residential leases in India have a fixed tenure of 11 months.",
      "Why 11 months? Under India's Registration Act, 1908, rental agreements of 12 months or longer require mandatory sub-registrar registration and higher stamp duty. An 11-month leave-and-license/residential lease is the standard Indian practice to keep onboarding simple, fast, and cost-effective for both tenants and landlords.",
      "How dates work on Rentora: When a manager approves a tenant's application, Rentora automatically creates the lease inside an ACID database transaction with startDate set to the approval date and endDate set to exactly 11 months later.",
      "Digital Agreement PDFs: Both the tenant and the property manager can download a branded Rentora Lease Agreement PDF directly from their dashboard (Residences / Applications for tenants, Property Tenants / Leases for managers). The PDF summarizes the property, tenant, manager, 11-month dates, monthly rent, and security deposit in ₹ INR.",
    ].join(" "),
  },
  {
    id: "move-in-deposit",
    title: "Move-In Cost & Refundable Security Deposit Policy",
    category: "Pricing & Deposits",
    tags: [
      "move-in",
      "move",
      "cost",
      "total",
      "security",
      "deposit",
      "refund",
      "refundable",
      "fee",
      "application",
      "brokerage",
      "charge",
      "first",
      "month",
      "rent",
      "end",
      "deduction",
    ],
    content: [
      "Move-In Cost formula on Rentora: Total Move-In Cost = 1st Month Rent (pricePerMonth) + Refundable Security Deposit (securityDeposit).",
      "No Application Fee: Rentora charges ZERO application fee. Tenants never pay an extra fee to submit a rental application or browse listings.",
      "What happens to the Security Deposit? The security deposit is held as protection against unpaid rent or property damage beyond normal wear and tear. It is NOT rent and is refundable at the end of the 11-month lease term when the tenant vacates and hands over the property in good condition.",
      "How refunds are handled: Any agreed deductions for actual unpaid dues or documented damage are settled transparently between the tenant and property manager at move-out, and the remaining balance is refunded to the tenant. Because Rentora tracks payments in Test Mode during development, refund transfers are coordinated directly with the manager after lease completion.",
    ].join(" "),
  },
  {
    id: "razorpay-payments",
    title: "Razorpay Rent Payments, Cycles & Receipts",
    category: "Payments",
    tags: [
      "pay",
      "payment",
      "razorpay",
      "upi",
      "card",
      "netbanking",
      "wallet",
      "emi",
      "inr",
      "rupee",
      "receipt",
      "invoice",
      "pdf",
      "verify",
      "signature",
      "transaction",
      "month",
      "cycle",
      "due",
      "history",
      "bill",
      "test",
    ],
    content: [
      "All payments on Rentora are processed in Indian Rupees (₹ INR) through Razorpay (Test Mode in the current environment).",
      "Supported payment methods: UPI, debit/credit Cards, Netbanking, Wallets, EMI, and Pay Later options presented by Razorpay Checkout.",
      "Month 1 vs Months 2–11: Immediately after an application is approved, Rentora generates the Month 1 Move-In pending bill (1st Month Rent + Refundable Security Deposit). After Month 1 is paid, Months 2 through 11 are billed as monthly rent equal to the lease's monthly rent amount, for a total of 11 payment cycles.",
      "Security & Verification: Rentora always calculates the exact payable amount on the backend directly from PostgreSQL (never trusting an amount from the browser). After Checkout finishes, the backend verifies Razorpay's cryptographic HMAC signature before marking the payment as Paid.",
      "Receipt PDFs: Once a payment is verified as Paid, tenants can view it in their payment history and download a branded Rentora Payment Receipt PDF directly from the dashboard.",
    ].join(" "),
  },
  {
    id: "applications-approval",
    title: "Tenant Application, Approval & Reapply Rules",
    category: "Applications",
    tags: [
      "apply",
      "application",
      "approve",
      "approved",
      "approval",
      "deny",
      "denied",
      "reject",
      "rejected",
      "pending",
      "status",
      "duplicate",
      "reapply",
      "again",
      "submit",
      "flow",
      "process",
      "rule",
    ],
    content: [
      "How to apply: Signed-in tenants can open any property listing (/search/[id]) and submit a rental application with their name, email, phone number, and optional message. There is no application fee.",
      "Application statuses: Every application starts as Pending. The property manager reviews it and sets it to Approved or Denied.",
      "Duplicate application protection: A tenant cannot submit a second application for the same property if they already have a Pending or Approved application (the server returns a 409 Conflict error). If an application was Denied, the tenant IS allowed to reapply for that property later.",
      "What happens on Approval: When a manager approves a Pending application, Rentora runs an atomic ACID transaction with row-level locking (preventing duplicate leases from double-clicks). It automatically: (1) creates the 11-month Lease, (2) generates the Month 1 Pending Move-In bill (rent + security deposit), (3) links the tenant to the property as a resident, and (4) updates the application status to Approved.",
    ].join(" "),
  },
  {
    id: "search-map-guide",
    title: "Property Search, Radius & Map Guide",
    category: "Search & Map",
    tags: [
      "search",
      "map",
      "mapbox",
      "radius",
      "50",
      "km",
      "city",
      "state",
      "india",
      "filter",
      "beds",
      "bhk",
      "amenities",
      "favorite",
      "favorites",
      "save",
      "heart",
      "explore",
      "discover",
      "find",
      "browse",
    ],
    content: [
      "City vs State vs All India search: When you search for a specific city on /search, Rentora uses PostGIS geospatial search with a 50 km radius around that city's coordinates. When you search for a state (region) or 'India' (country), Rentora filters across that entire state or all listings nationwide instead of applying a 50 km radius.",
      "Filters & Autocomplete: The /search page supports location autocomplete and filters for monthly rent range (₹), bedrooms (BHK), bathrooms, property type (Rooms, Tinyhouse, Apartment, Villa, Townhouse, Cottage), square footage, and amenities.",
      "Favorites: Signed-in tenants can tap the heart icon on property cards to save listings to their Favorites page and easily compare homes later.",
      "Explore & Discover: Use /explore and /discover to browse curated cities and property collections before jumping into the interactive Mapbox map view. You can also ask Rentora AI to search properties and click the 'Open in Map Search' button below its reply.",
    ].join(" "),
  },
  {
    id: "manager-guide",
    title: "Manager Listing & Tenant Management Guide",
    category: "Managers",
    tags: [
      "manager",
      "landlord",
      "owner",
      "create",
      "add",
      "list",
      "listing",
      "property",
      "amenities",
      "highlights",
      "multi-select",
      "photo",
      "upload",
      "tenant",
      "tenants",
      "manage",
      "dashboard",
      "review",
    ],
    content: [
      "Creating a property listing: Signed-in managers can add a new rental property from the Manager Dashboard ('New Property'). Fill in the title, description, monthly rent and security deposit in ₹ INR, beds, baths, square feet, property type, address/city/state, photos, and rules like pets allowed or parking included.",
      "Multi-select Amenities & Highlights: Managers can pick multiple amenities (e.g., WiFi, AirConditioning, Gym, Pool, Parking, PetsAllowed) and property highlights when creating a listing so tenants can find it accurately through filters and Rentora AI.",
      "Reviewing Applications: From the Manager Applications page, managers see incoming Pending applications for their own properties and can Approve or Deny each one. Approving automatically creates the 11-month lease and Month 1 Move-In bill.",
      "Viewing Tenants & Leases: From the Manager Properties dashboard, managers can open any property to view its active tenants, 11-month lease start/end dates, payment statuses, and download the Lease Agreement PDF.",
    ].join(" "),
  },
];

// Simple stemmer so plurals/common endings still match
function normalizeToken(word: string): string {
  let w = word.toLowerCase().trim();
  if (w.length > 4 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token))
    .map(normalizeToken);
}

// Precompute article term stats once at server startup (fast & zero DB/API cost)
interface IndexedArticle {
  article: KnowledgeArticle;
  titleTokens: Set<string>;
  tagTokens: Set<string>;
  contentFreq: Map<string, number>;
  contentLength: number;
}

const INDEXED_ARTICLES: IndexedArticle[] = KNOWLEDGE_BASE.map((article) => {
  const contentTokens = tokenize(article.content);
  const contentFreq = new Map<string, number>();
  for (const token of contentTokens) {
    contentFreq.set(token, (contentFreq.get(token) || 0) + 1);
  }
  return {
    article,
    titleTokens: new Set(tokenize(article.title)),
    tagTokens: new Set(article.tags.flatMap((tag) => tokenize(tag))),
    contentFreq,
    contentLength: Math.max(contentTokens.length, 1),
  };
});

const AVG_DOC_LENGTH =
  INDEXED_ARTICLES.reduce((sum, item) => sum + item.contentLength, 0) /
  INDEXED_ARTICLES.length;

// Document frequency for IDF weighting (rare words score higher than common words)
const DOC_FREQ = new Map<string, number>();
for (const item of INDEXED_ARTICLES) {
  const uniqueTerms = new Set<string>([
    ...item.titleTokens,
    ...item.tagTokens,
    ...item.contentFreq.keys(),
  ]);
  for (const term of uniqueTerms) {
    DOC_FREQ.set(term, (DOC_FREQ.get(term) || 0) + 1);
  }
}

/**
 * Retrieves top matching Rentora policy articles using weighted BM25 + tag/title scoring.
 * Runs 100% in memory — fast, deterministic, and uses zero Gemini API quota.
 */
export function searchKnowledgeBase(
  query: string,
  limit = 3,
): KnowledgeSearchResult[] {
  const queryTokens = [...new Set(tokenize(query))];
  if (queryTokens.length === 0) return [];

  const safeLimit = Math.min(Math.max(Math.floor(limit) || 3, 1), 3);
  const totalDocs = INDEXED_ARTICLES.length;
  const k1 = 1.2;
  const b = 0.75;

  const scored: KnowledgeSearchResult[] = INDEXED_ARTICLES.map((item) => {
    let score = 0;

    for (const term of queryTokens) {
      const df = DOC_FREQ.get(term) || 0;
      if (df === 0) continue;

      // Inverse Document Frequency: words appearing in fewer articles are more useful
      const idf = Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5));

      // Tag and title matches get strong boosts
      if (item.tagTokens.has(term)) {
        score += 5 * idf;
      }
      if (item.titleTokens.has(term)) {
        score += 3 * idf;
      }

      // BM25-style score for content body
      const tf = item.contentFreq.get(term) || 0;
      if (tf > 0) {
        const numerator = tf * (k1 + 1);
        const denominator =
          tf + k1 * (1 - b + b * (item.contentLength / AVG_DOC_LENGTH));
        score += idf * (numerator / denominator);
      }
    }

    return {
      id: item.article.id,
      title: item.article.title,
      category: item.article.category,
      content: item.article.content,
      score: Number(score.toFixed(3)),
    };
  });

  return scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, safeLimit);
}
