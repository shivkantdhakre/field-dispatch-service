import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Field Service Dispatch',
  description:
    'Dispatch and field operations management system for scheduling, tracking, and completing service jobs.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
