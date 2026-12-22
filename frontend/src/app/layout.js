import '../styles/intake.css';
import '../styles/processing.css';

export const metadata = {
  title: 'Parallel Data Processing Service',
  description: 'Import and validate CSV or JSON datasets.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
