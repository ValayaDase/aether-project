import "./globals.css";

export const metadata = {
  title: "Aether",
  description: "A simple project workspace"
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
