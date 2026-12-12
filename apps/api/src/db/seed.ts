import type { DatabaseSync } from "node:sqlite";
import { hashPassword, newId } from "../lib/auth.js";

const USERS = [
  ["admin@insurecore.test", "Admin@12345", "Aarav Mehta", "admin"],
  ["agent@insurecore.test", "Agent@12345", "Priya Sharma", "agent"],
  ["underwriter@insurecore.test", "Underwriter@12345", "Rohan Iyer", "underwriter"],
  ["claims@insurecore.test", "Claims@12345", "Neha Kapoor", "claims_officer"],
  ["finance@insurecore.test", "Finance@12345", "Vikram Rao", "finance_officer"],
  ["customer@insurecore.test", "Customer@12345", "Ananya Nair", "policyholder"],
  ["customer2@insurecore.test", "Customer@12345", "Karan Malhotra", "policyholder"]
] as const;

const PRODUCTS = [
  {
    code: "AUTO-SECURE",
    name: "Auto Secure",
    category: "auto",
    description: "Comprehensive private car cover with own damage, third-party liability and optional add-ons.",
    base_rate_bps: 260,
    min: 10_000_000,
    max: 500_000_000,
    term: 12,
    waiting: 0,
    coverages: [
      ["OWN-DAMAGE", "Own Damage", "Accidental damage and total loss protection for the insured vehicle.", "base", 50_000_000, 500_000, 0, 0],
      ["THIRD-PARTY", "Third-Party Liability", "Mandatory third-party bodily injury and property damage cover.", "base", 100_000_000, 0, 0, 0],
      ["ZERO-DEP", "Zero Depreciation", "Claims settled without depreciation on replaced parts.", "optional", 50_000_000, 0, 1800, 1],
      ["ROADSIDE", "Roadside Assistance", "24x7 towing, jump-start and on-road support.", "optional", 500_000, 0, 600, 1],
      ["ENGINE", "Engine Protection", "Protection against water ingress and engine damage.", "optional", 20_000_000, 250_000, 900, 1]
    ]
  },
  {
    code: "HOME-SHIELD",
    name: "Home Shield",
    category: "home",
    description: "Buildings and contents protection against fire, theft, flood and natural calamities.",
    base_rate_bps: 90,
    min: 50_000_000,
    max: 5_000_000_000,
    term: 12,
    waiting: 15,
    coverages: [
      ["BUILDING", "Building Structure", "Structure, fixtures and permanent fittings cover.", "base", 5_000_000_000, 500_000, 0, 0],
      ["CONTENTS", "Household Contents", "Furniture, electronics and personal belongings cover.", "base", 500_000_000, 250_000, 0, 0],
      ["FLOOD", "Flood & Inundation", "Extended cover for flood, storm and inundation.", "optional", 500_000_000, 500_000, 1200, 1],
      ["THEFT", "Burglary & Theft", "Forced-entry theft and burglary protection.", "optional", 300_000_000, 500_000, 950, 1]
    ]
  },
  {
    code: "HEALTH-PLUS",
    name: "Health Plus",
    category: "health",
    description: "Family health indemnity plan with cashless hospitalisation and critical illness options.",
    base_rate_bps: 520,
    min: 10_000_000,
    max: 200_000_000,
    term: 12,
    waiting: 30,
    coverages: [
      ["HOSPITAL", "Hospitalisation", "In-patient hospitalisation, surgery and day-care procedures.", "base", 100_000_000, 1_000_000, 0, 0],
      ["CRITICAL", "Critical Illness", "Lump-sum benefit on diagnosis of covered critical illnesses.", "optional", 100_000_000, 0, 2200, 1],
      ["OPD", "Outpatient Care", "Consultations, diagnostics and pharmacy expenses.", "optional", 2_000_000, 100_000, 700, 1],
      ["MATERNITY", "Maternity Care", "Maternity and newborn cover after the waiting period.", "optional", 10_000_000, 250_000, 1500, 1]
    ]
  },
  {
    code: "TRAVEL-GUARD",
    name: "Travel Guard",
    category: "travel",
    description: "Single-trip international travel cover for medical emergencies, baggage and cancellations.",
    base_rate_bps: 180,
    min: 5_000_000,
    max: 100_000_000,
    term: 12,
    waiting: 0,
    coverages: [
      ["MEDICAL", "Emergency Medical", "Overseas emergency medical treatment and evacuation.", "base", 100_000_000, 250_000, 0, 0],
      ["BAGGAGE", "Baggage Loss", "Loss or delay of checked baggage and personal effects.", "optional", 5_000_000, 100_000, 450, 1],
      ["TRIP-CANCEL", "Trip Cancellation", "Reimbursement for non-refundable trip costs.", "optional", 10_000_000, 250_000, 800, 1]
    ]
  }
] as const;

