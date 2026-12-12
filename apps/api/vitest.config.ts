import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globals: false,
    testTimeout: 20000,
    env: {
      NODE_ENV: "test",
      DATABASE_PATH: ":memory:",
      STORAGE_DIR: "./storage-test",
      PYTHON_SERVICE_URL: "http://127.0.0.1:59999",
      JWT_SECRET: "test-secret-insurecore"
    }
  }
});
