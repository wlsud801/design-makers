import './globals.css';

export const metadata = {
  title: '뜨개 작업실',
  description: '코바늘·대바늘·배색 도안을 편집하고 페이퍼로 정리하는 작업실',
};

export default function RootLayout({ children }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