function iso(date: Date): string {
  return date.toISOString();
}
function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function seedDatabase(db: DatabaseSync): void {
  db.exec("BEGIN IMMEDIATE");
  try {
    seedDatabaseInner(db);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

function seedDatabaseInner(db: DatabaseSync): void {
  const userCount = db.prepare("SELECT COUNT(*) AS c FROM users").get() as { c: number };
  if (userCount.c === 0) {
    const insertUser = db.prepare(
      `INSERT INTO users (id, email, password_hash, full_name, role, phone) VALUES (?, ?, ?, ?, ?, ?)`
    );
    for (const [email, password, name, role] of USERS) {
      insertUser.run(newId(), email, hashPassword(password), name, role, "+91-90000-00000");
    }
  }

  const productCount = db.prepare("SELECT COUNT(*) AS c FROM products").get() as { c: number };
  if (productCount.c === 0) {
    const insertProduct = db.prepare(
      `INSERT INTO products (id, code, name, category, description, base_rate_bps, min_sum_insured_cents, max_sum_insured_cents, term_months, waiting_period_days, rule_version)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'rules-2026.1')`
    );
    const insertCoverage = db.prepare(
      `INSERT INTO coverage_options (id, product_id, code, name, description, coverage_type, limit_cents, deductible_cents, premium_bps, is_optional)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const p of PRODUCTS) {
      const productId = newId();
      insertProduct.run(
        productId, p.code, p.name, p.category, p.description, p.base_rate_bps, p.min, p.max, p.term, p.waiting
      );
      for (const c of p.coverages) {
        insertCoverage.run(newId(), productId, c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7]);
      }
    }
  }

  seedDemoPolicyData(db);
}

function seedDemoPolicyData(db: DatabaseSync): void {
  const existing = db.prepare("SELECT COUNT(*) AS c FROM policies").get() as { c: number };
  if (existing.c > 0) return;

  const customers = db.prepare("SELECT id, email FROM users WHERE role = 'policyholder' ORDER BY email").all() as {
    id: string;
    email: string;
  }[];
  if (customers.length < 2) return;
  const customer = customers[0];
  const customer2 = customers[1];
  const agent = db.prepare("SELECT id FROM users WHERE role = 'agent' LIMIT 1").get() as { id: string };
  const claimsOfficer = db.prepare("SELECT id FROM users WHERE role = 'claims_officer' LIMIT 1").get() as { id: string };
  const finance = db.prepare("SELECT id FROM users WHERE role = 'finance_officer' LIMIT 1").get() as { id: string };
  const product = db.prepare("SELECT * FROM products WHERE code = 'HEALTH-PLUS'").get() as {
    id: string;
    rule_version: string;
  };
  const hospital = db.prepare("SELECT * FROM coverage_options WHERE product_id = ? AND code = 'HOSPITAL'").get(product.id) as {
    id: string;
    limit_cents: number;
    deductible_cents: number;
  };

  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), 11, 31));

  const quoteId = newId();
  const quoteNumber = "QT-DEMO-0001";
  db.prepare(
    `INSERT INTO quotes (id, quote_number, customer_id, agent_id, product_id, sum_insured_cents, term_months, deductible_cents,
      base_premium_cents, addon_premium_cents, taxes_cents, total_premium_cents, status, underwriting_status, risk_score, rule_version, valid_until)
     VALUES (?, ?, ?, ?, ?, ?, 12, ?, ?, 0, ?, ?, 'accepted', 'approved', 32, ?, ?)`
  ).run(
    quoteId, quoteNumber, customer.id, agent.id, product.id, 100_000_000, hospital.deductible_cents,
    5_200_000, 936_000, 6_136_000, product.rule_version, dateOnly(new Date(now.getTime() + 30 * 86400000))
  );
  db.prepare(
    `INSERT INTO quote_coverages (id, quote_id, coverage_id, limit_cents, deductible_cents, premium_cents)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(newId(), quoteId, hospital.id, hospital.limit_cents, hospital.deductible_cents, 5_200_000);

  const policyId = newId();
  db.prepare(
    `INSERT INTO policies (id, policy_number, quote_id, customer_id, agent_id, product_id, status, effective_date, expiry_date,
      sum_insured_cents, deductible_cents, annual_premium_cents, rule_version)
     VALUES (?, 'POL-DEMO-0001', ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)`
  ).run(
    policyId, quoteId, customer.id, agent.id, product.id, dateOnly(start), dateOnly(end),
    100_000_000, hospital.deductible_cents, 6_136_000, product.rule_version
  );
  db.prepare(
    `INSERT INTO policy_coverages (id, policy_id, coverage_id, limit_cents, deductible_cents)
     VALUES (?, ?, ?, ?, ?)`
  ).run(newId(), policyId, hospital.id, hospital.limit_cents, hospital.deductible_cents);
  db.prepare(
    `INSERT INTO insured_parties (id, policy_id, full_name, relationship, date_of_birth, id_reference_masked)
     VALUES (?, ?, ?, 'self', '1990-04-12', 'XXXX-XXXX-4821')`
  ).run(newId(), policyId, "Ananya Nair");

  // A second quote awaiting underwriting, for the underwriter dashboard.
  const quote2Id = newId();
  db.prepare(
    `INSERT INTO quotes (id, quote_number, customer_id, agent_id, product_id, sum_insured_cents, term_months, deductible_cents,
      base_premium_cents, addon_premium_cents, taxes_cents, total_premium_cents, status, underwriting_status, risk_score, rule_version, valid_until)
     VALUES (?, 'QT-DEMO-0002', ?, ?, ?, 500_000_000, 12, 500000, 7350000, 900000, 1485000, 9735000, 'quoted', 'referred', 61, ?, ?)`
  ).run(
    quote2Id, customer2.id, agent.id,
    (db.prepare("SELECT id FROM products WHERE code = 'HOME-SHIELD'").get() as { id: string }).id,
    product.rule_version, dateOnly(new Date(now.getTime() + 30 * 86400000))
  );

  const claimId = newId();
  db.prepare(
    `INSERT INTO claims (id, claim_number, policy_id, claimant_id, incident_date, reported_date, claim_type, description,
      amount_claimed_cents, status, deductible_cents, assigned_officer_id, completeness_json, version)
     VALUES (?, 'CLM-DEMO-0001', ?, ?, ?, ?, 'hospitalisation', 'Emergency hospitalisation for acute appendicitis.',
      4500000, 'under_review', ?, ?, '{"policyActive":true,"documentsComplete":false,"withinLimit":true}', 2)`
  ).run(
    claimId, policyId, customer.id,
    dateOnly(new Date(now.getTime() - 12 * 86400000)),
    dateOnly(new Date(now.getTime() - 10 * 86400000)),
    hospital.deductible_cents, claimsOfficer.id
  );
  db.prepare(
    `INSERT INTO claim_status_history (id, claim_id, from_status, to_status, actor_id, notes)
     VALUES (?, ?, NULL, 'submitted', ?, 'Claim submitted'), (?, ?, 'submitted', 'under_review', ?, 'Assigned for assessment')`
  ).run(newId(), claimId, customer.id, newId(), claimId, claimsOfficer.id);

  const approvedClaimId = newId();
  db.prepare(
    `INSERT INTO claims (id, claim_number, policy_id, claimant_id, incident_date, reported_date, claim_type, description,
      amount_claimed_cents, status, deductible_cents, approved_amount_cents, assigned_officer_id, completeness_json,
      decision_by, decision_at, decision_notes, version)
     VALUES (?, 'CLM-DEMO-0002', ?, ?, ?, ?, 'day_care', 'Day-care procedure for cataract surgery.',
      1200000, 'approved', ?, 1000000, ?, '{"policyActive":true,"documentsComplete":true,"withinLimit":true}',
      ?, ?, 'Coverage confirmed; deductible applied.', 3)`
  ).run(
    approvedClaimId, policyId, customer.id,
    dateOnly(new Date(now.getTime() - 40 * 86400000)),
    dateOnly(new Date(now.getTime() - 38 * 86400000)),
    hospital.deductible_cents, claimsOfficer.id, claimsOfficer.id, iso(now)
  );
  db.prepare(
    `INSERT INTO claim_status_history (id, claim_id, from_status, to_status, actor_id, notes)
     VALUES (?, ?, NULL, 'submitted', ?, 'Claim submitted'), (?, ?, 'submitted', 'under_review', ?, 'Assigned'),
            (?, ?, 'under_review', 'approved', ?, 'Approved after assessment')`
  ).run(newId(), approvedClaimId, customer.id, newId(), approvedClaimId, claimsOfficer.id,
        newId(), approvedClaimId, claimsOfficer.id);

  const settledClaimId = newId();
  db.prepare(
    `INSERT INTO claims (id, claim_number, policy_id, claimant_id, incident_date, reported_date, claim_type, description,
      amount_claimed_cents, status, deductible_cents, approved_amount_cents, assigned_officer_id, completeness_json,
      decision_by, decision_at, decision_notes, version)
     VALUES (?, 'CLM-DEMO-0003', ?, ?, ?, ?, 'hospitalisation', 'Maternity-related hospital admission.',
      8500000, 'settled', ?, 8000000, ?, '{"policyActive":true,"documentsComplete":true,"withinLimit":true}',
      ?, ?, 'Approved and settled.', 4)`
  ).run(
    settledClaimId, policyId, customer.id,
    dateOnly(new Date(now.getTime() - 90 * 86400000)),
    dateOnly(new Date(now.getTime() - 88 * 86400000)),
    hospital.deductible_cents, claimsOfficer.id, claimsOfficer.id, iso(now)
  );
  const settlementId = newId();
  db.prepare(
    `INSERT INTO settlements (id, settlement_number, claim_id, approved_by, amount_cents, status, payment_reference, idempotency_key, paid_at)
     VALUES (?, 'STL-DEMO-0001', ?, ?, 8000000, 'paid', 'PAY-DEMO-0001', 'seed-settlement-0001', ?)`
  ).run(settlementId, settledClaimId, finance.id, iso(now));
  db.prepare(
    `INSERT INTO payments (id, settlement_id, provider, provider_ref, amount_cents, status, signature_valid, payload_json)
     VALUES (?, ?, 'sandbox-pay', 'PAY-DEMO-0001', 8000000, 'succeeded', 1, '{"seeded":true}')`
  ).run(newId(), settlementId);

  // Audit evidence for the seeded decisions.
  db.prepare(
    `INSERT INTO audit_logs (id, actor_id, actor_role, action, entity_type, entity_id, after_json, request_id)
     VALUES (?, ?, 'claims_officer', 'claim.approved', 'claim', ?, '{"status":"approved"}', 'seed-request'),
            (?, ?, 'finance_officer', 'settlement.paid', 'settlement', ?, '{"status":"paid"}', 'seed-request')`
  ).run(newId(), claimsOfficer.id, approvedClaimId, newId(), finance.id, settlementId);
}
