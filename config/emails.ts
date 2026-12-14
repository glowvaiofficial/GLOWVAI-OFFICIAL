// Every department routes to the one real company mailbox until separate glowvai.in mailboxes exist.
export const departmentEmails = [
  { key: "contact", label: "General enquiries", email: "glowvai.official@gmail.com", for: "Anything not listed below" },
  { key: "support", label: "Orders and delivery", email: "glowvai.official@gmail.com", for: "Order status, missing items, delivery problems" },
  { key: "returns", label: "Returns and refunds", email: "glowvai.official@gmail.com", for: "Return requests, refund status" },
  { key: "partners", label: "Partners and brands", email: "glowvai.official@gmail.com", for: "Partner stores, brands, suppliers, riders" },
  { key: "careers", label: "Careers", email: "glowvai.official@gmail.com", for: "Jobs and internships" },
  { key: "press", label: "Press and media", email: "glowvai.official@gmail.com", for: "Interviews, media kit, quotes" },
  { key: "privacy", label: "Privacy and data", email: "glowvai.official@gmail.com", for: "Access or delete your data" },
  { key: "grievance", label: "Grievance officer", email: "glowvai.official@gmail.com", for: "Complaints under the e-commerce rules" },
] as const;

export const emailFor = (key: (typeof departmentEmails)[number]["key"]) =>
  departmentEmails.find((d) => d.key === key)!.email;
