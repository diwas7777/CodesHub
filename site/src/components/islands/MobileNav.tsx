import { MenuIcon } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import type { LogoTile } from "@/languages"
import { logoTileClass } from "@/lib/logo-tile"
import { cn } from "@/lib/utils"

interface Props {
  /** `logo` is the URL of the language's logo. */
  languages: { name: string; slug: string; count: number; logo: string; logoTile?: LogoTile }[]
  /** Slug of the current language, or "topics" on the topic pages. */
  active?: string
}

export default function MobileNav({ languages, active }: Props) {
  const [open, setOpen] = useState(false)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="-ml-2 xl:hidden" aria-label="Open navigation">
          <MenuIcon className="size-5" aria-hidden="true" />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-72 gap-0 p-0">
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle>CodesHub</SheetTitle>
          <SheetDescription>Browse snippets by topic or by language.</SheetDescription>
        </SheetHeader>
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-3">
          <ul className="flex flex-col gap-0.5">
            <li>
              <a
                href="/"
                className="flex items-center rounded-md px-2 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                Home
              </a>
            </li>
            <li>
              <a
                href="/topics/"
                aria-current={active === "topics" ? "page" : undefined}
                className={cn(
                  "flex items-center rounded-md px-2 py-2 text-sm transition-colors hover:bg-muted hover:text-foreground",
                  active === "topics" ? "bg-muted font-medium text-foreground" : "text-muted-foreground"
                )}
              >
                Topics
              </a>
            </li>
            <li aria-hidden="true" className="mx-2 my-1.5 border-t" />
            {languages.map((language) => {
              const current = language.slug === active
              return (
                <li key={language.slug}>
                  <a
                    href={`/${language.slug}/`}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "flex items-center justify-between rounded-md px-2 py-2 text-sm transition-colors hover:bg-muted hover:text-foreground",
                      current ? "bg-muted font-medium text-foreground" : "text-muted-foreground"
                    )}
                  >
                    <span className="flex items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className={cn(logoTileClass(language.logoTile), "size-5 rounded-[5px]")}
                      >
                        <img src={language.logo} alt="" width={14} height={14} className="size-3.5" />
                      </span>
                      {language.name}
                    </span>
                    <span className="font-mono text-xs tabular-nums">{language.count}</span>
                  </a>
                </li>
              )
            })}
          </ul>
        </nav>
      </SheetContent>
    </Sheet>
  )
}
