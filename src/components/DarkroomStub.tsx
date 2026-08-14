import { emitWave } from "../lib/waveBus"

export function DarkroomStub() {
  return (
    <section className="px-4 py-16 md:px-8 md:py-24">
      <p className="mb-6 text-[11px] tracking-[0.22em] text-phos uppercase">DARKROOM</p>
      <p className="text-sm text-phos">STATUS: OFFLINE</p>
      <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted">
        Fotografía analógica — próximamente. El cuarto oscuro todavía no tiene luz. Cuando
        haya scans, van a vivir acá, no en un grid de Dribbble.
      </p>
      <button
        type="button"
        className="mt-8 border border-phos/40 px-3 py-2 text-[11px] tracking-[0.18em] text-phos uppercase hover:border-phos hover:bg-phos hover:text-void"
        onMouseEnter={() => emitWave("hover")}
        onMouseLeave={() => emitWave("idle")}
        onClick={() => emitWave("commit")}
      >
        enqueue film
      </button>
    </section>
  )
}
