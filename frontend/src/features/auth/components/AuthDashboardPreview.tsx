/**
 * Real SalesLens Dashboard Preview for Auth (Login / Register) Screen.
 * Displays the authentic high-resolution dashboard screenshot without any browser window frame,
 * elegantly offset and elevated over the brand canvas.
 */
export function AuthDashboardPreview() {
  return (
    <div className="hidden lg:flex flex-1 bg-gradient-to-br from-[var(--primary)] to-[var(--primary-hover)] relative overflow-hidden rounded-l-3xl items-start justify-start h-screen max-h-screen pt-10 xl:pt-14 pl-10 xl:pl-14">
      {/* Elevated Real Dashboard Screenshot without window frame */}
      <div className="relative w-[135%] xl:w-[130%] 2xl:w-[125%] max-w-none shrink-0 transition-transform duration-500 ease-out hover:scale-[1.01]">
        <img
          src="/dashboard-preview.png"
          alt="SalesLens Analytics Dashboard"
          className="w-full h-auto rounded-2xl xl:rounded-3xl shadow-[0_30px_70px_-15px_rgba(0,0,0,0.38)] ring-1 ring-white/15 block select-none pointer-events-none"
          loading="eager"
        />
      </div>
    </div>
  );
}
