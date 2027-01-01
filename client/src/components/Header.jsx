import { useRef, useState } from 'react'
import { Icon } from './Artwork'

export function Header() {
  const help = useRef(null)
  const [dark, setDark] = useState(true)
  function switchTheme() {
    document.documentElement.classList.toggle('light', dark)
    setDark(!dark)
  }
  return <>
    <header>
      <div className="brand"><span><Icon name="sound" size={25}/></span>Soundline</div>
      <nav>
        <button className="help" onClick={() => help.current.showModal()} aria-label="How it works">
          <Icon name="help"/><span>How it works</span>
        </button>
        <button className="circle" onClick={switchTheme} aria-label={dark ? 'Use light mode' : 'Use dark mode'}>
          <Icon name={dark ? 'sun' : 'moon'} size={19}/>
        </button>
      </nav>
    </header>
    <dialog ref={help} aria-labelledby="guide">
      <div className="row"><h2 id="guide">How it works</h2>
        <button className="circle" onClick={() => help.current.close()} aria-label="Close help"><Icon name="close"/></button>
      </div>
      <ol>
        <li>Choose one MP3 or WAV recording up to 50 MB.</li>
        <li>Select the language you hear, then choose <b>Transcribe audio</b>. Your browser downloads and caches the TinyASR pack for that language.</li>
        <li>Select any word to hear it. Copy the text or download plain text (TXT), subtitles (SRT) or timed data (JSON).</li>
      </ol>
      <p>Download before leaving this page. Audio stays in your browser. Refreshing the page or closing this tab clears the transcript. It also expires after 30 minutes.</p>
    </dialog>
  </>
}

