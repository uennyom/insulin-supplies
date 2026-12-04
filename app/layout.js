import './globals.css';

export const metadata = {
  title: 'インスリン・注射物品計算',
  description: '処方済みの単位から、インスリンと注射物品の交付数を集計します。',
};

export default function RootLayout({ children }) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
