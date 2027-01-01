import React, { useState, useRef, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { LanguagePicker } from './components/LanguagePicker'
import { Header } from './components/Header'
import { Icon, Aurora, SoundOrb } from './components/Artwork'
import { AudioError, decode } from './services/audio'
import { packs } from './services/assets'
import { toSrt } from './services/srtFormatter'
import './style.css'

const languages = { en:'English', hi:'Hindi', mr:'Marathi', ur:'Urdu', es:'Spanish' }
const EXPORT_FORMATS = ['txt', 'srt', 'json']
const EXPIRATION_MS = 1800000
const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i

function getLanguageLabel(code) {
  return typeof code === 'string' && Object.hasOwn(languages, code) ? languages[code] : 'Unknown'
}

function sanitizeDisplayName(name) {
  return String(name ?? '')
    .replace(/[\u0000-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .trim() || 'recording'
}

function sanitizeDownloadBaseName(name) {
  const leaf = sanitizeDisplayName(name).split(/[\\/]/).pop() || ''
  const withoutExt = leaf.replace(/\.[^.]+$/, '')
  let safe = withoutExt
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 100)
    .trim()
  if (!safe) return 'transcript'
  if (WINDOWS_RESERVED_NAME.test(safe)) safe = '_' + safe
  return safe
}

function isExpired(expiresAt) {
  const expiresMs = Date.parse(expiresAt)
  return !Number.isFinite(expiresMs) || Date.now() >= expiresMs
}

function Preview({ file }) {
  const ref = useRef(null)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const src = URL.createObjectURL(file)
    element.src = src
    return () => {
      element.removeAttribute('src')
      URL.revokeObjectURL(src)
    }
  }, [file])
  return <audio ref={ref} controls preload="metadata" aria-label="Preview recording"/>
}

function Transcript({ job, clear }) {
  const audio = useRef(null)
  const confirm = useRef(null)
  const [time, setTime] = useState(0)
  const [message, setMessage] = useState('')
  const [links, setLinks] = useState({})
  const displayName = sanitizeDisplayName(job.originalFileName)
  const downloadBaseName = sanitizeDownloadBaseName(job.originalFileName)

  useEffect(() => {
    const { recording, ...metadata } = job
    const exportMetadata = { ...metadata, originalFileName: displayName }
    const make = (text, type) => URL.createObjectURL(new Blob([text], { type }))
    const urls = {
      audio: URL.createObjectURL(recording),
      txt: make(job.fullText, 'text/plain;charset=utf-8'),
      srt: make(toSrt(job.words), 'application/x-subrip;charset=utf-8'),
      json: make(JSON.stringify(exportMetadata, null, 2), 'application/json')
    }
    setLinks(urls)
    return () => Object.values(urls).forEach(url => URL.revokeObjectURL(url))
  }, [job, displayName])

  useEffect(() => {
    const expiredMessage = 'Transcript expired. Select a recording to start again.'
    function checkExpiration() {
      if (isExpired(job.expiresAt)) {
        clear(expiredMessage)
        return true
      }
      return false
    }
    if (checkExpiration()) return
    const timer = setTimeout(() => clear(expiredMessage),
      Math.max(0, Date.parse(job.expiresAt) - Date.now()))
    document.addEventListener('visibilitychange', checkExpiration)
    window.addEventListener('focus', checkExpiration)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', checkExpiration)
      window.removeEventListener('focus', checkExpiration)
    }
  }, [job, clear])

  function remove() {
    confirm.current?.close()
    clear('')
  }

  return <section className="panel result">
    <div className="record">
      <span className="tile"><Icon name="sound" size={23}/></span>
      <div><strong>{displayName}</strong>
        <small>{getLanguageLabel(job.language)} &middot; {job.words.length} words</small></div>
      <button aria-label="Delete and start over" title="Delete and start over" className="circle danger"
        onClick={() => confirm.current?.showModal()}><Icon name="trash"/></button>
    </div>
    <dialog ref={confirm} aria-labelledby="delete-title">
      <h2 id="delete-title">Delete this transcript?</h2>
      <p>This removes the temporary recording and transcript. Your original file and downloads stay on your device.</p>
      <div className="row">
        <button className="outline" onClick={() => confirm.current?.close()}>Cancel</button>
        <button className="outline danger" onClick={remove}>Delete &amp; start over</button>
      </div>
    </dialog>
    <audio controls ref={audio} src={links.audio} aria-label="Transcript playback"
      onTimeUpdate={e => setTime(e.target.currentTime)}
      onError={() => setMessage('Audio unavailable. The recording may have expired.')}/>
    <article dir="auto" lang={job.language}>{job.words.length ? job.words.map(({ word, start, end }, i) =>
      <button key={i} className={time >= start && time < end ? 'active' : ''}
        onClick={() => {
          if (isExpired(job.expiresAt)) { clear('Transcript expired. Select a recording to start again.'); return }
          if (!audio.current || !Number.isFinite(start)) return
          audio.current.currentTime = Math.max(0, start)
          audio.current.play().catch(() => setMessage('Playback unavailable.'))
        }}>{word}</button>) : 'No speech detected. Try a different recording.'}</article>
    <div className="row">
      <button className="outline" disabled={!job.fullText} onClick={async () => {
        if (isExpired(job.expiresAt)) { clear('Transcript expired. Select a recording to start again.'); return }
        try { await navigator.clipboard.writeText(job.fullText); setMessage('Copied to clipboard.') }
        catch { setMessage('Copy unavailable. Download TXT instead.') }
      }}><Icon name="copy"/>Copy text</button>
      <div className="exports">{EXPORT_FORMATS.map(format =>
        <a key={format} href={Object.hasOwn(links, format) ? links[format] : undefined}
          download={downloadBaseName + '.' + format} aria-label={'Download ' + format}>
          <Icon name="download" size={16}/>{format.toUpperCase()}</a>)}</div>
    </div>
    {message && <p role="status">{message}</p>}
  </section>
}

