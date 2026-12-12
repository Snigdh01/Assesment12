export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "InsureCore API",
    version: "1.0.0",
    description:
      "REST API for quotes, policies, endorsements, renewals, claims, evidence, assessment, appeals, settlement and audit. All money values are integer paise (INR cents). Synthetic data only."
  },
  servers: [{ url: "http://localhost:4000", description: "Local" }],
  tags: [
    { name: "Auth" }, { name: "Products" }, { name: "Quotes" }, { name: "Policies" },
    { name: "Claims" }, { name: "Appeals" }, { name: "Settlements" }, { name: "Reports" },
    { name: "Audit" }, { name: "Webhooks" }, { name: "Admin" }
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" }
    },
    schemas: {
      Error: {
        type: "object",
        properties: {
          error: {
            type: "object",
            properties: { code: { type: "string" }, message: { type: "string" }, details: {} }
          },
          requestId: { type: "string" }
        }
      },
      QuoteRequest: {
        type: "object",
        required: ["productId", "sumInsuredCents"],
        properties: {
          productId: { type: "string" },
          customerId: { type: "string", description: "Required when an agent/admin quotes for a customer" },
          sumInsuredCents: { type: "integer", example: 100000000 },
          coverageCodes: { type: "array", items: { type: "string" }, example: ["CRITICAL"] },
          deductibleCents: { type: "integer" },
          riskFactors: {
            type: "object",
            properties: {
              ageYears: { type: "integer" },
              priorClaims: { type: "integer" },
              claimFreeYears: { type: "integer" }
            }
          },
          notes: { type: "string" }
        }
      },
      ClaimRequest: {
        type: "object",
        required: ["policyId", "incidentDate", "claimType", "description", "amountClaimedCents"],
        properties: {
          policyId: { type: "string" },
          incidentDate: { type: "string", format: "date" },
          reportedDate: { type: "string", format: "date" },
          claimType: { type: "string", example: "hospitalisation" },
          description: { type: "string" },
          amountClaimedCents: { type: "integer", example: 4500000 },
          coverageCode: { type: "string" },
          documents: {
            type: "array",
            items: {
              type: "object",
              required: ["fileName", "mimeType", "contentBase64", "category"],
              properties: {
                fileName: { type: "string" },
                mimeType: { type: "string", enum: ["application/pdf", "image/png", "image/jpeg", "text/plain"] },
                contentBase64: { type: "string" },
                category: { type: "string", example: "claim_form" }
              }
            }
          }
        }
      },
      Decision: {
        type: "object",
        required: ["decision", "notes"],
        properties: {
          decision: { type: "string", enum: ["approved", "rejected"] },
          approvedAmountCents: { type: "integer" },
          notes: { type: "string" },
          expectedVersion: { type: "integer" }
        }
      }
    }
  },
  security: [{ bearerAuth: [] }],
  paths: {
    "/health": { get: { tags: ["Reports"], security: [], summary: "Liveness probe", responses: { "200": { description: "OK" } } } },
    "/ready": { get: { tags: ["Reports"], security: [], summary: "Readiness probe", responses: { "200": { description: "Ready" } } } },
    "/api/v1/auth/register": {
      post: {
        tags: ["Auth"], security: [],
        summary: "Register a policyholder",
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["email", "password", "fullName"], properties: { email: { type: "string" }, password: { type: "string", minLength: 10 }, fullName: { type: "string" }, phone: { type: "string" } } } } } },
        responses: { "201": { description: "Created" }, "400": { description: "Validation error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }, "409": { description: "Email exists" } }
      }
    },
    "/api/v1/auth/login": {
      post: {
        tags: ["Auth"], security: [],
        summary: "Login and receive access + refresh tokens",
        responses: { "200": { description: "Tokens" }, "401": { description: "Invalid credentials" } }
      }
    },
    "/api/v1/auth/refresh": { post: { tags: ["Auth"], security: [], summary: "Rotate a refresh token", responses: { "200": { description: "New tokens" } } } },
    "/api/v1/auth/logout": { post: { tags: ["Auth"], summary: "Revoke a refresh token", responses: { "200": { description: "Logged out" } } } },
    "/api/v1/auth/me": { get: { tags: ["Auth"], summary: "Current user profile", responses: { "200": { description: "Profile" } } } },
    "/api/v1/products": {
      get: { tags: ["Products"], summary: "List active products with coverages", parameters: [{ name: "category", in: "query", schema: { type: "string" } }, { name: "search", in: "query", schema: { type: "string" } }], responses: { "200": { description: "Products" } } },
      post: { tags: ["Products"], summary: "Create a product (admin/underwriter)", responses: { "201": { description: "Created" } } }
    },
    "/api/v1/quotes": {
      get: { tags: ["Quotes"], summary: "List quotes (scoped by role)", responses: { "200": { description: "Quotes" } } },
      post: {
        tags: ["Quotes"], summary: "Create a rated quote",
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/QuoteRequest" } } } },
        responses: { "201": { description: "Quote with premium breakdown" }, "422": { description: "Rating/eligibility rule failed" } }
      }
    },
    "/api/v1/quotes/{id}": { get: { tags: ["Quotes"], summary: "Quote detail", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Quote" }, "404": { description: "Not found" } } } },
    "/api/v1/quotes/{id}/underwriting": {
      post: { tags: ["Quotes"], summary: "Record underwriter decision (approved/declined/referred)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Updated quote" } } }
    },
    "/api/v1/quotes/{id}/accept": {
      post: { tags: ["Quotes"], summary: "Accept quote and issue policy (transactional, idempotent by quote)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "201": { description: "Policy issued" }, "422": { description: "Underwriting/expiry rule failed" }, "409": { description: "Already accepted" } } }
    },
    "/api/v1/policies": { get: { tags: ["Policies"], summary: "List policies", responses: { "200": { description: "Policies" } } } },
    "/api/v1/policies/{id}": { get: { tags: ["Policies"], summary: "Policy detail with coverages and insured parties", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Policy" } } } },
    "/api/v1/policies/{id}/endorsements": {
      get: { tags: ["Policies"], summary: "List endorsements", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Endorsements" } } },
      post: { tags: ["Policies"], summary: "Request an endorsement", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "201": { description: "Pending endorsement" } } }
    },
    "/api/v1/policies/endorsements/{endorsementId}/decision": {
      post: { tags: ["Policies"], summary: "Approve or reject an endorsement", parameters: [{ name: "endorsementId", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Decision recorded" } } }
    },
    "/api/v1/policies/{id}/renewals": {
      get: { tags: ["Policies"], summary: "List renewals", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Renewals" } } },
      post: { tags: ["Policies"], summary: "Offer renewal", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "201": { description: "Renewal offer" } } }
    },
    "/api/v1/policies/renewals/{renewalId}/accept": {
      post: { tags: ["Policies"], summary: "Accept renewal and extend policy", parameters: [{ name: "renewalId", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Renewed policy" } } }
    },
    "/api/v1/claims": {
      get: { tags: ["Claims"], summary: "List claims (scoped by role)", responses: { "200": { description: "Claims" } } },
      post: { tags: ["Claims"], summary: "Submit a claim with evidence; Idempotency-Key supported", requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/ClaimRequest" } } } }, responses: { "201": { description: "Claim created" }, "409": { description: "Duplicate claim" }, "422": { description: "Eligibility failed" } } }
    },
    "/api/v1/claims/{id}": { get: { tags: ["Claims"], summary: "Claim detail with evidence, assessments, history and settlement", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Claim" } } } },
    "/api/v1/claims/{id}/documents": {
      get: { tags: ["Claims"], summary: "List claim evidence metadata", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Documents" } } },
      post: { tags: ["Claims"], summary: "Upload evidence", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "201": { description: "Uploaded" } } }
    },
    "/api/v1/claims/documents/{documentId}/download": {
      get: { tags: ["Claims"], summary: "Authorised document download", parameters: [{ name: "documentId", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Binary document" }, "403": { description: "Not authorised" } } }
    },
    "/api/v1/claims/{id}/assess": {
      post: { tags: ["Claims"], summary: "Record claim assessment", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "201": { description: "Assessment recorded" } } }
    },
    "/api/v1/claims/{id}/decision": {
      post: { tags: ["Claims"], summary: "Approve or reject claim (optimistic version check)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { content: { "application/json": { schema: { $ref: "#/components/schemas/Decision" } } } }, responses: { "200": { description: "Decided" }, "409": { description: "Concurrent decision" } } }
    },
    "/api/v1/claims/{id}/appeals": {
      post: { tags: ["Appeals"], summary: "Lodge an appeal", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "201": { description: "Appealed" } } }
    },
    "/api/v1/claims/appeals/{appealId}/decision": {
      post: { tags: ["Appeals"], summary: "Decide an appeal (upheld/overturned/rejected)", parameters: [{ name: "appealId", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Appeal decided" } } }
    },
    "/api/v1/claims/{id}/settlement": {
      post: { tags: ["Settlements"], summary: "Settle an approved claim (Idempotency-Key required)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "201": { description: "Settled" }, "409": { description: "Already settled / not approved" } } }
    },
    "/api/v1/claims/settlements/list": { get: { tags: ["Settlements"], summary: "List settlements", responses: { "200": { description: "Settlements" } } } },
    "/api/v1/reports/summary": { get: { tags: ["Reports"], summary: "Operational summary and loss ratio", responses: { "200": { description: "Summary" } } } },
    "/api/v1/reports/analytics": { get: { tags: ["Reports"], summary: "Claims analytics (FastAPI service, fallback marked)", responses: { "200": { description: "Analytics" } } } },
    "/api/v1/audit-logs": { get: { tags: ["Audit"], summary: "Immutable audit trail", responses: { "200": { description: "Audit entries" } } } },
    "/api/v1/webhooks/payments": {
      post: { tags: ["Webhooks"], security: [], summary: "Signed payment webhook (HMAC-SHA256, idempotent)", responses: { "200": { description: "Accepted" }, "401": { description: "Bad signature" } } }
    }
  }
};
