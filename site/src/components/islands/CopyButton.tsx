import { CheckIcon, CopyIcon, XIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"

interface Props {
  /** Id of the element whose text is copied (the highlighted `<pre>`). */
  targetId: string
  /** File name, for the accessible label. */
  fileName: string
}

type Status = "idle" | "copied" | "failed"

/** Copies a code block's text and confirms with a tooltip and a live-region message. */
export default function CopyButton({ targetId, fileName }: Props) {
  const [status, setStatus] = useState<Status>("idle")
  const [hovered, setHovered] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  async function copy() {
    const text = document.getElementById(targetId)?.textContent ?? ""
    try {
      await navigator.clipboard.writeText(text)
      setStatus("copied")
    } catch {
      setStatus("failed")
    }
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setStatus("idle"), 2000)
  }

  const message = status === "copied" ? "Copied!" : status === "failed" ? "Copy failed" : "Copy code"
  const Icon = status === "copied" ? CheckIcon : status === "failed" ? XIcon : CopyIcon

  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip open={hovered || status !== "idle"} onOpenChange={setHovered}>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={copy}
            data-testid="copy-button"
            data-status={status}
          >
            <Icon aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">{status === "copied" ? "Copied" : "Copy"}</span>
            <span className="sr-only"> ({fileName})</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top">{message}</TooltipContent>
      </Tooltip>
      <span role="status" aria-live="polite" className="sr-only">
        {status === "copied" ? `${fileName} copied to clipboard` : status === "failed" ? "Copy failed" : ""}
      </span>
    </TooltipProvider>
  )
}
