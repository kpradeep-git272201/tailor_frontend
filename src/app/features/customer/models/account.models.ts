/**
 * My Account models: profile edits, measurements, preferences, notifications,
 * help & support and legal documents.
 *
 * Datasets:
 * - measurements/measurement-templates.json — measurement fields per article
 * - settings/app-preferences.json           — languages and notification categories
 * - support/help-center.json                — contact details, FAQs, complaint categories
 * - legal/legal-documents.json              — Privacy Policy, Terms & Conditions
 * - localStorage                            — the user's measurements, preferences, notification read
 *                                             state and support requests, until the account APIs exist
 *
 * Future API (see docs/project-analysis/API_CONTRACTS.md): PATCH /api/v1/me,
 * /api/v1/me/measurements, /api/v1/me/preferences, /api/v1/me/notifications,
 * /api/v1/support/tickets, DELETE /api/v1/me.
 */

/* ------------------------------------------------------------------ Profile */

/** What the profile form saves. The mobile number is the verified login and is not edited here. */
export interface ProfileUpdate {
  name: string;
  email: string;
  /** Data URL of the resized photo; null removes it. */
  photoUrl: string | null;
}

/* ------------------------------------------------------------- Measurements */

export type MeasurementUnit = 'in' | 'cm';

/** One measurement of an article, e.g. Chest (inches). */
export interface MeasurementField {
  id: string;
  label: string;
  /** How to take it, shown under the field. */
  hint: string;
  required: boolean;
  /** Allowed range in inches; converted for centimetres (number fields). */
  minIn: number;
  maxIn: number;
  /** `number` (default): a length in the chosen unit. `choice`: one of `options` (e.g. fit). */
  type?: 'number' | 'choice';
  options?: string[];
  /** Section of the form, e.g. "Upper body". */
  group?: string;
  /** Example value shown in the empty input. */
  placeholder?: string;
}

/**
 * measurements/measurement-templates.json: the fields of one article, versioned.
 * A changed template is a new version (new `templateId`); older versions stay
 * (`status: retired`) so measurements taken with them still show correctly.
 */
export interface MeasurementTemplate {
  /** e.g. "shirt-v2"; defaults to "<articleId>-v<version>". */
  templateId?: string;
  /** Defaults to 1. */
  version?: number;
  /** Retired versions are kept for old records; new measurements use the highest active one. */
  status?: 'active' | 'retired';
  articleId: string;
  articleName: string;
  fields: MeasurementField[];
}

/** A saved set of measurements for one article, e.g. "My regular fit" for Shirt. */
export interface MeasurementProfile {
  id: string;
  userId: string;
  articleId: string;
  /** Name the user gives it, e.g. "Me", "Dad", "Slim fit". */
  name: string;
  unit: MeasurementUnit;
  /** Field id → value in `unit`; optional fields may be missing. */
  values: Record<string, number>;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface MeasurementInput {
  articleId: string;
  name: string;
  unit: MeasurementUnit;
  values: Record<string, number | null>;
  notes: string;
}

/* -------------------------------------------------------------- Preferences */

export type NotificationCategory = 'order' | 'tailor' | 'measurement' | 'trial' | 'delivery';

export interface LanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
  /** False until the app is translated into it. */
  isAvailable: boolean;
}

export interface NotificationCategoryOption {
  id: NotificationCategory;
  label: string;
  description: string;
}

/** settings/app-preferences.json */
export interface AppPreferenceSettings {
  defaultLanguage: string;
  languages: LanguageOption[];
  notificationCategories: NotificationCategoryOption[];
}

/** The user's choices. */
export interface UserPreferences {
  language: string;
  /** In-app updates to show, per category. */
  notifications: Record<NotificationCategory, boolean>;
}

/* ------------------------------------------------------------ Notifications */

/** An update about an order, built from its status history. */
export interface AppNotification {
  /** Stable id: order id + event. */
  id: string;
  category: NotificationCategory;
  title: string;
  message: string;
  /** ISO 8601 timestamp of the event. */
  at: string;
  orderId: string;
  read: boolean;
}

/* ---------------------------------------------------------- Help & Support */

export interface SupportContact {
  /** E.164 phone number, or null when not offered. */
  phone: string | null;
  email: string | null;
  /** E.164 number for WhatsApp, or null. */
  whatsapp: string | null;
  hours: string;
}

export interface FaqItem {
  id: string;
  category: string;
  question: string;
  answer: string;
}

export interface ComplaintCategory {
  id: string;
  label: string;
}

/** support/help-center.json */
export interface HelpCenterContent {
  contact: SupportContact;
  faqs: FaqItem[];
  complaintCategories: ComplaintCategory[];
}

export type SupportTicketStatus = 'submitted' | 'in_progress' | 'resolved';

/** An order-related complaint raised by the user. */
export interface SupportTicket {
  id: string;
  /** Short reference, e.g. "SR-7F3K9Q2M". */
  ticketNumber: string;
  userId: string;
  orderId: string;
  orderNumber: string;
  categoryId: string;
  categoryLabel: string;
  description: string;
  status: SupportTicketStatus;
  createdAt: string;
}

export interface SupportTicketInput {
  orderId: string;
  categoryId: string;
  description: string;
}

/* -------------------------------------------------------------------- Legal */

export interface LegalSection {
  heading: string;
  body: string;
}

/** legal/legal-documents.json */
export interface LegalDocument {
  id: 'privacy' | 'terms';
  title: string;
  version: string;
  /** yyyy-MM-dd */
  lastUpdated: string;
  sections: LegalSection[];
}
