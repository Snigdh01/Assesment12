export const config = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv: process.env.NODE_ENV ?? "development",
  jwtSecret: process.env.JWT_SECRET ?? "dev-only-insurecore-secret-change-me",
  accessTokenTtl: process.env.ACCESS_TOKEN_TTL ?? "15m",
  refreshTokenTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 7),
  databasePath: process.env.DATABASE_PATH ?? "./insurecore.db",
  storageDir: process.env.STORAGE_DIR ?? "./storage",
  pythonServiceUrl: process.env.PYTHON_SERVICE_URL ?? "http://127.0.0.1:8001",
  pythonServiceTimeoutMs: Number(process.env.PYTHON_SERVICE_TIMEOUT_MS ?? 1500),
  paymentWebhookSecret: process.env.PAYMENT_WEBHOOK_SECRET ?? "whsec_dev_insurecore",
  taxRateBps: 1800,
  quoteValidityDays: 30,
  maxLoginAttempts: 5
};
