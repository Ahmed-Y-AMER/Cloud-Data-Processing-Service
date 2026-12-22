import '../styles/intake.css';
import '../styles/processing.css';
import '../styles/preview.css';

export const metadata = {
  title: 'Parallel Data Processing Service',
  description: 'Import CSV or JSON datasets and profile them with parallel workers.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
