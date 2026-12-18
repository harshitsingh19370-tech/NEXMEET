import type { Metadata } from "next";
import "./globals.css";
import { CustomCursor } from "@/components/ui/CustomCursor";
import { SplashScreen } from "@/components/ui/SplashScreen";
import { ThemeProvider } from "@/context/ThemeContext";

export const metadata: Metadata = {
  title: "NAXMEET — AI Meeting Companion",
  description: "Every Voice Understood. Every Decision Remembered. Cloud AI that joins your meetings, translates live, and keeps you in the loop.",
  icons: {
    icon: "/favicon.ico",
    shortcut: "/favicon.ico",
    apple: "/naxmeet-icon.png",
  },
};

const THEME_INIT_SCRIPT = `
(function() {
  try {
    var t = localStorage.getItem('naxmeet_theme');
    var mode = (t === 'day' || t === 'night') ? t : 'night';
    document.documentElement.setAttribute('data-theme', mode);
    if (mode === 'night') {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="night" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen antialiased">
        <ThemeProvider>
          <SplashScreen />
          <CustomCursor />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
