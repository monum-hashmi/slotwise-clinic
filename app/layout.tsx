import "./globals.css";
export const metadata = { title: "ShifaCare Family Clinic", description: "Book clinic appointments by chat" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body className="min-h-screen bg-stone-50 text-stone-900">{children}</body></html>;
}
