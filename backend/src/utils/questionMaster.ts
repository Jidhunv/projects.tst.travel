// Shared constants for the question master: stage names, answer types, key prefixes.

// Prospecting is the account questionnaire on the Leads page. It has a mandatory switch like the deal stages.
export const ALL_STAGE_NAMES = ['Prospecting', 'Customer engagement', 'Demonstration', 'Proposal', 'Negotiation', 'Closed-Won', 'Handover', 'Closed-Lost'];

export const QTYPES = ['text', 'number', 'currency', 'date', 'select', 'yesno', 'contact', 'product', 'productMulti', 'attendees', 'attendance'];

// Prefix used when a new question's key is generated (e.g. QUAL-7K2X).
export const STAGE_PREFIX: Record<string, string> = {
  Prospecting: 'PRO',
  'Customer engagement': 'QUAL',
  Demonstration: 'DEMO',
  Proposal: 'PROP',
  Negotiation: 'NEG',
  'Closed-Won': 'WON',
  Handover: 'HAND',
  'Closed-Lost': 'LOST',
};
