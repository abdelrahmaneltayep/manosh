// Starting templates for a new quote form (Phase 4). The widget always asks for
// email, company, quantity and a note; these add the extra fields. Pure.
import { normalizeFields, type QuoteFormField } from "./quote-form";

export interface QuoteFormTemplate {
  id: "simple" | "wholesale" | "blank";
  name: string;
  description: string;
  /** Default form name. */
  formName: string;
  fields: QuoteFormField[];
}

export const QUOTE_FORM_TEMPLATES: QuoteFormTemplate[] = [
  {
    id: "simple",
    name: "Simple quote request",
    description: "Email, company, quantity and a note, plus a phone number, a date needed by and an optional file.",
    formName: "Request a quote",
    fields: normalizeFields([
      { type: "phone", label: "Phone", required: false },
      { type: "date", label: "Needed by", required: false },
      { type: "file", label: "Drawing or spec", required: false, help: "Optional. PDF, image, CSV, Excel or Word, up to 5 MB." },
    ]),
  },
  {
    id: "wholesale",
    name: "Wholesale application",
    description: "For new trade buyers: business name, tax or resale number, website, phone, expected volume and a resale certificate.",
    formName: "Wholesale application",
    fields: normalizeFields([
      { type: "text", label: "Business name", required: true },
      { type: "text", label: "Tax or resale number", required: true },
      { type: "text", label: "Website", required: false },
      { type: "phone", label: "Phone", required: false },
      { type: "dropdown", label: "Expected monthly orders", required: false, options: ["Under 1,000", "1,000 to 5,000", "5,000 to 20,000", "Over 20,000"] },
      { type: "file", label: "Resale certificate", required: false, help: "PDF or image, up to 5 MB." },
    ]),
  },
  {
    id: "blank",
    name: "Blank form",
    description: "Only email, company, quantity and a note. Add your own fields next.",
    formName: "Quote form",
    fields: [],
  },
];

export function templateById(id: string | null | undefined): QuoteFormTemplate {
  return QUOTE_FORM_TEMPLATES.find((t) => t.id === id) ?? QUOTE_FORM_TEMPLATES[0];
}
