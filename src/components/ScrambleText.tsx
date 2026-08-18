import { useEffect, useRef } from "react"
import { animate, createScope, scrambleText } from "animejs"

type Props = {
  text: string
  className?: string
  scrambleKey?: string
  chars?: "uppercase" | "lowercase" | "mixed"
  duration?: number
  delay?: number
  as?: "p" | "span"
}

export function ScrambleText({
  text,
  className,
  scrambleKey,
  chars = "uppercase",
  duration = 560,
  delay = 0,
  as: Tag = "span",
}: Props) {
  const ref = useRef<HTMLParagraphElement & HTMLSpanElement>(null)
  const key = scrambleKey ?? text

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (!text) {
      el.textContent = ""
      return
    }

    const scope = createScope({ root: el }).add(() => {
      animate(el, {
        textContent: scrambleText({ text, chars, cursor: "_" }),
        duration,
        delay,
        ease: "linear",
      })
    })
    return () => scope.revert()
  }, [key, text, duration, delay, chars])

  if (Tag === "p") {
    return (
      <p ref={ref} className={className}>
        {text}
      </p>
    )
  }

  return (
    <span ref={ref} className={className}>
      {text}
    </span>
  )
}
