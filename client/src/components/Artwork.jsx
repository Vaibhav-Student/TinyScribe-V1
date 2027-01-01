const paths = {
  moon: 'M21 13A9 9 0 1 1 11 3a8 8 0 0 0 10 10Z',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 4 2.8q-1 .4-1 2M12 17h.01',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M2 12h20M12 2c-5 5-5 15 0 20 5-5 5-15 0-20',
  down: 'm6 9 6 6 6-6', arrow:'M4 12h16m-7-7 7 7-7 7',
  shield:'M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM8.5 12l2.5 2.5 5-5',
  close:'M6 6l12 12M6 18 18 6', download:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  copy:'M9 9h12v12H9zM15 5V3H3v12h2', upload:'M12 16V3m-5 5 5-5 5 5M4 16v4h16v-4',
  time:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2',
  sound:'M2 10v4m4-8v12m4-15v18m4-14v10m4-12v14m4-9v4',
  trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7'
}

export function Icon({ name, size = 18 }) {
  const d = Object.hasOwn(paths, name) ? paths[name] : ''
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={d}/>
  </svg>
}

// The light paths extend behind the glass so the blur follows the layout.
export function Aurora() {
  return <div className="aurora" aria-hidden="true">
    <svg viewBox="0 0 1600 1000" preserveAspectRatio="none">
      <defs>
        <linearGradient id="silk" x1="0" y1="0" x2="1" y2="0">
          <stop stopColor="#3532e8"/><stop offset=".13" stopColor="#608eff"/>
          <stop offset=".29" stopColor="#8e55ff"/><stop offset=".54" stopColor="#5230db"/>
          <stop offset=".76" stopColor="#b555ff"/><stop offset=".91" stopColor="#ff78c9"/>
          <stop offset="1" stopColor="#7139f4"/>
        </linearGradient>
        <linearGradient id="edge">
          <stop stopColor="#5588ff"/><stop offset=".15" stopColor="#9aeaff"/>
          <stop offset=".42" stopColor="#7761ff"/><stop offset=".68" stopColor="#b38cff"/>
          <stop offset=".87" stopColor="#ffb0fc"/><stop offset="1" stopColor="#9d69ff"/>
        </linearGradient>
        <path id="crest" d="M-60 255 C235 259 289 794 729 746 S1226 249 1660 442"/>
        <path id="echo" d="M-80 564 C220 832 323 309 827 517 S1274 930 1690 507"/>
      </defs>
      <g fill="none">
        <use href="#crest" stroke="url(#silk)" strokeWidth="184" className="bloom"/>
        <use href="#echo" stroke="url(#silk)" strokeWidth="94" className="bloom"/>
        {Array.from({length:62}, (_,i) => {
          const t = i/61
          return <path key={i} stroke="url(#silk)" opacity={.42*(1-t)**2+.025}
            strokeWidth="3" d={`M-60 ${255+247*t} C235 ${259-152*t} ${289-130*t} ${794+420*t} 729 ${746-42*t} S${1226+215*t} ${249+510*t} 1660 ${442-175*t}`}/>
        })}
        <use href="#crest" stroke="url(#edge)" strokeWidth="14" className="shine"/>
        <use href="#crest" stroke="url(#edge)" strokeWidth="2" opacity=".9"/>
        {Array.from({length:34}, (_,i) =>
          <path key={i} stroke="url(#edge)" opacity={.28/(1+i*.4)}
            d={`M-80 ${564+i*6} C220 ${832-i*14} 323 ${309+i*8} 827 517 S1274 ${930-i*14} 1690 ${507+i*9}`}/>)}
      </g>
    </svg>
  </div>
}

export function SoundOrb({ active = false }) {
  return <span aria-hidden="true" className={'visual' + (active ? ' listening' : '')}>
    <span className="spectrum">
      {Array.from({length:93}, (_,i) => {
        const x = Math.abs(i-46)/46
        const level = 4 + (1-x) * (11 + 65 * Math.abs(Math.cos(i*.48)*Math.sin(i*1.53)))
        return <i key={i} style={{height:level+'%', animationDelay:-(i%13)*.13+'s'}}/>
      })}
    </span>
    <span className="orb"><span className="signal">
      {[11,23,39,25,32,17,9].map((h,i) => <i key={i} style={{height:h, animationDelay:-i*.18+'s'}}/>)}
    </span></span>
  </span>
}
