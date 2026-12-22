import '../styles/intake.css';
import '../styles/processing.css';
import '../styles/preview.css';

export const metadata = {
  title: 'Parallel Data Processing Service',
  description: 'Import, profile, and process CSV or JSON datasets with parallel workers.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