function App() {
  const [file, setFile] = useState(null)
  const [language, setLanguage] = useState('en')
  const [busy, setBusy] = useState(false)
  const [job, setJob] = useState(null)
  const [error, setError] = useState('')
  const [drag, setDrag] = useState(false)
  const picker = useRef(null)
  const clear = React.useCallback(message => { setJob(null); setError(message) }, [])

  const worker = useRef(null)
  const submitting = useRef(false)
  const statusRef = useRef('Preparing TinyASR')
  const [attempt, retry] = useState(0)
  const [status, setStatus] = useState('Preparing TinyASR')
  const [progress, setProgress] = useState()
  const current = useRef(null)
  const pack = Object.hasOwn(packs, language) ? packs[language] : packs.en

  function updateStatus(next) {
    statusRef.current = next
    setStatus(next)
  }

  useEffect(() => {
    updateStatus('Preparing TinyASR')
    function fail(reason) {
      current.current = null
      submitting.current = false
      setBusy(false)
      updateStatus('failed')
      setError(reason || 'TinyASR could not start. Check your connection or try a recent browser.')
    }
    let task
    try {
      task = new Worker(new URL('./services/recognition.worker.js', import.meta.url), { type: 'module' })
      worker.current = task
      task.onerror = () => fail()
      task.onmessage = ({ data }) => {
        if (!data || typeof data !== 'object') return
        switch (data.type) {
          case 'loading':
            if (typeof data.message === 'string') updateStatus(data.message)
            break
          case 'ready':
            updateStatus('ready')
            break
          case 'error':
            fail(typeof data.message === 'string' ? data.message : '')
            break
          case 'progress':
            if (typeof data.value === 'number' && Number.isFinite(data.value)) {
              setProgress(Math.min(1, Math.max(0, data.value)))
            }
            break
          case 'result':
            if (
              !current.current ||
              !data.result ||
              !Array.isArray(data.result.words) ||
              typeof data.result.fullText !== 'string'
            ) {
              return
            }
            setJob({ ...current.current, ...data.result, expiresAt: new Date(Date.now() + EXPIRATION_MS).toISOString() })
            current.current = null
            submitting.current = false
            setBusy(false)
            setFile(null)
            break
        }
      }
      task.postMessage({ type: 'init', pack, base: new URL('./tinyasr/', document.baseURI).href })
    } catch { fail() }
    return () => {
      task?.terminate()
      if (worker.current === task) worker.current = null
      current.current = null
      submitting.current = false
      setBusy(false)
    }
  }, [pack, attempt])

  function choose(next) {
    if (!next || busy || submitting.current) return
    const problem = !/\.(mp3|wav)$/i.test(next.name) ? 'Choose an MP3 or WAV recording.' :
      !next.size || next.size > 50*1024*1024 ? 'Choose a non-empty file up to 50 MB.' : ''
    if (!problem) setFile(next)
    setError(problem)
  }

  async function submit(e) {
    e.preventDefault()
    if (busy || submitting.current) return
    if (statusRef.current === 'failed') { setError(''); retry(n => n + 1); return }
    if (!file) return picker.current?.click()
    const activeWorker = worker.current
    if (!activeWorker || statusRef.current !== 'ready') return
    submitting.current = true
    setBusy(true)
    setError('')
    setProgress(undefined)
    try {
      const pcm = await decode(file)
      if (worker.current !== activeWorker || statusRef.current !== 'ready') {
        submitting.current = false
        setBusy(false)
        return
      }
      current.current = {
        originalFileName: sanitizeDisplayName(file.name),
        recording: file,
        engine: 'TinyASR',
        language: Object.hasOwn(languages, language) ? language : 'en',
        durationSeconds: pcm.length / 16000,
        status: 'completed'
      }
      activeWorker.postMessage({ type: 'transcribe', pcm, language: current.current.language }, [pcm.buffer])
    } catch (error) {
      current.current = null
      submitting.current = false
      setBusy(false)
      setError(error instanceof AudioError ? error.message : 'Cannot decode this recording. Try a shorter MP3 or WAV supported by your browser.')
    }
  }

  return <>
    <Aurora/>
    <Header/>
    <main className={job ? 'review' : ''}>

      <h1>{job ? <>Your <em>transcript</em></> : <>Audio to <em>text</em></>}</h1>
      <p className="intro">{job ? 'Select a word to play from that moment.' : 'Transcribe recordings in your browser with word-level timestamps.'}</p>
      {job ? <Transcript job={job} clear={clear}/> :
        <form className="panel" onSubmit={submit}>
          <input hidden type="file" ref={picker} accept=".mp3,.wav" onChange={e => {
            choose(e.target.files[0]); e.target.value = ''
          }}/>
          {!file ? <button type="button" className={'drop ' + (drag ? 'drag' : '')}
            onClick={() => picker.current?.click()}
            onDragOver={e => { e.preventDefault(); setDrag(true) }}
            onDragLeave={() => setDrag(false)}
            onDrop={e => { e.preventDefault(); setDrag(false); choose(e.dataTransfer.files[0]) }}>
            <SoundOrb/>
            <strong>{drag ? 'Release to add your file' : 'Drop your audio here'}</strong>
            <small>MP3 or WAV &nbsp;&middot;&nbsp; Up to 50 MB and 10 minutes</small>
            <span className="outline"><Icon name="upload" size={17}/>Browse files</span>
          </button> :
          <div className="selected">
            <div className="record">
              <span className="tile"><Icon name="sound" size={23}/></span>
              <div><strong>{sanitizeDisplayName(file.name)}</strong><small>{(file.size/1048576).toFixed(2)} MB</small></div>
              {!busy && <button className="circle" type="button" aria-label="Remove recording"
                onClick={() => { setFile(null); setError('') }}><Icon name="close"/></button>}
            </div>
            {busy ? <div role="status" className="processing">
              <SoundOrb active/>
              <progress aria-label="Transcription progress" max="1" value={progress}/>
              {progress == null ? 'Preparing audio' : Math.round(progress * 100) + '% transcribed'} &middot; Keep this tab open
            </div> :
              <Preview file={file}/>}
          </div>}
          <div className="controls">
            <LanguagePicker languages={languages} value={language} disabled={busy}
              onChange={code => { if (Object.hasOwn(languages, code)) { setError(''); setLanguage(code) } }}/>
            <button className="primary" disabled={busy || (status !== 'ready' && status !== 'failed')}>
              {status === 'failed' ? 'Retry setup' : busy ? 'Transcribing...' : status !== 'ready' ? 'Preparing model...' : <>Transcribe audio <Icon name="arrow" size={20}/></>}
            </button>
          </div>
          {status !== 'ready' && status !== 'failed' &&
            <div role="status"><progress aria-label="Model setup"/>{status} &middot; About 35 MB on first use</div>}
          {status === 'failed' && !error && <p role="alert">TinyASR unavailable. Retry setup to continue.</p>}
          {error && <p role="alert">{error}</p>}
        </form>}
      <footer>{job ? <><Icon name="time" size={16}/>Download before {new Date(job.expiresAt).toLocaleTimeString()} or leaving this page.</> :
        <><Icon name="shield" size={17}/>Audio stays on your device &middot; Results expire in 30 min</>}</footer>
    </main>
    <div className="credit"><span className={'state ' + status.split(' ')[0]} aria-hidden="true"/><a className="license" href="./tinyasr/NOTICE.txt" target="_blank" rel="noopener noreferrer">TinyASR</a>{status === 'ready' ? 'ready' : status === 'failed' ? 'unavailable' : 'loading'}</div>
  </>
}
createRoot(document.getElementById('root')).render(<App/>)
