/** Décors originaux, un par ambiance de journée. */
const SCENES = [
  <><path d="M0 60Q70 24 150 52T300 44T390 50V100H0Z" fill="#7d5aa8" /><rect x="0" y="72" width="390" height="28" fill="#4a7fc4" /><g transform="translate(214 18)"><path d="M0 48H128L116 66H12Z" fill="#c2406e" /><rect x="14" y="30" width="96" height="18" fill="#fff6e2" /><rect x="26" y="14" width="70" height="16" fill="#fff6e2" /><rect x="22" y="11" width="78" height="4" fill="#ffd25e" /><rect x="10" y="28" width="104" height="4" fill="#ffd25e" /><rect x="40" y="-10" width="8" height="21" fill="#23256b" /><rect x="72" y="-10" width="8" height="21" fill="#23256b" /><g fill="#ffb54a"><rect x="22" y="36" width="8" height="8" /><rect x="40" y="36" width="8" height="8" /><rect x="58" y="36" width="8" height="8" /><rect x="76" y="36" width="8" height="8" /><rect x="94" y="36" width="8" height="8" /></g><circle cx="128" cy="46" r="18" fill="none" stroke="#ffd25e" strokeWidth="5" /><path d="M128 28V64M110 46H146M115 33L141 59M141 33L115 59" stroke="#ffd25e" strokeWidth="3" /></g><path d="M0 82Q40 74 80 82T160 82T240 82T320 82T400 82V100H0Z" fill="#6a9fdc" /></>,
  <><path d="M0 100L60 34L104 74L172 8L236 72L290 26L390 100Z" fill="#8fb6e8" /><path d="M172 8L150 30L163 28L172 38L184 27L195 31ZM60 34L44 52L56 49L66 57L78 51ZM290 26L272 41L284 40L294 48L308 40Z" fill="#ffffff" /><path d="M172 8L236 72L262 100H190Z" fill="#23256b" opacity=".14" /><path d="M0 88Q110 66 220 84T390 78V100H0Z" fill="#eef4ff" /><g><path d="M286 60h26v26h-26z" fill="#c2406e" /><path d="M280 62L299 42L318 62Z" fill="#23256b" /><path d="M322 66h22v20h-22z" fill="#f0a04b" /><path d="M317 68L333 50L349 68Z" fill="#23256b" /><path d="M294 70h10v16h-10zM329 73h8v8h-8z" fill="#ffe9a8" /></g><g fill="#2f6b77"><path d="M40 90L52 58L64 90Z" /><path d="M66 92L75 68L84 92Z" /><path d="M360 90L370 62L380 90Z" /></g></>,
  <><path d="M0 78Q90 50 190 74T390 64V100H0Z" fill="#7d5aa8" /><g transform="translate(286 6)"><path d="M0 0L-62 40H62Z" fill="#fff6e2" /><path d="M0 0L-38 40H-13ZM0 0L13 40H38Z" fill="#c2406e" /><path d="M-62 40H62v6q-10 9-20.700 0q-10 9-20.700 0q-10 9-20.600 0q-10 9-20.700 0q-10 9-20.700 0q-10 9-20.600 0z" fill="#ffd25e" /><path d="M-46 46V84M-15 46V84M15 46V84M46 46V84" stroke="#ffd25e" strokeWidth="4" /><g fill="#ffffff"><path d="M-42 66q8-8 16-2l5-7 5 5-4 5q-1 8-7 8h-9q-6-1-6-9z" /><path d="M20 66q8-8 16-2l5-7 5 5-4 5q-1 8-7 8h-9q-6-1-6-9z" /></g><ellipse cx="0" cy="87" rx="70" ry="8" fill="#23256b" /></g><g transform="translate(86 6)"><path d="M0 20a20 20 0 0140 0q0 13-13 25H13Q0 33 0 20z" fill="#f58ab0" /><path d="M12 20Q12 4 20 0 28 4 28 20q0 13-5 25h-6q-5-12-5-25z" fill="#ffd25e" /><rect x="13" y="51" width="14" height="10" rx="2" fill="#23256b" /></g></>,
  <><path d="M0 80Q100 58 200 76T390 70V100H0Z" fill="#7d5aa8" /><g><rect x="236" y="54" width="36" height="36" rx="5" fill="#3f8fd0" /><rect x="274" y="54" width="36" height="36" rx="5" fill="#f0a04b" /><rect x="255" y="17" width="36" height="36" rx="5" fill="#c2406e" /><circle cx="254" cy="72" r="9" fill="#fff6e2" /><path d="M292 62L302 81H282Z" fill="#fff6e2" /><rect x="265" y="27" width="16" height="16" fill="#fff6e2" /></g><g transform="translate(346 52)"><path d="M-24 8H24L4 38H-4Z" fill="#ffd25e" /><ellipse cx="0" cy="8" rx="24" ry="7" fill="#fff6e2" /><rect x="-3" y="-10" width="6" height="18" fill="#c2406e" /></g><g><path d="M96 6L118 32L96 66L74 32Z" fill="#f58ab0" /><path d="M96 6L118 32H96Z" fill="#ffd25e" /><path d="M96 66L74 32H96Z" fill="#3f8fd0" /><path d="M96 66Q110 78 98 86T112 100" fill="none" stroke="#fff6e2" strokeWidth="2.500" /></g></>,
]

