import { HomeLanguage } from "../i18n/home-language";

export default function HomePage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-3xl font-semibold">Publishing Hub</h1>
      <HomeLanguage />
    </main>
  );
}
