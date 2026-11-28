import type { ReactNode } from 'react'
import { BellMenu, ProfileMenu } from './HeaderMenus'

/** `center`: on phones the buttons sit in their own row on top and the title block is centred under them (lock-screen style). */
export default function TopBar({ name, meta, actions, center, children }: { name: string; meta?: ReactNode; actions?: ReactNode; center?: boolean; children: ReactNode }) {
  return (
    <header className={center ? 'mb-5 flex flex-col-reverse gap-2 md:mb-6 md:flex-row md:items-start md:justify-between md:gap-4' : 'mb-6 flex items-start justify-between gap-4'}>
      <div className={center ? 'text-center md:text-left' : undefined}>{children}</div>
      <div className={`flex items-center gap-1.5 ${center ? 'self-end md:self-auto' : ''}`}>
        {meta && <span className="mr-2 hidden text-xs text-muted sm:block">{meta}</span>}
        {actions}
        <BellMenu />
        <ProfileMenu name={name} />
      </div>
    </header>
  )
}