export function Stars() {
  return <svg viewBox="0 0 390 140" className="absolute right-0 top-0 h-[140px] w-[390px]" aria-hidden="true"><g fill="#ffd25e"><path d="M0 -7Q1 -1 7 0Q1 1 0 7Q-1 1 -7 0Q-1 -1 0 -7Z" transform="translate(352 62) scale(1.3)" /><path d="M0 -7Q1 -1 7 0Q1 1 0 7Q-1 1 -7 0Q-1 -1 0 -7Z" transform="translate(326 62) scale(0.7)" /><path d="M0 -7Q1 -1 7 0Q1 1 0 7Q-1 1 -7 0Q-1 -1 0 -7Z" transform="translate(372 104) scale(0.6)" /><path d="M0 -7Q1 -1 7 0Q1 1 0 7Q-1 1 -7 0Q-1 -1 0 -7Z" transform="translate(344 86) scale(0.5)" /><path d="M0 -7Q1 -1 7 0Q1 1 0 7Q-1 1 -7 0Q-1 -1 0 -7Z" transform="translate(22 124) scale(0.6)" /><path d="M0 -7Q1 -1 7 0Q1 1 0 7Q-1 1 -7 0Q-1 -1 0 -7Z" transform="translate(226 126) scale(0.5)" /></g></svg>
}

/** Sol de chaque décor, sans ses personnages : il prolonge la scène sur grand écran. */
const GROUND = [
  <><path d="M0 60Q70 24 150 52T300 44T390 50V100H0Z" fill="#7d5aa8" /><rect x="0" y="72" width="390" height="28" fill="#4a7fc4" /><path d="M0 82Q40 74 80 82T160 82T240 82T320 82T400 82V100H0Z" fill="#6a9fdc" /></>,
  <><path d="M0 100L60 34L104 74L172 8L236 72L290 26L390 100Z" fill="#8fb6e8" /><path d="M172 8L150 30L163 28L172 38L184 27L195 31ZM60 34L44 52L56 49L66 57L78 51ZM290 26L272 41L284 40L294 48L308 40Z" fill="#ffffff" /><path d="M0 88Q110 66 220 84T390 78V100H0Z" fill="#eef4ff" /></>,
  <path d="M0 78Q90 50 190 74T390 64V100H0Z" fill="#7d5aa8" />,
  <path d="M0 80Q100 58 200 76T390 70V100H0Z" fill="#7d5aa8" />,
]

export function Scene({ index }: { index: number }) {
  const n = index % SCENES.length
  const tile = 'relative -mr-px hidden h-[130px] w-[507px] shrink-0 lg:block'
  return (
    <div className="flex justify-end [@media(max-height:640px)]:hidden" aria-hidden="true">
      {[false, true, false, true].map((flip, k) => <svg key={k} viewBox="0 0 390 100" className={`${tile} ${flip ? '-scale-x-100' : ''}`}>{GROUND[n]}</svg>)}
      <svg viewBox="0 0 390 100" preserveAspectRatio="xMidYMax slice" className="relative block h-[92px] w-full shrink-0 overflow-visible sm:h-[120px] lg:h-[130px] lg:w-[507px]">{SCENES[n]}</svg>
    </div>
  )
}
