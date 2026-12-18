import "./globals.css";

export const metadata = {
  title: "Aether",
  description: "A clear workspace for project documents and requirements."
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
