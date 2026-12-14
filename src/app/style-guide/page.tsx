import { Panel } from "@/components/comic/Panel";
import { SpeechBubble } from "@/components/comic/SpeechBubble";
import { StickerButton } from "@/components/comic/StickerButton";
import { InkDivider } from "@/components/comic/InkDivider";
import { HalftoneBackground } from "@/components/comic/HalftoneBackground";
import { OnomatopoeiaBurst } from "@/components/comic/OnomatopoeiaBurst";

export default function StyleGuide() {
  return (
    <main className="min-h-screen p-8 bg-paper text-ink space-y-12">
      {/* Header Panel */}
      <Panel className="relative overflow-hidden">
        <HalftoneBackground className="absolute inset-0 opacity-15" />
        <div className="relative z-10 space-y-4">
          <OnomatopoeiaBurst text="LOUD STUDY!" className="mb-4" />
          <h1 className="text-4xl font-extrabold tracking-tight uppercase">
            Style Guide & Component Primitives
          </h1>
          <p className="text-lg max-w-2xl">
            Welcome to the design system sandbox. This page showcases all the comic-book panel grammar,
            halftones, speech bubbles, and sticker CTAs defined for the project.
          </p>
        </div>
      </Panel>

      <InkDivider />

      {/* Grid of Panels */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {/* Panel 1: Buttons */}
        <Panel className="space-y-6">
          <h2 className="text-2xl font-bold uppercase border-b-4 border-ink pb-2">Sticker Buttons</h2>
          <p className="text-sm">These buttons use high-contrast outlines, flat offset shadows, and a glossy accent.</p>
          <div className="flex flex-wrap gap-4">
            <StickerButton color="var(--pow)">Pow (Red)</StickerButton>
            <StickerButton color="var(--zap)" className="text-[#141414]">Zap (Yellow)</StickerButton>
            <StickerButton color="var(--bam)">Bam (Blue)</StickerButton>
            <StickerButton color="var(--combo)">Combo (Pink)</StickerButton>
            <StickerButton color="var(--paper)">Paper (Warm)</StickerButton>
          </div>
        </Panel>

        {/* Panel 2: Speech Bubbles */}
        <Panel className="space-y-6">
          <h2 className="text-2xl font-bold uppercase border-b-4 border-ink pb-2">Speech Bubbles</h2>
          <p className="text-sm">Speech bubbles for Q&A answers, system notifications, or characters.</p>
          <div className="space-y-4 flex flex-col items-start">
            <SpeechBubble tailPosition="bottom-left">
              &ldquo;Hey there! Ready to start studying?&rdquo;
            </SpeechBubble>
            <SpeechBubble tailPosition="bottom-right" className="self-end">
              &ldquo;Absolutely! Let&apos;s get to inking this plan.&rdquo;
            </SpeechBubble>
          </div>
        </Panel>
      </section>

      <InkDivider />

      {/* Texture & Layout Sandbox */}
      <section className="space-y-6">
        <h2 className="text-3xl font-bold uppercase">Backgrounds & Dividers</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="border-[3px] border-ink h-32 rounded bg-paper overflow-hidden relative">
            <HalftoneBackground className="opacity-30" dotColor="var(--pow)" />
            <div className="absolute inset-0 flex items-center justify-center font-bold uppercase">
              Pow Halftone
            </div>
          </div>
          <div className="border-[3px] border-ink h-32 rounded bg-paper overflow-hidden relative">
            <HalftoneBackground className="opacity-30" dotColor="var(--zap)" />
            <div className="absolute inset-0 flex items-center justify-center font-bold uppercase">
              Zap Halftone
            </div>
          </div>
          <div className="border-[3px] border-ink h-32 rounded bg-paper overflow-hidden relative">
            <HalftoneBackground className="opacity-30" dotColor="var(--bam)" />
            <div className="absolute inset-0 flex items-center justify-center font-bold uppercase">
              Bam Halftone
            </div>
          </div>
        </div>
      </section>

      {/* Footnotes */}
      <footer className="text-center py-8 text-sm opacity-60">
        Loud Study Design Tokens System • 2026
      </footer>
    </main>
  );
}
