export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="group flex items-center gap-2.5 select-none whitespace-nowrap">
      <span
        aria-hidden
        className="grid h-10 w-10 shrink-0 -rotate-6 place-items-center rounded-xl border-[2.5px] border-ink bg-haldi font-display text-base font-black text-ink shadow-sticker-sm transition-transform group-hover:rotate-6"
        style={{ backgroundColor: "#FFC21A", color: "#1B1446" }}
      >
        SB
      </span>
      {!compact && (
        <div className="leading-none whitespace-nowrap">
          <span className="font-display text-base font-extrabold tracking-tight text-ink sm:text-lg whitespace-nowrap">
            SkillBridge<span style={{ color: "#FF3D8B" }}>.</span>
          </span>
          <div className="text-[9px] font-bold uppercase tracking-widest text-ink/60 mt-0.5 whitespace-nowrap">
            The Unproven Talent
          </div>
        </div>
      )}
    </div>
  );
}
