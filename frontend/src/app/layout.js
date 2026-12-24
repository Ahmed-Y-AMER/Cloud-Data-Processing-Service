import './globals.css';

export const metadata = {
  title: 'Parallel Data Processing Service',
  description: 'Import, profile, and process CSV or JSON datasets with Apache Spark on Azure.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
