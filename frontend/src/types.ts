export type Role = "super" | "provincial";

export type FeeState = "not_set" | "no_fee" | "unpaid" | "partial" | "paid";

export interface Admin {
  id: number;
  name: string;
  email: string;
  role: Role;
  roleLabel: string;
  province: number | null;
  provinceName: string;
  isActive: boolean;
  mustChangePassword: boolean;
  dateJoined: string;
  lastLogin: string | null;
}

export interface PublicSettings {
  orgName: string;
  abbreviation: string;
  membershipFeeCents: number;
  membershipTermMonths: number;
  playerRegistrationFeeCents: number;
  teamRegistrationFeeCents: number;
  organisationRegistrationFeeCents: number;
  supportEmail: string;
  supportPhone: string;
}

export interface Settings extends PublicSettings {
  updatedAt: string;
}

export interface SessionResponse {
  setupRequired: boolean;
  authenticated: boolean;
  admin: Admin | null;
  settings: PublicSettings;
  csrfToken: string;
}

export interface Province {
  id: number;
  name: string;
  slug: string;
  administratorCount: number;
  memberCount: number;
  teamCount: number;
  codeCount: number;
}

export interface District {
  id: number;
  name: string;
  province: number;
  provinceName: string;
  municipalityCount: number;
}

export interface Municipality {
  id: number;
  name: string;
  district: number;
  districtName: string;
  province: number;
  provinceName: string;
}

export interface PaymentBrief {
  id: number;
  receiptNumber: string;
  category: string;
  amountCents: number;
  paidAt: string;
  method: string;
  voided: boolean;
}

export interface Member {
  id: number;
  membershipNumber: string;
  firstName: string;
  lastName: string;
  fullName: string;
  idType: string;
  idNumber: string;
  dateOfBirth: string | null;
  gender: string;
  nationality: string;
  phone: string;
  email: string;
  addressLine1: string;
  addressLine2: string;
  suburb: string;
  city: string;
  province: number;
  provinceName: string;
  district: number | null;
  districtName: string;
  municipality: number | null;
  municipalityName: string;
  startDate: string;
  expiryDate: string;
  status: "active" | "expired" | "inactive";
  deactivated: boolean;
  deactivatedReason: string;
  notes: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  paidCents: number;
  feeCents: number;
  feeState: FeeState;
  payments: PaymentBrief[];
}

export interface CodeRegistration {
  id: number;
  code: number;
  codeName: string;
  province: number;
  provinceName: string;
  affiliationFeeCents: number | null;
  teamFeeCents: number | null;
  playerFeeCents: number | null;
  resolvedAffiliationFeeCents: number | null;
  resolvedTeamFeeCents: number | null;
  resolvedPlayerFeeCents: number | null;
  active: boolean;
  registeredAt: string;
}

export interface SportingCode {
  id: number;
  name: string;
  slug: string;
  description: string;
  affiliationFeeCents: number | null;
  teamFeeCents: number | null;
  playerFeeCents: number | null;
  active: boolean;
  teamCount: number;
  playerCount: number;
  registeredProvinceIds: number[];
  registrations: CodeRegistration[];
  createdAt: string;
}

export interface Team {
  id: number;
  name: string;
  code: number;
  codeName: string;
  province: number;
  provinceName: string;
  district: number | null;
  districtName: string;
  municipality: number | null;
  municipalityName: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  feeCents: number | null;
  registeredAt: string;
  active: boolean;
  notes: string;
  playerCount: number;
  paidCents: number;
  feeState: FeeState;
  payments: PaymentBrief[];
  createdAt: string;
}

export interface Player {
  id: number;
  team: number;
  teamName: string;
  code: number;
  codeName: string;
  province: number;
  provinceName: string;
  firstName: string;
  lastName: string;
  gender: string;
  dateOfBirth: string | null;
  idNumber: string;
  phone: string;
  guardianName: string;
  guardianPhone: string;
  feeCents: number | null;
  registeredAt: string;
  active: boolean;
  paidCents: number;
  feeState: FeeState;
  payments: PaymentBrief[];
  createdAt: string;
}

export type RegistrationKind = "player" | "team" | "organisation";
export type RegistrationStatus = "pending" | "active" | "inactive" | "rejected";
export type RegistrationLevel =
  | ""
  | "national"
  | "provincial"
  | "districts"
  | "municipality"
  | "cluster"
  | "local"
  | "village"
  | "admin_level";

export interface PublicRegistrationProfile {
  reference: string;
  kind: RegistrationKind;
  kindLabel: string;
  displayName: string;
  status: RegistrationStatus;
  statusLabel: string;
  active: boolean;
  level: RegistrationLevel;
  levelLabel: string;
  provinceName: string;
  codeName: string;
  feeCents: number | null;
  createdAt: string;
  reviewedAt: string | null;
}

