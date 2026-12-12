import type { Metadata } from "next";
import { AuthProvider } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "InsureCore — Digital Insurance, Underwriting & Claims",
    template: "%s · InsureCore"
  },
  description:
    "InsureCore is a digital insurance platform for quoting, policy administration, underwriting, claims assessment, settlement and audit.",
  applicationName: "InsureCore"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
