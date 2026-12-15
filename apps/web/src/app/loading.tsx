import Image from "next/image";

/**
 * Shown the instant a menu link is clicked, while the page streams in. It mirrors Shell's
 * banner and PageHead, so the real page lands in place instead of jumping.
 */
export default function Loading() {
  return (
    <main className="relative isolate" aria-busy="true">
      <div className="molten-bar" role="progressbar" aria-label="Loading page" />
      <div className="pointer-events-none absolute inset-x-0 -top-[72px] -z-10 h-[460px] overflow-hidden" aria-hidden>
        <Image src="/artwork-light.jpg" alt="" fill loading="lazy" sizes="100vw" className="-z-20 object-cover object-[72%_32%] dark:hidden max-md:!object-[86%_50%]" />
        <Image src="/artwork-dark.jpg" alt="" fill loading="lazy" sizes="100vw" className="-z-20 hidden object-cover object-[72%_32%] dark:block max-md:!object-[86%_50%]" />
        <div className="absolute inset-0 bg-gradient-to-r from-bg via-bg/75 to-bg/5" />
        <div className="absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-bg to-transparent" />
      </div>
      <div className="wrap pb-24 pt-2">
        <header className="border-b border-line pb-10 pt-6 md:pt-10">
          <p className="kicker">Heating the forge</p>
          <div className="mt-4 h-[clamp(2.5rem,4.4vw,4.25rem)] w-[min(620px,85%)] rounded-[14px] bg-surface/70" />
          <div className="mt-3 h-[clamp(2.5rem,4.4vw,4.25rem)] w-[min(420px,60%)] rounded-[14px] bg-surface/50" />
          <div className="mt-5 h-4 w-[min(520px,90%)] rounded-full bg-surface/50" />
        </header>
        <div className="grid gap-4 pt-8 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="h-[320px] rounded-[18px] border border-line bg-surface/60" />
          <div className="h-[320px] rounded-[18px] border border-line bg-surface/40" />
        </div>
      </div>
    </main>
  );
}