export interface Registration extends PublicRegistrationProfile {
  id: number;
  firstName: string;
  lastName: string;
  teamName: string;
  organisationName: string;
  email: string;
  phone: string;
  province: number;
  district: number | null;
  districtName: string;
  municipality: number | null;
  municipalityName: string;
  code: number | null;
  notes: string;
  reviewNotes: string;
  reviewedBy: number | null;
  reviewedByName: string;
  updatedAt: string;
}

export interface PublicReferenceData {
  provinces: Array<{ id: number; name: string }>;
  districts: Array<{ id: number; name: string; provinceId: number }>;
  municipalities: Array<{ id: number; name: string; districtId: number }>;
  codes: Array<{ id: number; name: string }>;
}

export interface GameEvent {
  id: number;
  name: string;
  code: number | null;
  codeName: string;
  province: number | null;
  provinceName: string;
  venue: string;
  startDate: string;
  endDate: string | null;
  status: string;
  description: string;
  scoresPublic: boolean;
  matchCount: number;
  createdAt: string;
}

export type ScoringMode = "aggregate" | "sets";

export interface MatchPeriod {
  id: number;
  label: string;
  homeScore: number;
  awayScore: number;
  order: number;
}

export interface Match {
  id: number;
  event: number;
  eventName: string;
  code: number;
  codeName: string;
  homeTeam: number;
  homeTeamName: string;
  awayTeam: number;
  awayTeamName: string;
  homeScore: number | null;
  awayScore: number | null;
  playedAt: string | null;
  stage: string;
  scoringMode: ScoringMode;
  periodLabel: string;
  clock: string;
  status: string;
  periods: MatchPeriod[];
  winner: string;
  createdAt: string;
  updatedAt: string | null;
}

export interface LiveMatch {
  id: number;
  event: number;
  eventName: string;
  eventStatus: string;
  venue: string;
  provinceName: string;
  codeName: string;
  homeTeamName: string;
  awayTeamName: string;
  homeScore: number | null;
  awayScore: number | null;
  playedAt: string | null;
  stage: string;
  scoringMode: ScoringMode;
  periodLabel: string;
  clock: string;
  status: string;
  periods: MatchPeriod[];
  updatedAt: string | null;
}

export interface LiveScores {
  generatedAt: string;
  counts: {
    live: number;
    scheduled: number;
    completed: number;
  };
  live: LiveMatch[];
  recent: LiveMatch[];
  upcoming: LiveMatch[];
}

export interface Standing {
  teamId: number;
  teamName: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  points: number;
  scored: number;
  conceded: number;
  difference: number;
  position: number;
}

export interface EventOverview {
  event: GameEvent;
  matches: Match[];
  standings: Standing[];
}

export interface Payment {
  id: number;
  receiptNumber: string;
  category: string;
  member: number | null;
  memberNo: string;
  team: number | null;
  teamName: string;
  player: number | null;
  codeRegistration: number | null;
  province: number | null;
  provinceName: string;
  amountCents: number;
  method: string;
  reference: string;
  paidAt: string;
  note: string;
  payerName: string;
  recordedByName: string;
  voided: boolean;
  voidedAt: string | null;
  voidedByName: string;
  createdAt: string;
}

export interface DashboardSummary {
  members: {
    total: number;
    active: number;
    expired: number;
    inactive: number;
    unpaid: number;
  };
  teams: number;
  players: number;
  codes: number;
  events: number;
  revenue: { monthCents: number; yearCents: number; allCents: number };
  outstanding: { teams: number; players: number; members: number };
  recentPayments: Array<{
    id: number;
    receiptNumber: string;
    payerName: string;
    amountCents: number;
    paidAt: string;
  }>;
}

export interface MembershipReport {
  byProvince: Array<{
    provinceId: number;
    provinceName: string;
    total: number;
    active: number;
    expired: number;
    inactive: number;
  }>;
  byGender: Array<{ gender: string; total: number }>;
  byDistrict: Array<{ districtName: string; provinceName: string; total: number }>;
  ageBands: Array<{ band: string; total: number }>;
}

export interface RevenueReport {
  totalCents: number;
  byCategory: Array<{ category: string; totalCents: number; count: number }>;
  byMonth: Array<{ month: string; totalCents: number; count: number }>;
  byMethod: Array<{ method: string; totalCents: number }>;
}

export interface OutstandingRow {
  type: "team" | "player" | "member";
  id: number;
  name: string;
  context: string;
  province: string;
  feeCents: number;
  paidCents: number;
  outstandingCents: number;
}

export interface OutstandingReport {
  rows: OutstandingRow[];
  totals: { count: number; outstandingCents: number };
}

export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface AuditEntry {
  id: number;
  userName: string;
  action: string;
  entity: string;
  entityId: string;
  detail: string;
  createdAt: string;
}

export interface CardResponse {
  member: Member;
  organisation: { name: string; abbreviation: string; supportEmail: string; supportPhone: string };
  issuedAt: string;
}

export interface ReceiptResponse {
  payment: Payment;
  organisation: { name: string; abbreviation: string; supportEmail: string; supportPhone: string };
}
