/**
 * Certificate tracks. Must match `CertDomain` in the backend
 * (src/modules/certificates/schemas/certificate-request.schema.ts).
 * Previously the admin only knew 6 of the 10 tracks, so requests for the others
 * showed an empty "Domain" cell and could not be issued directly.
 */
export const CERTIFICATE_DOMAINS = [
  { value: "web-dev", label: "Web Development" },
  { value: "app-dev", label: "App Development" },
  { value: "cloud", label: "Cloud Computing" },
  { value: "devops", label: "DevOps Engineering" },
  { value: "machine-learning", label: "Machine Learning" },
  { value: "data-science", label: "Data Science" },
  { value: "frontend-engineering", label: "Frontend Engineering" },
  { value: "ai-engineering", label: "AI Engineering" },
  { value: "fullstack-engineering", label: "Full Stack Engineering" },
  { value: "uidesign", label: "UI Design" },
] as const;

export type CertificateDomain = (typeof CERTIFICATE_DOMAINS)[number]["value"];

export const getDomainLabel = (domain: string): string =>
  CERTIFICATE_DOMAINS.find((d) => d.value === domain)?.label ?? domain;
