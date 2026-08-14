import { emitWave } from "../lib/waveBus"

export function Uplink() {
  return (
    <section className="px-4 py-16 pb-28 md:px-8">
      <p className="mb-6 text-[11px] tracking-[0.22em] text-phos uppercase">UPLINK</p>
      <ul className="space-y-3 text-sm">
        <li>
          <a
            href="https://github.com/franbth"
            target="_blank"
            rel="noreferrer"
            className="text-ink hover:text-phos-hot"
            onMouseEnter={() => emitWave("hover")}
            onMouseLeave={() => emitWave("idle")}
            onClick={() => emitWave("commit")}
          >
            github.com/franbth
          </a>
        </li>
      </ul>
      <p className="mt-10 text-[11px] tracking-[0.16em] text-muted uppercase">
        SYS.OK · END OF TAPE
      </p>
    </section>
  )
}
